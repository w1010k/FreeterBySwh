/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createVersionedObject, isVersionedObject, MigrateVersionedObject, unwrapVersionedObject, VersionedObject } from '@common/base/versionedObject';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { withWriteRetry } from '@common/infra/dataStorage/withWriteRetry';

export type StateStorageErrorHandler = (phase: 'load' | 'save', error: unknown) => void;

export const appStateDataStoragKey = 'app';
export const windowStateDataStoragKey = 'window';

export interface StateStorage<TState extends object, TPersistentState extends object> {
  loadState(): Promise<TPersistentState | null>;
  saveState(state: TState): void;
  /** Immediately persist a pending debounced save (if any). Used to avoid losing the last change on quit. */
  flush(): void;
  /**
   * Stops all later saves, as after a failed load. The store calls it when the loaded state could not be used, so the
   * defaults it falls back to never overwrite the stored data.
   */
  blockSaves(): void;
}

export function createStateStorage<TState extends object, TPersistentState extends object>(
  dataStorage: DataStorage,
  stateDataStoragKey: string,
  version: number,
  debounceMsec: number,
  migrate: MigrateVersionedObject<object, TPersistentState>,
  persistentStateFactory: (state: TState) => TPersistentState,
  /**
   * Optional shape guard for the unwrapped (post-migration) persistent state.
   * When it returns false — or when the text is not JSON, or migrate/unwrap
   * throws on corrupt data — the stored text is copied aside (see
   * `backUpUnloadableText`) and `loadState` resolves to null, so the store
   * falls back to defaults instead of hydrating from a broken object.
   */
  validatePersistentState?: (state: TPersistentState) => boolean,
  onError?: StateStorageErrorHandler,
  /**
   * Whether using the loaded state leaves out a part of it (damaged fields fall back to defaults). When it returns true
   * the stored text is copied aside like unloadable text, because the next save overwrites the part left out.
   */
  leavesOutData?: (state: TPersistentState) => boolean
): StateStorage<TState, TPersistentState> {
  let lastJson: string | undefined;
  let lastPersistentState: TPersistentState | undefined;
  /**
   * Set when a load throws, or by blockSaves(): then nothing is written, because defaults may show but must not
   * overwrite data that was not read, or an original whose copy could not be made.
   */
  let loadFailed = false;
  const reported = new Set<'load' | 'save'>();
  const report = (phase: 'load' | 'save', error: unknown) => {
    console.error(`Persisted state "${stateDataStoragKey}" ${phase} failed.`, error);
    if (!reported.has(phase)) {
      reported.add(phase);
      try {
        onError?.(phase, error);
      } catch (reportError) {
        console.error('Could not report a storage failure.', reportError);
      }
    }
  };
  const retryStorage = withWriteRetry(dataStorage, error => report('save', error));
  const writeJson = (json: string) => {
    void retryStorage.setText(stateDataStoragKey, json);
  };
  /**
   * Runs once for the changes of `debounceMsec`, with the state as it is then, so dragging the width of a bar does not
   * serialize at each step. The same JSON is not written again, so content that used up its retries does not start them
   * anew; `flush` or a real change does.
   */
  const serializeAndWrite = () => {
    if (lastPersistentState === undefined) {
      return;
    }
    const json = JSON.stringify(createVersionedObject(lastPersistentState, version));
    if (json === lastJson) {
      return;
    }
    lastJson = json;
    writeJson(json);
  };
  let pendingWrite: ReturnType<typeof setTimeout> | undefined;
  /**
   * Set by the first change and not pushed back by later ones: changes in a row cannot put the write off for ever, and
   * no more than `debounceMsec` of them can be lost.
   */
  const scheduleWrite = () => {
    if (debounceMsec <= 0) {
      serializeAndWrite();
    } else if (pendingWrite === undefined) {
      pendingWrite = setTimeout(() => {
        pendingWrite = undefined;
        serializeAndWrite();
      }, debounceMsec);
    }
  };


  /**
   * The store starts with the defaults then, and its first save would overwrite the text. An empty (cut off) file has
   * nothing to recover.
   */
  const backUpUnloadableText = async (text: string) => {
    if (text.trim() !== '') {
      await dataStorage.setText(`${stateDataStoragKey}-corrupt-${Date.now()}`, text);
    }
  }

  const parseVersionedObject = (text: string): VersionedObject<object> | null => {
    try {
      const data: unknown = JSON.parse(text);
      if (typeof data === 'object' && data !== null && isVersionedObject(data)) {
        return data;
      }
      console.warn(`Persisted state "${stateDataStoragKey}" is not a versioned object; falling back to defaults.`);
    } catch (err) {
      console.warn(`Persisted state "${stateDataStoragKey}" is not JSON; falling back to defaults.`, err);
    }
    return null;
  }

  const toPersistentState = (stored: VersionedObject<object>): TPersistentState | null => {
    try {
      const state = unwrapVersionedObject(stored, version, migrate);
      if (!validatePersistentState || validatePersistentState(state)) {
        return state;
      }
      console.warn(`Persisted state "${stateDataStoragKey}" failed validation; falling back to defaults.`);
    } catch (err) {
      console.warn(`Could not migrate persisted state "${stateDataStoragKey}"; falling back to defaults.`, err);
    }
    return null;
  }

  /**
   * The two copies are made before the data is read, for a way back: an older version drops fields it does not know,
   * and a migration can go wrong. They are outside any try that falls back to the defaults: a failed copy must throw
   * and block the saves, or sound data would count as damaged and be overwritten. `-newer-` has a time, but comes once,
   * since a save brings the version down; `-old-` has none, or a copy would be added at each start until the first
   * save.
   */
  const loadState = async () => {
    const text = await dataStorage.getText(stateDataStoragKey);
    if (text === undefined) {
      return null;
    }
    const stored = parseVersionedObject(text);
    if (stored && stored.ver > version) {
      await dataStorage.setText(`${stateDataStoragKey}-newer-v${stored.ver}-${Date.now()}`, text);
    } else if (stored && stored.ver < version) {
      await dataStorage.setText(`${stateDataStoragKey}-old-v${stored.ver}`, text);
    }
    const state = stored && toPersistentState(stored);
    if (!state || leavesOutData?.(state)) {
      await backUpUnloadableText(text);
    }
    return state;
  };
  return {
    async loadState() {
      try {
        const state = await loadState();
        loadFailed = false;
        return state;
      } catch (error) {
        loadFailed = true;
        report('load', error);
        throw error;
      }
    },
    saveState: (state: TState) => {
      if (loadFailed) {
        return;
      }
      const persistentState = persistentStateFactory(state);
      if (persistentState === lastPersistentState) {
        return;
      }
      lastPersistentState = persistentState;
      scheduleWrite();
    },
    blockSaves: () => {
      loadFailed = true;
      if (pendingWrite !== undefined) {
        clearTimeout(pendingWrite);
        pendingWrite = undefined;
      }
    },
    flush: () => {
      if (!loadFailed) {
        if (pendingWrite !== undefined) {
          clearTimeout(pendingWrite);
          pendingWrite = undefined;
          serializeAndWrite();
        }
        retryStorage.flushWrites();
      }
    }
  }
}
