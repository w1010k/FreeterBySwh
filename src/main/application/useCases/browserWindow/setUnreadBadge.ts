/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { TrayProvider } from '@/application/interfaces/trayProvider';
import { UnreadBadge, UnreadBadgeProvider } from '@/application/interfaces/unreadBadgeProvider';

interface Deps {
  unreadBadgeProvider: UnreadBadgeProvider;
  trayProvider: Pick<TrayProvider, 'setUnread'>;
}

const maxLabelLength = 100;
const maxIconLength = 20000;

function isUnreadBadge(val: unknown): val is UnreadBadge {
  if (typeof val !== 'object' || val === null) {
    return false;
  }
  const { count, label, urgent, icon } = val as Partial<Record<keyof UnreadBadge, unknown>>;
  return Number.isSafeInteger(count) && (count as number) >= 0
    && typeof label === 'string' && label.length <= maxLabelLength
    && typeof urgent === 'boolean'
    && typeof icon === 'string' && icon.length <= maxIconLength && /^(data:image\/png;base64,[A-Za-z0-9+/]+=*)?$/.test(icon);
}

export function createSetUnreadBadgeUseCase({ unreadBadgeProvider, trayProvider }: Deps) {
  /** A badge that is not valid takes the old one away: a wrong number is worse than none. */
  return function setUnreadBadgeUseCase(badge: unknown, windowTarget: BrowserWindow): void {
    const shown = isUnreadBadge(badge) ? badge : null;
    unreadBadgeProvider.setBadge(shown, windowTarget);
    trayProvider.setUnread(shown);
  }
}

export type SetUnreadBadgeUseCase = ReturnType<typeof createSetUnreadBadgeUseCase>;
