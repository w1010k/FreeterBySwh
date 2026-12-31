/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createUnreadBadge, sumUnread, UnreadSource } from '@/base/unread';

const src = (source: string, count: number, props: Partial<UnreadSource> = {}): UnreadSource => ({ source, count, more: false, forYou: false, ...props });

describe('sumUnread()', () => {
  it('adds up different apps', () => {
    expect(sumUnread([src('mail', 3), src('chat', 9, { more: true }), src('slack', 0, { forYou: true })])).toEqual({ count: 12, more: true, forYou: true });
    expect(sumUnread([])).toBeNull();
  })

  it('counts an app that is open in several tabs once, with its highest number', () => {
    expect(sumUnread([src('notion', 3), src('notion', 3), src('notion', 2), src('mail', 1)])).toEqual({ count: 4, more: false, forYou: false });
    expect(sumUnread([src('a', 9), src('a', 9, { more: true }), src('a', 0, { forYou: true })])).toEqual({ count: 9, more: true, forYou: true });
  })
})

describe('createUnreadBadge()', () => {
  it.each([
    [src('', 3), { text: '3', label: '3 unread', urgent: false }],
    [src('', 9, { more: true }), { text: '9+', label: '9+ unread', urgent: false }],
    [src('', 99), { text: '99', label: '99 unread', urgent: false }],
    [src('', 1234), { text: '99+', label: '1234 unread', urgent: false }],
    [src('', 5, { forYou: true }), { text: '5', label: '5 unread, some for you', urgent: true }],
    [src('', 0, { forYou: true }), { text: '!', label: 'Unread, for you', urgent: true }],
    [src('', 0), { text: '', label: 'Unread', urgent: false }],
  ])('shows %j', (unread, badge) => {
    expect(createUnreadBadge(unread)).toEqual(badge);
  })
})
