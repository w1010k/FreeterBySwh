/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindowProvider } from '@/application/interfaces/browserWindowProvider';
import { AppStore } from '@/application/interfaces/store';
import { sumUnread } from '@/base/unread';

type Deps = {
  appStore: AppStore;
  browserWindow: BrowserWindowProvider;
}

/**
 * Keeps the unread badge on the taskbar icon in step with all widgets. Tells the window only when the total changes.
 * Always tells once at the start: after a reload of the page main still has the old badge. Widgets of other projects
 * count too.
 */
export function createInitUnreadBadgeUseCase({ appStore, browserWindow }: Deps) {
  return function initUnreadBadgeUseCase(): void {
    let shown: string | undefined;
    appStore.subscribeWithStrictEq(state => state.ui.widgetUnread, widgetUnread => {
      const total = sumUnread(Object.values(widgetUnread).flat());
      const next = JSON.stringify(total);
      if (next !== shown) {
        shown = next;
        browserWindow.setUnreadBadge(total).catch(err => console.error('Unread badge', err));
      }
    }, { fireImmediately: true });
  }
}

export type InitUnreadBadgeUseCase = ReturnType<typeof createInitUnreadBadgeUseCase>;
