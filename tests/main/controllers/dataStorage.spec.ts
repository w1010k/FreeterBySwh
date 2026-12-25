/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDataStorageControllers } from '@/controllers/dataStorage';
import { createFileDataStorage } from '@/infra/dataStorage/fileDataStorage';
import { sharedDataStoragePath, widgetDataStoragePath } from '@/infra/dataStorage/dataStoragePaths';
import { createObjectManager } from '@common/base/objectManager';
import { createInMemoryDataStorage } from '@common/infra/dataStorage/inMemoryDataStorage';
import {
  DataStorageRef, ipcCopyWidgetDataStorageChannel, ipcDataStorageClearChannel, ipcDataStorageDeleteChannel, ipcDataStorageGetKeysChannel,
  ipcDataStorageGetTextChannel, ipcDataStorageSetTextChannel, ipcSharedDataChangedChannel
} from '@common/ipc/channels';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';

type Deps = Parameters<typeof createDataStorageControllers>[0];

const refs: DataStorageRef[] = [
  { kind: 'app' },
  { kind: 'telemetry' },
  { kind: 'widget', widgetId: 'W' },
  { kind: 'shared', widgetType: 'note', sharedKeyId: 'KEY' },
];

function setup(overrides?: Partial<Deps>) {
  const sendToAppWindow = jest.fn();
  const copyWidgetData = jest.fn(async () => true);
  const controllers = createDataStorageControllers({
    appDataStorage: createInMemoryDataStorage(),
    telemetryDataStorage: createInMemoryDataStorage(),
    widgetDataStorageManager: createObjectManager(async () => createInMemoryDataStorage(), copyWidgetData),
    sharedDataStorageManager: createObjectManager(async () => createInMemoryDataStorage(), async () => false),
    sendToAppWindow,
    ...overrides
  });
  const invoke = async (channel: string, ...args: unknown[]) => {
    const controller = controllers.find(c => c.channel === channel);
    return (controller!.handle as (event: unknown, ...args: unknown[]) => Promise<unknown>)(fixtureIpcMainEvent(), ...args);
  };
  return { invoke, sendToAppWindow, copyWidgetData };
}

describe('data storage controllers', () => {
  it.each(refs.filter(ref => ref.kind !== 'app'))('reads, writes, lists, deletes and clears in the $kind storage only', async ref => {
    const { invoke } = setup();
    await invoke(ipcDataStorageSetTextChannel, ref, 'a', '1');
    await invoke(ipcDataStorageSetTextChannel, ref, 'b', '2');
    expect(await invoke(ipcDataStorageGetTextChannel, ref, 'a')).toBe('1');
    for (const other of refs.filter(r => r !== ref)) {
      expect(await invoke(ipcDataStorageGetKeysChannel, other)).toEqual([]);
    }
    await invoke(ipcDataStorageDeleteChannel, ref, 'a');
    expect(await invoke(ipcDataStorageGetKeysChannel, ref)).toEqual(['b']);
    await invoke(ipcDataStorageClearChannel, ref);
    expect(await invoke(ipcDataStorageGetKeysChannel, ref)).toEqual([]);
  });

  it('reads, writes and lists app data, but refuses to erase it', async () => {
    const { invoke } = setup();
    await invoke(ipcDataStorageSetTextChannel, { kind: 'app' }, 'state', 'v');
    await expect(invoke(ipcDataStorageDeleteChannel, { kind: 'app' }, 'state')).rejects.toThrow('cannot be erased');
    await expect(invoke(ipcDataStorageClearChannel, { kind: 'app' })).rejects.toThrow('cannot be erased');
    expect(await invoke(ipcDataStorageGetTextChannel, { kind: 'app' }, 'state')).toBe('v');
    expect(await invoke(ipcDataStorageGetKeysChannel, { kind: 'app' })).toEqual(['state']);
  });

  it('keeps widgets, and shared keys of different widget types, apart', async () => {
    const { invoke } = setup();
    await invoke(ipcDataStorageSetTextChannel, { kind: 'widget', widgetId: 'W1' }, 'k', 'one');
    await invoke(ipcDataStorageSetTextChannel, { kind: 'shared', widgetType: 'note', sharedKeyId: 'KEY' }, 'k', 'note');
    expect(await invoke(ipcDataStorageGetTextChannel, { kind: 'widget', widgetId: 'W2' }, 'k')).toBeUndefined();
    expect(await invoke(ipcDataStorageGetTextChannel, { kind: 'shared', widgetType: 'to-do-list', sharedKeyId: 'KEY' }, 'k')).toBeUndefined();
  });

  it('tells the app page about each change of a shared storage, and of no other', async () => {
    const { invoke, sendToAppWindow } = setup();
    await invoke(ipcDataStorageSetTextChannel, { kind: 'app' }, 'k', 'v');
    for (const ref of refs.filter(({ kind }) => kind !== 'app')) {
      await invoke(ipcDataStorageSetTextChannel, ref, 'k', 'v');
      await invoke(ipcDataStorageGetTextChannel, ref, 'k');
      await invoke(ipcDataStorageDeleteChannel, ref, 'k');
      await invoke(ipcDataStorageClearChannel, ref);
    }
    expect(sendToAppWindow.mock.calls).toEqual(Array(3).fill([ipcSharedDataChangedChannel, 'note', 'KEY']));
  });

  it('copies the data of a widget', async () => {
    const { invoke, copyWidgetData } = setup();
    expect(await invoke(ipcCopyWidgetDataStorageChannel, 'FROM', 'TO')).toBe(true);
    expect(copyWidgetData).toHaveBeenCalledWith('FROM', 'TO');
  });

  it('rejects a storage it does not know', async () => {
    const { invoke } = setup();
    await expect(invoke(ipcDataStorageGetTextChannel, { kind: 'other' }, 'k')).rejects.toThrow('Unknown data storage');
    await expect(invoke(ipcDataStorageGetTextChannel, undefined, 'k')).rejects.toThrow();
  });

  describe('with files', () => {
    let dirPath: string;
    beforeEach(async () => {
      dirPath = await mkdtemp(join(tmpdir(), 'freeter-storage-ipc-'));
    });
    afterEach(async () => {
      jest.restoreAllMocks();
      await rm(dirPath, { recursive: true, force: true });
    });
    const setupFiles = async () => setup({
      appDataStorage: await createFileDataStorage('string', dirPath),
      telemetryDataStorage: await createFileDataStorage('string', join(dirPath, 'telemetry')),
      widgetDataStorageManager: createObjectManager(id => createFileDataStorage('string', widgetDataStoragePath(dirPath, id)), async () => true),
      sharedDataStorageManager: createObjectManager(async id => createFileDataStorage('string', sharedDataStoragePath(dirPath, id)), async () => false),
    });

    it.each(refs)('passes on a failed write of the $kind storage, keeps the old text and reports no change', async ref => {
      const { invoke, sendToAppWindow } = await setupFiles();
      await invoke(ipcDataStorageSetTextChannel, ref, 'state', 'original');
      sendToAppWindow.mockClear();
      const fs = jest.requireActual<typeof import('node:fs/promises')>('node:fs/promises');
      const error = Object.assign(new Error('full disk'), { code: 'ENOSPC' });
      jest.spyOn(fs, 'rename').mockRejectedValueOnce(error);
      jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(invoke(ipcDataStorageSetTextChannel, ref, 'state', 'replacement')).rejects.toBe(error);

      expect(await invoke(ipcDataStorageGetTextChannel, ref, 'state')).toBe('original');
      expect(sendToAppWindow).not.toHaveBeenCalled();
    });

    it.each([
      { kind: 'widget', widgetId: '..' },
      { kind: 'shared', widgetType: 'note', sharedKeyId: '../../x' },
      { kind: 'shared', widgetType: '..', sharedKeyId: 'KEY' },
    ])('rejects an id that leaves its folder: %j', async ref => {
      const { invoke } = await setupFiles();
      await expect(invoke(ipcDataStorageSetTextChannel, ref, 'k', 'v')).rejects.toThrow('Invalid');
    });
  });
});
