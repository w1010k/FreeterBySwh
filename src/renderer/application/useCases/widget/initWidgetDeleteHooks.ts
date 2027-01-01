/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';

type Deps = {
  appStore: AppStore;
}

/**
 * Widgets leave the state in many places (delete widget, workflow, project, Project
 * Manager); one watcher tells the widget type, so it can end what runs outside its view,
 * and drops the runtime titles the deleted widgets published.
 */
export function createInitWidgetDeleteHooksUseCase({ appStore }: Deps) {
  return () => {
    appStore.subscribeWithStrictEq(state => state.entities.widgets, (widgets, prev) => {
      /** By key, not by size: one change can delete a widget and add another. */
      const deletedIds: string[] = [];
      for (const id of Object.keys(prev)) {
        const widget = prev[id];
        if (widget && !widgets[id]) {
          deletedIds.push(id);
          appStore.get().entities.widgetTypes[widget.type]?.onDeleted?.(id);
        }
      }
      const state = appStore.get();
      if (deletedIds.some(id => id in state.ui.widgetDynamicTitles)) {
        const widgetDynamicTitles = { ...state.ui.widgetDynamicTitles };
        for (const id of deletedIds) {
          delete widgetDynamicTitles[id];
        }
        appStore.set({ ...state, ui: { ...state.ui, widgetDynamicTitles } });
      }
    });
  };
}

export type InitWidgetDeleteHooksUseCase = ReturnType<typeof createInitWidgetDeleteHooksUseCase>;
