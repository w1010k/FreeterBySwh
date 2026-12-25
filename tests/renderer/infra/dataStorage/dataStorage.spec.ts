/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  DataStorageRef, ipcCopyWidgetDataStorageChannel, ipcDataStorageClearChannel, ipcDataStorageDeleteChannel, ipcDataStorageGetKeysChannel,
  ipcDataStorageGetTextChannel, ipcDataStorageSetTextChannel
} from '@common/ipc/channels';
import { copyWidgetDataStorage, createDataStorage } from '@/infra/dataStorage/dataStorage';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';

jest.mock('@/infra/mainApi/mainApi');
const invoke = electronIpcRenderer.invoke as jest.MockedFunction<typeof electronIpcRenderer.invoke>;

describe('createDataStorage()', () => {
  beforeEach(() => jest.resetAllMocks());

  it('asks main for each operation on the given storage and returns its answer', async () => {
    const ref: DataStorageRef = { kind: 'widget', widgetId: 'W' };
    const storage = createDataStorage(ref);

    invoke.mockResolvedValueOnce('text');
    expect(await storage.getText('k')).toBe('text');
    await storage.setText('k', 'v');
    await storage.deleteItem('k');
    await storage.clear();
    invoke.mockResolvedValueOnce(['k']);
    expect(await storage.getKeys()).toEqual(['k']);

    expect(invoke.mock.calls).toEqual([
      [ipcDataStorageGetTextChannel, ref, 'k'],
      [ipcDataStorageSetTextChannel, ref, 'k', 'v'],
      [ipcDataStorageDeleteChannel, ref, 'k'],
      [ipcDataStorageClearChannel, ref],
      [ipcDataStorageGetKeysChannel, ref],
    ]);
  });

  it('copyWidgetDataStorage() returns whether main copied the data', async () => {
    invoke.mockResolvedValueOnce(true);
    expect(await copyWidgetDataStorage('FROM', 'TO')).toBe(true);
    expect(invoke).toHaveBeenCalledWith(ipcCopyWidgetDataStorageChannel, 'FROM', 'TO');
  });
});
