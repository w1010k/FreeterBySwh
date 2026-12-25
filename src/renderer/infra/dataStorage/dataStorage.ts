/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  DataStorageRef,
  IpcCopyWidgetDataStorageArgs, ipcCopyWidgetDataStorageChannel, IpcCopyWidgetDataStorageRes,
  IpcDataStorageClearArgs, ipcDataStorageClearChannel, IpcDataStorageClearRes,
  IpcDataStorageDeleteArgs, ipcDataStorageDeleteChannel, IpcDataStorageDeleteRes,
  IpcDataStorageGetKeysArgs, ipcDataStorageGetKeysChannel, IpcDataStorageGetKeysRes,
  IpcDataStorageGetTextArgs, ipcDataStorageGetTextChannel, IpcDataStorageGetTextRes,
  IpcDataStorageSetTextArgs, ipcDataStorageSetTextChannel, IpcDataStorageSetTextRes,
} from '@common/ipc/channels';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';

/** A data storage kept by main. */
export function createDataStorage(ref: DataStorageRef): DataStorage {
  return {
    getText: async key => electronIpcRenderer.invoke<IpcDataStorageGetTextArgs, IpcDataStorageGetTextRes>(ipcDataStorageGetTextChannel, ref, key),
    setText: async (key, text) => electronIpcRenderer.invoke<IpcDataStorageSetTextArgs, IpcDataStorageSetTextRes>(ipcDataStorageSetTextChannel, ref, key, text),
    deleteItem: async key => electronIpcRenderer.invoke<IpcDataStorageDeleteArgs, IpcDataStorageDeleteRes>(ipcDataStorageDeleteChannel, ref, key),
    clear: async () => electronIpcRenderer.invoke<IpcDataStorageClearArgs, IpcDataStorageClearRes>(ipcDataStorageClearChannel, ref),
    getKeys: async () => electronIpcRenderer.invoke<IpcDataStorageGetKeysArgs, IpcDataStorageGetKeysRes>(ipcDataStorageGetKeysChannel, ref),
  };
}

export async function copyWidgetDataStorage(fromWidgetId: string, toWidgetId: string): Promise<boolean> {
  return electronIpcRenderer.invoke<IpcCopyWidgetDataStorageArgs, IpcCopyWidgetDataStorageRes>(ipcCopyWidgetDataStorageChannel, fromWidgetId, toWidgetId);
}
