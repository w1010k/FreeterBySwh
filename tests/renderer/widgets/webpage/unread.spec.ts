/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PageUnread, parseUnread } from '@/widgets/webpage/unread';

describe('parseUnread()', () => {
  it.each([
    ['(3) Telegram Web', { count: 3 }],
    ['(9+) Notion', { count: 9, more: true }],
    ['(1,234) Chat', { count: 1234 }],
    ['받은편지함 (3) - someone@example.com - Gmail', { count: 3, account: 'someone@example.com', inbox: true }],
    ['Inbox (1,234) - someone@example.com - Gmail', { count: 1234, account: 'someone@example.com', inbox: true }],
    ['Work (2) - someone@example.com - Gmail', { count: 2, account: 'someone@example.com' }],
    ['! general (Channel) - Team - Slack', { count: 0, forYou: true }],
    ['* general (Channel) - Team - Slack', { count: 0 }],
    ['• Discord | #general', { count: 0 }],
  ])('reads %s', (title, unread) => {
    expect(parseUnread(title)).toEqual({ more: false, forYou: false, account: '', inbox: false, ...unread });
  })

  it.each([
    '', 'Telegram Web', '(0) Chat', 'Report (3)', 'Report (3) - final', '(draft) Report', '(3.5) Rating', '[3] Report', '!important', '*args', '받은편지함 - someone@example.com - Gmail',
    'Drafts (12) - someone@example.com - Gmail', '임시보관함 (12) - someone@example.com - Gmail', 'Subject - someone@example.com - Gmail'
  ])('finds no mark in "%s"', title => {
    expect(parseUnread(title)).toBeUndefined();
  })

  it('keeps the count of the inbox while a mail or another view of the same account is open', () => {
    const inbox = parseUnread('Inbox (5) - a@x.y - Gmail') as PageUnread;
    expect(parseUnread('Subject - a@x.y - Gmail', inbox)).toBe(inbox);
    expect(parseUnread('Drafts (12) - a@x.y - Gmail', inbox)).toBe(inbox);
    expect(parseUnread('Subject - b@x.y - Gmail', inbox)).toBeUndefined();
    expect(parseUnread('Inbox - a@x.y - Gmail', inbox)).toBeUndefined();
    expect(parseUnread('Inbox (4) - a@x.y - Gmail', inbox)).toMatchObject({ count: 4 });
  })
})
