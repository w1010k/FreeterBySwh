/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { EntityId } from '@/base/entity';
import { entityStateActions, modalScreensStateActions } from '@/base/state/actions';
import { WidgetEnv } from '@/base/widget';

type Deps = {
  appStore: AppStore;
}

/**
 * Does not open for a type that is not registered (a removed widget): with no editor the screen stays empty, and it
 * would keep the main screen inert until a restart.
 */
export function createOpenWidgetSettingsUseCase({
  appStore,
}: Deps) {
  const useCase = (widgetId: EntityId, env: WidgetEnv) => {
    let state = appStore.get();
    const widget = entityStateActions.widgets.getOne(state, widgetId);

    if (widget && entityStateActions.widgetTypes.getOne(state, widget.type)) {
      state = modalScreensStateActions.openModalScreen(state, 'widgetSettings', {
        widgetInEnv: {
          widget,
          env: {
            ...env,
            isPreview: true
          }
        }
      });
      appStore.set(state);
    }
  }

  return useCase;
}

export type OpenWidgetSettingsUseCase = ReturnType<typeof createOpenWidgetSettingsUseCase>;
