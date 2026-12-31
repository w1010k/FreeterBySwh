/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { createSetUnreadBadgeUseCase } from '@/application/useCases/browserWindow/setUnreadBadge';

const win = {} as BrowserWindow;
const badge = { count: 3, label: '3 unread', urgent: false, icon: 'data:image/png;base64,iVBORw0KGgo=' };

function setup() {
  const setBadge = jest.fn();
  const setUnread = jest.fn();
  return { setBadge, setUnread, useCase: createSetUnreadBadgeUseCase({ unreadBadgeProvider: { setBadge }, trayProvider: { setUnread } }) };
}

describe('setUnreadBadgeUseCase()', () => {
  it('sets and clears the badge on the window and the tray', () => {
    const { setBadge, setUnread, useCase } = setup();
    useCase(badge, win);
    useCase(null, win);
    expect(setBadge.mock.calls).toEqual([[badge, win], [null, win]]);
    expect(setUnread.mock.calls).toEqual([[badge], [null]]);
  })

  it('still tells the tray when the taskbar picture could not be drawn', () => {
    const { setUnread, useCase } = setup();
    useCase({ ...badge, icon: '' }, win);
    expect(setUnread).toHaveBeenLastCalledWith({ ...badge, icon: '' });
  })

  it.each([
    ['no object', '3'],
    ['a count that is not a whole number', { ...badge, count: 1.5 }],
    ['a negative count', { ...badge, count: -1 }],
    ['a label that is not text', { ...badge, label: 3 }],
    ['no word on who it is for', { ...badge, urgent: undefined }],
    ['a long label', { ...badge, label: 'x'.repeat(101) }],
    ['an image from another address', { ...badge, icon: 'https://a.test/i.png' }],
    ['an image of another type', { ...badge, icon: 'data:image/svg+xml;base64,AAAA' }],
    ['a big image', { ...badge, icon: badge.icon.replace('=', 'A'.repeat(20000)) }],
  ])('takes the badge away for %s', (_, val) => {
    const { setBadge, setUnread, useCase } = setup();
    useCase(val, win);
    expect(setBadge.mock.calls).toEqual([[null, win]]);
    expect(setUnread.mock.calls).toEqual([[null]]);
  })
})
