/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { open, rename } from 'node:fs/promises';

/** Code that lists a folder written this way skips names that end with this. */
export const tmpSuffix = '.tmp';
const lockAttempts = 4;
const lockErrors = new Set(['EBUSY', 'EACCES', 'EPERM']);

/** Runs a file operation again, up to four times in all, while another program (a virus scanner, an indexer) briefly locks the file. */
export async function retryWhileLocked<T>(op: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await op();
    } catch (err) {
      if (attempt === lockAttempts || !lockErrors.has((err as NodeJS.ErrnoException).code ?? '')) {
        throw err;
      }
      await new Promise<void>(resolve => setTimeout(resolve, 25 * attempt));
    }
  }
}

/**
 * Write `data` to `filePath` so an app crash, power loss or full disk never
 * leaves the target truncated: write a sibling temp file, flush it to disk, then
 * rename it over the target (an atomic replace within one folder). Without the
 * flush, power loss can persist the rename but not the bytes.
 * Two calls on one file must not overlap (they share the temp file): run them
 * through a `createInOrder` queue.
 * `mode` gives the new file the permission bits of the file it replaces; the
 * temp file would otherwise get the umask default. Only the rename is tried again: writing in place instead could cut
 * off the last good copy.
 */
export async function writeFileAtomic(filePath: string, data: string, mode?: number) {
  const tmpPath = filePath + tmpSuffix;
  const tmpFile = await open(tmpPath, 'w');
  try {
    if (mode !== undefined) {
      await tmpFile.chmod(mode);
    }
    await tmpFile.writeFile(data, { encoding: 'utf-8' });
    await tmpFile.sync();
  } finally {
    await tmpFile.close();
  }
  await retryWhileLocked(() => rename(tmpPath, filePath));
}

/**
 * Per-file queue: operations on one file path run in call order, so a read
 * issued right after a write sees the new content, and two writes never share
 * the temp file. Different files still run in parallel; an entry is dropped
 * once it settles.
 */
export function createInOrder() {
  const queues = new Map<string, Promise<void>>();
  return <T>(filePath: string, op: () => Promise<T>): Promise<T> => {
    const run = (queues.get(filePath) ?? Promise.resolve()).then(op);
    const settled = run.then(() => undefined, () => undefined);
    queues.set(filePath, settled);
    settled.then(() => {
      if (queues.get(filePath) === settled) {
        queues.delete(filePath);
      }
    });
    return run;
  };
}
