/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ipcFsGetHomeDirChannel } from '@common/ipc/channels';
import { createFsControllers } from '@/controllers/fs';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';

const getHomeDirUseCaseRes = '/home/user';

function setup() {
  const getHomeDirUseCase = jest.fn(() => getHomeDirUseCaseRes);
  const getImageDataUrlUseCase = jest.fn(async () => null);

  const [
    getHomeDirController,
    getImageDataUrlController,
  ] = createFsControllers({
    getHomeDirUseCase,
    getImageDataUrlUseCase,
  })

  return {
    getHomeDirUseCase,
    getImageDataUrlUseCase,
    getHomeDirController,
    getImageDataUrlController,
  }
}

describe('FsControllers', () => {
  describe('getHomeDirController', () => {
    it('should have a right channel name', () => {
      const { channel } = setup().getHomeDirController;

      expect(channel).toBe(ipcFsGetHomeDirChannel)
    })

    it('should call a right usecase and return its result', async () => {
      const { getHomeDirController, getHomeDirUseCase } = setup();
      const { handle } = getHomeDirController;
      const event = fixtureIpcMainEvent();

      const res = await handle(event);

      expect(getHomeDirUseCase).toHaveBeenCalledTimes(1);
      expect(res).toBe(getHomeDirUseCaseRes);
    });
  })
})
