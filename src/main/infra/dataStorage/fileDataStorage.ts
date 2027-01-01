/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdir, rm, readFile, readdir, stat, unlink, cp } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { DataStorage } from '@common/application/interfaces/dataStorage';
import { createInOrder, retryWhileLocked, tmpSuffix, writeFileAtomic } from '@/infra/utils/atomicFile';

interface StorageQueue {
  inOrder: ReturnType<typeof createInOrder>;
  barrier: Promise<void>;
  pending: Set<Promise<unknown>>;
}

const storageQueues = new Map<string, StorageQueue>();
const pathKey = (path: string) => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);

/**
 * Looked up for each operation, so that instances and copies of one folder share the order, and an idle entry can leave
 * the map.
 */
function getStorageQueue(dirPath: string): readonly [string, StorageQueue] {
  const key = pathKey(dirPath);
  let queue = storageQueues.get(key);
  if (!queue) {
    queue = { inOrder: createInOrder(), barrier: Promise.resolve(), pending: new Set() };
    storageQueues.set(key, queue);
  }
  return [key, queue];
}

function trackOperation<T>(entries: ReadonlyArray<readonly [string, StorageQueue]>, operation: Promise<T>): Promise<T> {
  for (const [, queue] of entries) {
    queue.pending.add(operation);
  }
  const settled = () => {
    for (const [key, queue] of entries) {
      queue.pending.delete(operation);
      if (queue.pending.size === 0 && storageQueues.get(key) === queue) {
        storageQueues.delete(key);
      }
    }
  };
  operation.then(settled, settled);
  return operation;
}

function runFileOperation<T>(dirPath: string, filePath: string, op: () => Promise<T>): Promise<T> {
  const entry = getStorageQueue(dirPath);
  const queue = entry[1];
  return trackOperation([entry], queue.barrier.then(() => queue.inOrder(pathKey(filePath), op)));
}

/**
 * For a whole folder (clear, keys, copy), after all earlier operations. The barriers of all folders are taken at once,
 * before anything async, so two copies in opposite directions wait in the order of the calls instead of for each other.
 */
function runFolderOperation<T>(dirPaths: string[], op: () => Promise<T>): Promise<T> {
  const entries = [...new Set(dirPaths.map(pathKey))].map(getStorageQueue);
  const earlier = entries.flatMap(([, queue]) => [...queue.pending]);
  const result = Promise.allSettled(earlier).then(op);
  const barrier = result.then(() => undefined, () => undefined);
  for (const [, queue] of entries) {
    queue.barrier = barrier;
  }
  return trackOperation(entries, result);
}

/** A temp file left by a crash between the write and the rename is no key. */
async function getAllKeys(normStorageDirPath: string) {
  try {
    const items = await readdir(normStorageDirPath);
    return (await Promise.all(items.map(async item => {
      const filePath = join(normStorageDirPath, item);
      if (!item.endsWith(tmpSuffix) && (await stat(filePath)).isFile()) {
        return item;
      } else {
        return '';
      }
    }))).filter(item => !!item);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}
/**
 * Waits for every deletion, also after one failed: otherwise the barrier would open, and a deletion that still runs
 * could remove a later write.
 */
async function clearStorage(normStorageDirPath: string) {
  let items: string[];
  try {
    items = await readdir(normStorageDirPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw err;
  }

  if (items) {
    const results = await Promise.allSettled(items.map(async item => {
      const filePath = join(normStorageDirPath, item);
      if (!item.endsWith(tmpSuffix) && (await stat(filePath)).isFile()) {
        await unlink(filePath);
      }
    }));
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') {
      throw failed.reason;
    }
  }

  return undefined;
}

/** `.` becomes `_` too, so a key never has the name of a temp file (tmpSuffix). */
function storageKeyToFilePath(normStorageDirPath: string, key: string): string | undefined {
  if (!key) {
    return undefined;
  }
  return join(normStorageDirPath, key.replace(/[^A-Za-z0-9_\-()\s]/g, '_'));
}

/**
 * A folder that cannot be made is logged, not thrown: callers take the storage as best effort, but without the log
 * every later failure would have no cause.
 */
export async function createFileDataStorage(dataType: 'string', storageDirPath: string): Promise<DataStorage> {
  const normStorageDirPath = resolve(storageDirPath);
  try {
    await trackOperation([getStorageQueue(normStorageDirPath)], mkdir(normStorageDirPath, { recursive: true }));
  } catch (err) {
    console.error(`Failed to create data storage directory "${normStorageDirPath}":`, err);
  }

  const run = <T>(filePath: string, op: () => Promise<T>) => runFileOperation(normStorageDirPath, filePath, op);

  return {
    deleteItem: async (key) => {
      const filePath = storageKeyToFilePath(normStorageDirPath, key);
      if (filePath) {
        await run(filePath, () => rm(filePath, { force: true }))
      }
    },
    /**
     * Only a missing file reads as undefined. Another error is thrown: a caller must not take a file that cannot be
     * read for an empty one and write defaults over it. A short lock is retried, since a shared Note reads again after
     * its own save and one failure would hide the text just written.
     */
    getText: async (key) => {
      try {
        const filePath = storageKeyToFilePath(normStorageDirPath, key);
        if (filePath) {
          return await run(filePath, () => retryWhileLocked(() => readFile(filePath, { encoding: 'utf-8' })))
        } else {
          return undefined;
        }
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          return undefined;
        }
        console.error(`Failed to read data storage item '${key}':`, err);
        throw err;
      }
    },
    setText: async (key, data) => {
      try {
        const filePath = storageKeyToFilePath(normStorageDirPath, key);
        if (filePath) {
          return await run(filePath, () => writeFileAtomic(filePath, data))
        } else {
          return undefined;
        }
      } catch (err) {
        console.error(`Failed to write data storage item '${key}':`, err);
        throw err;
      }
    },
    clear: () => runFolderOperation([normStorageDirPath], () => clearStorage(normStorageDirPath)),
    getKeys: () => runFolderOperation([normStorageDirPath], () => getAllKeys(normStorageDirPath))
  }
}

/** True when the source has no folder. Temp files are left out: they are not settled keys. */
export async function copyFileDataStorage(fromStorageDirPath: string, toStorageDirPath: string): Promise<boolean> {
  const normFromStorageDirPath = resolve(fromStorageDirPath);
  const normToStorageDirPath = resolve(toStorageDirPath);
  return runFolderOperation([normFromStorageDirPath, normToStorageDirPath], async () => {
    try {
      await stat(normFromStorageDirPath);
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === 'ENOENT';
    }
    try {
      await mkdir(normToStorageDirPath, { recursive: true });
      await cp(normFromStorageDirPath, normToStorageDirPath, { recursive: true, filter: src => !src.endsWith(tmpSuffix) });
    } catch (err) {
      return false;
    }

    return true;
  });
}

/**
 * Waits until no operation runs in any storage, also one that follows from another. Before each look, what just came from the
 * renderer or waited for an operation gets a turn to start its own. Never rejects.
 */
export async function storagesSettled(): Promise<void> {
  const turn = () => new Promise<void>(resolve => setImmediate(resolve));
  await turn();
  while (storageQueues.size > 0) {
    await Promise.allSettled([...storageQueues.values()].flatMap(({ pending }) => [...pending]));
    await turn();
  }
}
