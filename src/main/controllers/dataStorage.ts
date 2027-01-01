/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { DataStorage, DataStorageManager } from '@common/application/interfaces/dataStorage';
import { sharedStorageId } from '@common/base/sharedStorageId';
import {
  DataStorageRef,
  IpcCopyWidgetDataStorageArgs, ipcCopyWidgetDataStorageChannel, IpcCopyWidgetDataStorageRes,
  IpcDataStorageClearArgs, ipcDataStorageClearChannel, IpcDataStorageClearRes,
  IpcDataStorageDeleteArgs, ipcDataStorageDeleteChannel, IpcDataStorageDeleteRes,
  IpcDataStorageGetKeysArgs, ipcDataStorageGetKeysChannel, IpcDataStorageGetKeysRes,
  IpcDataStorageGetTextArgs, ipcDataStorageGetTextChannel, IpcDataStorageGetTextRes,
  IpcDataStorageSetTextArgs, ipcDataStorageSetTextChannel, IpcDataStorageSetTextRes,
  ipcSharedDataChangedChannel,
} from '@common/ipc/channels';

type Deps = {
  appDataStorage: DataStorage;
  telemetryDataStorage: DataStorage;
  widgetDataStorageManager: DataStorageManager;
  sharedDataStorageManager: DataStorageManager;
  /** Sends a change notice to the app page only (not to popups opened by web pages). */
  sendToAppWindow: (channel: string, ...args: unknown[]) => void;
}

/**
 * The one way the renderer reaches the data storages. After a successful change of a shared storage the app page is
 * told, so the other widgets that use it can reload.
 */
export function createDataStorageControllers({
  appDataStorage, telemetryDataStorage, widgetDataStorageManager, sharedDataStorageManager, sendToAppWindow
}: Deps): [
    Controller<IpcDataStorageGetTextArgs, IpcDataStorageGetTextRes>,
    Controller<IpcDataStorageSetTextArgs, IpcDataStorageSetTextRes>,
    Controller<IpcDataStorageDeleteArgs, IpcDataStorageDeleteRes>,
    Controller<IpcDataStorageClearArgs, IpcDataStorageClearRes>,
    Controller<IpcDataStorageGetKeysArgs, IpcDataStorageGetKeysRes>,
    Controller<IpcCopyWidgetDataStorageArgs, IpcCopyWidgetDataStorageRes>,
  ] {
  /** The ids are checked where the paths are made (dataStoragePaths.ts). */
  const open = async (ref: DataStorageRef): Promise<DataStorage> => {
    switch (ref.kind) {
      case 'app': return appDataStorage;
      case 'telemetry': return telemetryDataStorage;
      case 'widget': return widgetDataStorageManager.getObject(ref.widgetId);
      case 'shared': return sharedDataStorageManager.getObject(sharedStorageId(ref.widgetType, ref.sharedKeyId));
      default: throw new Error('Unknown data storage');
    }
  };
  /**
   * Refuses the app storage (projects, workflows, settings): nothing calls for it, and one bug in the renderer could
   * lose everything.
   */
  const openToErase = (ref: DataStorageRef) => {
    if (ref.kind === 'app') {
      throw new Error('The app data storage cannot be erased');
    }
    return open(ref);
  };
  /** No notice after a failure. */
  const change = async (ref: DataStorageRef, storage: Promise<DataStorage>, changeStorage: (storage: DataStorage) => Promise<void>) => {
    await changeStorage(await storage);
    if (ref.kind === 'shared') {
      sendToAppWindow(ipcSharedDataChangedChannel, ref.widgetType, ref.sharedKeyId);
    }
  };

  return [{
    channel: ipcDataStorageGetTextChannel,
    handle: async (_event, ref, key) => (await open(ref)).getText(key)
  }, {
    channel: ipcDataStorageSetTextChannel,
    handle: async (_event, ref, key, text) => change(ref, open(ref), storage => storage.setText(key, text))
  }, {
    channel: ipcDataStorageDeleteChannel,
    handle: async (_event, ref, key) => change(ref, openToErase(ref), storage => storage.deleteItem(key))
  }, {
    channel: ipcDataStorageClearChannel,
    handle: async (_event, ref) => change(ref, openToErase(ref), storage => storage.clear())
  }, {
    channel: ipcDataStorageGetKeysChannel,
    handle: async (_event, ref) => (await open(ref)).getKeys()
  }, {
    channel: ipcCopyWidgetDataStorageChannel,
    handle: async (_event, fromWidgetId, toWidgetId) => widgetDataStorageManager.copyObjectData(fromWidgetId, toWidgetId)
  }]
}
