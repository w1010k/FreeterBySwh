/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { registerControllers } from '@/controllers/controller';
import { fixtureIpcMainEvent, mockIpcMain } from '@tests/infra/mocks/ipcMain';

function setup() {
  const ipcMain = mockIpcMain();

  return {
    ipcMain
  }
}


describe('Controller', () => {
  describe('registerControllers()', () => {
    it('should do nothing, when the controllers array is empty', () => {
      const { ipcMain } = setup();

      registerControllers(ipcMain, [], jest.fn());

      expect(ipcMain.handle).not.toHaveBeenCalled();
    });

    it('should setup handlers on specified ipcMain channels that pass args through to the controller', async () => {
      const { ipcMain } = setup();
      const event = fixtureIpcMainEvent();
      const handle1 = jest.fn(async () => 'res-1');
      const handle2 = jest.fn(async () => 'res-2');

      registerControllers(ipcMain, [
        { channel: 'CHANNEL-1', handle: handle1 },
        { channel: 'CHANNEL-2', handle: handle2 },
      ], jest.fn());

      expect(ipcMain.handle).toHaveBeenCalledTimes(2);
      const [[channel1, wrapped1], [channel2, wrapped2]] = jest.mocked(ipcMain.handle).mock.calls;
      expect(channel1).toBe('CHANNEL-1');
      expect(channel2).toBe('CHANNEL-2');
      await expect(wrapped1(event, 'a', 1)).resolves.toBe('res-1');
      await expect(wrapped2(event)).resolves.toBe('res-2');
      expect(handle1).toHaveBeenCalledWith(event, 'a', 1);
    });

    it('should report a handler error with its channel and rethrow the same error', async () => {
      const { ipcMain } = setup();
      const error = new Error('boom');
      const onError = jest.fn();

      registerControllers(ipcMain, [{ channel: 'CHANNEL-1', handle: async () => { throw error } }], onError);

      const [[, wrapped]] = jest.mocked(ipcMain.handle).mock.calls;
      await expect(wrapped(fixtureIpcMainEvent())).rejects.toBe(error);
      expect(onError).toHaveBeenCalledWith('CHANNEL-1', error);
    });

    it('should not report anything when the handler succeeds', async () => {
      const { ipcMain } = setup();
      const onError = jest.fn();

      registerControllers(ipcMain, [{ channel: 'CHANNEL-1', handle: async () => 'ok' }], onError);

      const [[, wrapped]] = jest.mocked(ipcMain.handle).mock.calls;
      await wrapped(fixtureIpcMainEvent());
      expect(onError).not.toHaveBeenCalled();
    });
  })
})
