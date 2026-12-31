/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { createUnreadBadgeProvider } from '@/infra/unreadBadgeProvider/unreadBadgeProvider';
import { app } from 'electron';

jest.mock('electron', () => ({
  app: { setBadgeCount: jest.fn() },
  nativeImage: { createFromDataURL: (url: string) => ({ url, isEmpty: () => url === '' }) }
}));

const realPlatform = process.platform;
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value });

function setupWindow() {
  const onShow: (() => void)[] = [];
  const setOverlayIcon = jest.fn();
  const win = { setOverlayIcon, on: (event: string, fn: () => void) => { if (event === 'show') { onShow.push(fn); } } } as unknown as BrowserWindow;
  return { win, setOverlayIcon, onShow };
}

describe('unreadBadgeProvider', () => {
  afterEach(() => setPlatform(realPlatform));

  it('puts the newest badge back when a hidden window is shown again on Windows', () => {
    setPlatform('win32');
    const { win, setOverlayIcon, onShow } = setupWindow();
    const { setBadge } = createUnreadBadgeProvider();

    setBadge({ count: 1, label: '1 unread', urgent: false, icon: 'one' }, win);
    setBadge({ count: 2, label: '2 unread', urgent: false, icon: 'two' }, win);
    expect(setOverlayIcon).toHaveBeenLastCalledWith(expect.objectContaining({ url: 'two' }), '2 unread');
    setOverlayIcon.mockClear();
    onShow.forEach(fn => fn());
    expect(setOverlayIcon.mock.calls).toEqual([[expect.objectContaining({ url: 'two' }), '2 unread']]);

    setBadge(null, win);
    expect(setOverlayIcon).toHaveBeenLastCalledWith(null, '');
  })

  it('sets the badge count of the app elsewhere, without a number when it is not counted', () => {
    setPlatform('darwin');
    const { win, setOverlayIcon } = setupWindow();
    const { setBadge } = createUnreadBadgeProvider();

    setBadge({ count: 7, label: '', urgent: false, icon: '' }, win);
    setBadge({ count: 0, label: '', urgent: false, icon: '' }, win);
    setBadge(null, win);

    expect((app.setBadgeCount as jest.Mock).mock.calls).toEqual([[7], [undefined], [0]]);
    expect(setOverlayIcon).not.toHaveBeenCalled();
  })
})
