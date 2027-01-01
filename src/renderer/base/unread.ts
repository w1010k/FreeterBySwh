/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface Unread {
  /** 0: unread, but the page does not say how many. */
  count: number;
  /** The page says there are more than `count`, e.g. "9+". */
  more: boolean;
  /** A mention or a direct message. */
  forYou: boolean;
}

/** Pages with the same `source` (one web app with one login, open in several tabs) report the same messages. */
export interface UnreadSource extends Unread {
  source: string;
}

export interface UnreadBadge {
  /** Empty: shown as a dot. */
  text: string;
  /** Says the badge in words. */
  label: string;
  urgent: boolean;
}

/** Adds up the unread messages, those of one source once. Null: nothing is unread. */
export function sumUnread(sources: readonly UnreadSource[]): Unread | null {
  const bySource = new Map<string, Unread>();
  for (const { source, count, more, forYou } of sources) {
    const known = bySource.get(source);
    const isHigher = !known || count > known.count || (count === known.count && more);
    bySource.set(source, {
      count: isHigher ? count : known.count,
      more: isHigher ? more : known.more,
      forYou: forYou || !!known?.forYou
    });
  }
  const all = [...bySource.values()];
  return all.length === 0 ? null : {
    count: all.reduce((sum, { count }) => sum + count, 0),
    more: all.some(({ more }) => more),
    forYou: all.some(({ forYou }) => forYou)
  };
}

/**
 * A mention or a direct message turns the number red instead of replacing it, which would lose one of the two. The
 * label says it too, not the color alone. D98.
 */
export function createUnreadBadge({ count, more, forYou }: Unread): UnreadBadge {
  if (count === 0) {
    return { text: forYou ? '!' : '', label: forYou ? 'Unread, for you' : 'Unread', urgent: forYou };
  }
  const exact = `${count}${more ? '+' : ''}`;
  return { text: count > 99 ? '99+' : exact, label: `${exact} unread${forYou ? ', some for you' : ''}`, urgent: forYou };
}
