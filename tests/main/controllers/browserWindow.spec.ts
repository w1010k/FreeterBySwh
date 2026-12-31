/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ipcSetUnreadBadgeChannel, ipcShowBrowserWindowChannel } from '@common/ipc/channels';
import { createBrowserWindowControllers } from '@/controllers/browserWindow';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';
import { BrowserWindow } from '@/application/interfaces/browserWindow';

function setup() {
  const showBrowserWindowUseCase = jest.fn(async () => undefined);
  const setUnreadBadgeUseCase = jest.fn();

  const [
    showBrowserWindowController,
    setUnreadBadgeController,
  ] = createBrowserWindowControllers({
    showBrowserWindowUseCase,
    setUnreadBadgeUseCase,
  })

  return {
    showBrowserWindowUseCase,
    showBrowserWindowController,
    setUnreadBadgeUseCase,
    setUnreadBadgeController,
  }
}

describe('BrowserWindowControllers', () => {
  describe('ShowBrowserWindowController', () => {
    it('should have a right channel name', () => {
      const { channel } = setup().showBrowserWindowController;

      expect(channel).toBe(ipcShowBrowserWindowChannel)
    })

    it('should call a right usecase with right params', () => {
      const win = { 'test': 'obj' } as unknown as BrowserWindow;

      const { showBrowserWindowController, showBrowserWindowUseCase } = setup();
      const { handle } = showBrowserWindowController;
      const event = fixtureIpcMainEvent({
        getSenderBrowserWindow: () => win
      });

      handle(event);

      expect(showBrowserWindowUseCase).toHaveBeenCalledTimes(1);
      expect(showBrowserWindowUseCase).toHaveBeenCalledWith(win);
    });
  })

  it('SetUnreadBadgeController should pass the badge and the window of the sender', () => {
    const win = { 'test': 'obj' } as unknown as BrowserWindow;
    const badge = { count: 1, label: '1 unread', urgent: false, icon: '' };
    const { setUnreadBadgeController: { channel, handle }, setUnreadBadgeUseCase } = setup();

    handle(fixtureIpcMainEvent({ getSenderBrowserWindow: () => win }), badge);
    handle(fixtureIpcMainEvent({ getSenderBrowserWindow: () => null }), badge);

    expect(channel).toBe(ipcSetUnreadBadgeChannel);
    expect(setUnreadBadgeUseCase.mock.calls).toEqual([[badge, win]]);
  })
})
