/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createVersionedObject, isVersionedObject, MigrateVersionedObject, unwrapVersionedObject } from '@common/base/versionedObject';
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
  onError?: StateStorageErrorHandler
): StateStorage<TState, TPersistentState> {
  let lastJson: string | undefined;
  let lastPersistentState: TPersistentState | undefined;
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


  const backUpUnloadableText = async (text: string) => {
    if (text.trim() !== '') {
      await dataStorage.setText(`${stateDataStoragKey}-corrupt-${Date.now()}`, text);
    }
  }

  const loadState = async () => {
    const text = await dataStorage.getText(stateDataStoragKey);
    if (text === undefined) {
      return null;
    }
    try {
      const gotData: unknown = JSON.parse(text);
      if (typeof gotData === 'object' && gotData !== null && isVersionedObject(gotData)) {
        if (gotData.ver > version) {
          await dataStorage.setText(`${stateDataStoragKey}-newer-v${gotData.ver}-${Date.now()}`, text);
        } else if (gotData.ver < version) {
          await dataStorage.setText(`${stateDataStoragKey}-old-v${gotData.ver}`, text);
        }
        const state = unwrapVersionedObject(gotData, version, migrate);
        if (!validatePersistentState || validatePersistentState(state)) {
          return state;
        }
      }
      console.warn(`Persisted state "${stateDataStoragKey}" is not a versioned object or failed validation; falling back to defaults.`);
    } catch (err) {
      console.warn(`Could not load persisted state "${stateDataStoragKey}"; falling back to defaults.`, err);
    }
    await backUpUnloadableText(text);
    return null;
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
