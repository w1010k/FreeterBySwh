/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useEffect, useRef, useState } from 'react';
import { Unread, UnreadSource } from '@/base/unread';
import { WidgetApi } from '@/widgets/appModules';

export interface PageUnread extends Unread {
  /** The address in Gmail's title. It tells apart the accounts of one login. */
  account: string;
  /** Read from the title of Gmail's inbox, the one view that tells all unread mail. */
  inbox: boolean;
}

const gmailTitle = /^(.*?)(?:\s\((\d[\d,]*)(\+?)\))?\s-\s(\S+@\S+)\s-\s/;
const inboxLabel = /^\s*(Inbox|받은편지함)$/;
const draftsLabel = /^\s*(Drafts|임시보관함)$/;

function countedUnread(digits: string | undefined, plus: string | undefined, account = '', inbox = false): PageUnread | undefined {
  const count = Number((digits ?? '').replace(/,/g, ''));
  return count > 0 ? { count, more: plus === '+', forYou: false, account, inbox } : undefined;
}

/**
 * The unread mark that web apps put in their page title, or undefined without one: a count in front ("(3) Chat"), Gmail's
 * count before the address ("Inbox (3) - a@b.c - Gmail"), "!" (Slack: a mention or a direct message), "*" or "•" (unread,
 * not counted). `prev`: what the page said before. An open mail does not tell the count of the inbox, so it stays.
 * These are the formats seen in real titles. Gmail labels are known in Korean and English: in another language the mark
 * goes away while a mail is open. A document named "(1) Summary" counts as one unread: the title does not tell.
 */
export function parseUnread(pageTitle: string, prev?: PageUnread): PageUnread | undefined {
  const counted = /^\s*\((\d[\d,]*)(\+?)\)\s/.exec(pageTitle);
  if (counted) {
    return countedUnread(counted[1], counted[2]);
  }
  const gmail = gmailTitle.exec(pageTitle);
  if (gmail) {
    const [, label, digits, plus, account] = gmail;
    const inbox = inboxLabel.test(label);
    if (!inbox && prev?.inbox && prev.account === account) {
      return prev;
    }
    return draftsLabel.test(label) ? undefined : countedUnread(digits, plus, account, inbox);
  }
  const mark = /^\s*([!*•])\s/.exec(pageTitle)?.[1];
  return mark ? { count: 0, more: false, forYou: mark === '!', account: '', inbox: false } : undefined;
}

export const unreadDropDelayMs = 2000;
/** A page that loads has no mark for a while. It ends, so a page that never stops loading does not keep an old number. */
export const unreadDropDelayLoadingMs = 10000;

const rank = (unread: PageUnread | undefined) => (unread ? 1 + unread.count * 4 + (unread.forYou ? 2 : 0) + (unread.more ? 1 : 0) : 0);

/**
 * Follows the title of one page. More unread shows at once. Less shows when it stays: a page can blink its title between
 * "(1) Chat" and other text, and a page that loads has no mark yet. The highest value seen in the wait is what is left.
 * One for each page: for the sum, one blinking page would hold back the drop of another.
 */
function createUnreadFollower(onChange: (unread: PageUnread | undefined) => void) {
  let shown: PageUnread | undefined;
  let latest: PageUnread | undefined;
  let highest: PageUnread | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isLoadingWait = false;

  const show = (unread: PageUnread | undefined) => {
    clearTimeout(timer);
    timer = undefined;
    if (JSON.stringify(unread) !== JSON.stringify(shown)) {
      shown = unread;
      onChange(unread);
    }
  };
  const wait = (loading: boolean) => {
    clearTimeout(timer);
    highest = latest;
    isLoadingWait = loading;
    timer = setTimeout(() => {
      show(highest);
      if (rank(latest) < rank(shown)) {
        wait(false);
      }
    }, loading ? unreadDropDelayLoadingMs : unreadDropDelayMs);
  };

  return {
    follow: (pageTitle: string, loading: boolean) => {
      latest = parseUnread(pageTitle, latest);
      if (rank(latest) >= rank(shown)) {
        show(latest);
      } else if (timer === undefined || (isLoadingWait && !loading)) {
        wait(loading);
      } else if (rank(latest) > rank(highest)) {
        highest = latest;
      }
    },
    stop: () => clearTimeout(timer)
  };
}

/** What is unread in each page, by its id. */
export function usePageUnread(pages: readonly { id: number; title: string; loading: boolean }[]): Record<number, PageUnread | undefined> {
  const [unread, setUnread] = useState<Record<number, PageUnread | undefined>>({});
  const followersRef = useRef(new Map<number, ReturnType<typeof createUnreadFollower>>());
  const json = JSON.stringify(pages);
  useEffect(() => {
    const followers = followersRef.current;
    for (const { id, title, loading } of JSON.parse(json) as typeof pages) {
      const follower = followers.get(id) ?? createUnreadFollower(value => setUnread(prev => ({ ...prev, [id]: value })));
      followers.set(id, follower);
      follower.follow(title, loading);
    }
  }, [json]);
  useEffect(() => {
    const followers = followersRef.current;
    return () => followers.forEach(({ stop }) => stop());
  }, []);
  return unread;
}

/** Tells the app what is unread in the widget, and that nothing is when the widget goes away. */
export function usePublishedUnread(sources: readonly UnreadSource[], setUnread: WidgetApi['setUnread']): void {
  const json = JSON.stringify(sources);
  useEffect(() => setUnread(JSON.parse(json)), [json, setUnread]);
  useEffect(() => () => setUnread([]), [setUnread]);
}
