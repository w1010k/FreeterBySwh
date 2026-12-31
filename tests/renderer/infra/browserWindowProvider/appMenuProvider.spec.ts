/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createBrowserWindowProvider } from '@/infra/browserWindowProvider/browserWindowProvider';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { ipcSetUnreadBadgeChannel, ipcShowBrowserWindowChannel } from '@common/ipc/channels';

jest.mock('@/infra/mainApi/mainApi');

function setup() {
  const browserWindowProvider = createBrowserWindowProvider();

  return {
    browserWindowProvider
  }
}

describe('BrowserWindowProvider', () => {
  beforeEach(() => jest.resetAllMocks())

  describe('show', () => {
    it('should send a message to the main process via "show-browser-window" channel with right args', async () => {
      const { browserWindowProvider } = setup();
      (<jest.MockedFunction<typeof electronIpcRenderer.invoke>>electronIpcRenderer.invoke).mockResolvedValue(undefined);

      await browserWindowProvider.show();

      expect(electronIpcRenderer.invoke).toHaveBeenCalledTimes(1);
      expect(electronIpcRenderer.invoke).toHaveBeenCalledWith(ipcShowBrowserWindowChannel);
    })
  })

  it('should send the number, the words and the picture of the unread badge, and null for none', async () => {
    const { browserWindowProvider } = setup();
    const ctx = {
      beginPath: jest.fn(), arc: jest.fn(), fill: jest.fn(), fillText: jest.fn(),
      measureText: () => ({ actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 0 })
    };
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as null);
    jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA');

    await browserWindowProvider.setUnreadBadge({ count: 120, more: false, forYou: true });
    await browserWindowProvider.setUnreadBadge(null);

    expect(ctx.fillText).toHaveBeenCalledWith('99+', 16, 26);
    expect((electronIpcRenderer.invoke as jest.Mock).mock.calls).toEqual([
      [ipcSetUnreadBadgeChannel, { count: 120, label: '120 unread, some for you', urgent: true, icon: 'data:image/png;base64,AA' }],
      [ipcSetUnreadBadgeChannel, null]
    ]);
  })
})
