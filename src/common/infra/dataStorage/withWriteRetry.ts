/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorage } from '@common/application/interfaces/dataStorage';

export type WriteFailureHandler = (error: unknown, key: string) => void;

interface PendingWrite {
  text: string;
  revision: number;
  failures: number;
  inFlight: boolean;
  attempt?: Promise<boolean>;
  timer?: ReturnType<typeof setTimeout>;
  done: Promise<void>;
  resolve: () => void;
}

/** Keep failed writes in memory. Three attempts per save/flush avoid a permanent
 * retry loop; another save or flush restarts exhausted retries. A write promise
 * resolves after persistence, or after an explicit delete/clear supersedes it. */
export function withWriteRetry<T extends DataStorage>(
  storage: T,
  onError: WriteFailureHandler = (error, key) => console.error(`Could not save "${key}"; retaining pending data.`, error)
) {
  const pending = new Map<string, PendingWrite>();
  /**
   * Calls the storage at once: the flush of an unmounting widget must reach IPC before the read of the one that mounts
   * next, and a delay of one microtask turns that order around.
   */
  const attempt = (key: string, entry: PendingWrite): Promise<boolean> => {
    if (entry.inFlight || pending.get(key) !== entry) {
      return entry.attempt ?? Promise.resolve(false);
    }
    if (entry.timer !== undefined) {
      clearTimeout(entry.timer);
    }
    entry.timer = undefined;
    entry.inFlight = true;
    const revision = entry.revision;
    const text = entry.text;
    const write = async () => storage.setText(key, text);
    entry.attempt = write().then(() => {
      entry.inFlight = false;
      if (pending.get(key) !== entry) {
        return false;
      }
      if (revision !== entry.revision) {
        attempt(key, entry);
      } else {
        pending.delete(key);
        entry.resolve();
      }
      return true;
    }, error => {
      entry.inFlight = false;
      if (pending.get(key) !== entry) {
        return false;
      }
      entry.failures++;
      if (entry.failures === 1) {
        try {
          onError(error, key);
        } catch (reportError) {
          console.error('Could not report a storage failure.', reportError);
        }
      }
      if (revision !== entry.revision) {
        entry.failures = 0;
        attempt(key, entry);
      } else if (entry.failures < 3) {
        entry.timer = setTimeout(() => attempt(key, entry), 5000);
      }
      return false;
    });
    return entry.attempt;
  };
  const discard = (key: string) => {
    const entry = pending.get(key);
    if (entry) {
      if (entry.timer !== undefined) {
        clearTimeout(entry.timer);
      }
      pending.delete(key);
      entry.resolve();
    }
  };
  return {
    ...storage,
    /**
     * Gives the text that still waits to be written, also one that came during the read: a widget that mounts again at
     * once must not miss what the last one wrote after its first read.
     */
    getText: async (key: string) => {
      const text = pending.get(key)?.text ?? await storage.getText(key);
      return pending.get(key)?.text ?? text;
    },
    setText: (key: string, text: string): Promise<void> => {
      let entry = pending.get(key);
      if (entry) {
        entry.text = text;
        entry.revision++;
        entry.failures = 0;
      } else {
        let resolve!: () => void;
        const promise = new Promise<void>(done => { resolve = done; });
        entry = { text, revision: 0, failures: 0, inFlight: false, done: promise, resolve };
        pending.set(key, entry);
      }
      attempt(key, entry);
      return entry.done;
    },
    deleteItem: (key: string): Promise<void> => {
      discard(key);
      return storage.deleteItem(key);
    },
    clear: (): Promise<void> => {
      for (const key of pending.keys()) {
        discard(key);
      }
      return storage.clear();
    },
    flushWrites: () => {
      for (const [key, entry] of pending) {
        entry.failures = 0;
        attempt(key, entry);
      }
    },
    /**
     * For a copy, which must not take old data from the disk without a word: waits for one try of each key and gives
     * false when one failed or was replaced. Another key can start to wait meanwhile, so `pending` is checked at the
     * end too. The normal retries go on.
     */
    flushWritesOnce: async (): Promise<boolean> => {
      const results = await Promise.all([...pending].map(async ([key, entry]) => {
        entry.failures = 0;
        const saved = await attempt(key, entry);
        return saved && !pending.has(key);
      }));
      return results.every(Boolean) && pending.size === 0;
    }
  };
}
