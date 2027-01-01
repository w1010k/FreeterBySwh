/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { EntityId } from '@/base/entity';
import { UnreadSource } from '@/base/unread';

type Deps = {
  appStore: AppStore;
}

/** Writes nothing for the same content: each write runs every selector. */
export function createSetWidgetUnreadUseCase({ appStore }: Deps) {
  return function setWidgetUnreadUseCase(widgetId: EntityId, sources: readonly UnreadSource[]): void {
    const state = appStore.get();
    const { [widgetId]: current = [], ...others } = state.ui.widgetUnread;
    if (JSON.stringify(current) === JSON.stringify(sources)) {
      return;
    }
    appStore.set({
      ...state,
      ui: { ...state.ui, widgetUnread: sources.length === 0 ? others : { ...others, [widgetId]: sources } }
    });
  }
}

export type SetWidgetUnreadUseCase = ReturnType<typeof createSetWidgetUnreadUseCase>;
