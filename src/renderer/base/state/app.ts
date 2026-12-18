/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mapEntityCollection } from '@/base/entityCollection';
import { createEntitiesState, EntitiesState } from '@/base/state/entities';
import { createUiState, UiState } from '@/base/state/ui';
import { MigrateVersionedObject } from '@common/base/versionedObject';
import { shallow } from 'zustand/vanilla/shallow';

export const currentAppStateVersion = 3;

export interface AppState {
  entities: EntitiesState;
  ui: UiState;
}

export function createAppState(): AppState {
  return {
    entities: createEntitiesState(),
    ui: createUiState()
  }
}

export function initAppStateWidgets(appState: AppState): AppState {
  const { widgets, widgetTypes } = appState.entities;
  const updWidgets = mapEntityCollection(widgets, widget => {
    const type = widgetTypes[widget.type];
    if (type) {
      return {
        ...widget,
        settings: type.createSettingsState(widget.settings)
      }
    }
    return widget;
  })

  return {
    ...appState,
    entities: {
      ...appState.entities,
      widgets: updWidgets
    }
  }
}

function pickPersistentUi(ui: UiState) {
  const {
    copy, dragDrop, editMode, palette, memSaver, modalScreens, worktable, widgetDynamicTitles, systemThemeKind, appMenuLabels, ...persistentUi
  } = ui
  return persistentUi;
}

export function createPersistentAppState(appState: AppState) {
  const { widgetTypes, widgets, ...persistentEntities } = appState.entities;
  return {
    entities: {
      ...persistentEntities,
      widgets: mapEntityCollection(widgets, widget => {
        const { exposedApi, ...persistentWidget } = widget;
        return persistentWidget
      })
    },
    ui: pickPersistentUi(appState.ui)
  }
}

export type PersistentAppState = ReturnType<typeof createPersistentAppState>;

/**
 * Returns a memoized `createPersistentAppState` that hands back its previous result while `entities` and every persisted `ui` key
 * keep their references, so a store write that touches only runtime UI state skips the rebuild.
 */
export function createMemoizedPersistentAppStateFactory(): (appState: AppState) => PersistentAppState {
  let last: { entities: EntitiesState; ui: ReturnType<typeof pickPersistentUi>; result: PersistentAppState } | null = null;
  return appState => {
    const ui = pickPersistentUi(appState.ui);
    if (last && shallow(last.entities, appState.entities) && shallow(last.ui, ui)) {
      return last.result;
    }
    const result = createPersistentAppState(appState);
    last = { entities: appState.entities, ui, result };
    return result;
  }
}

function isPlainObject(val: unknown): val is object {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function isPersistentAppState(state: PersistentAppState): boolean {
  const s = state as Partial<PersistentAppState>;
  return isPlainObject(s.entities) && isPlainObject(s.ui);
}

export function mergeAppStateWithPersistentAppState(
  appState: AppState,
  persistentAppState: PersistentAppState
): AppState {
  return {
    ...appState,
    entities: {
      ...appState.entities,
      ...persistentAppState.entities,
    },
    ui: {
      ...appState.ui,
      ...persistentAppState.ui,
      appConfig: {
        ...appState.ui.appConfig,
        ...persistentAppState.ui.appConfig,
      },
      apps: {
        ...appState.ui.apps,
        ...persistentAppState.ui.apps,
      },
      projectSwitcher: {
        ...appState.ui.projectSwitcher,
        ...persistentAppState.ui.projectSwitcher,
      },
      shelf: {
        ...appState.ui.shelf,
        ...persistentAppState.ui.shelf,
      },
    }
  }
}

export const migrateAppState: MigrateVersionedObject<object, PersistentAppState> = (fromData, fromVer) => {
  let toData = {
    ...fromData
  } as PersistentAppState
  if (fromVer < 2) {
    toData = {
      ...toData,
      entities: {
        ...toData.entities,
        projects: mapEntityCollection(toData.entities.projects, prj => ({
          ...prj,
          settings: {
            ...prj.settings,
            memSaver: {}
          }
        })),
        workflows: mapEntityCollection(toData.entities.workflows, wfl => ({
          ...wfl,
          settings: {
            ...wfl.settings,
            memSaver: {}
          }
        }))
      },
      ui: {
        ...toData.ui,
        appConfig: {
          ...toData.ui.appConfig,
          memSaver: {
            activateWorkflowsOnProjectSwitch: true,
            workflowInactiveAfter: -1
          }
        }
      }
    }
  }
  if (fromVer < 3 && toData.ui?.appConfig) {
    const { ui } = toData;
    const appConfig = ui.appConfig;
    toData = {
      ...toData,
      ui: {
        ...ui,
        topBar: ui.topBar ?? false,
        appConfig: {
          ...appConfig,
          workflowBarPos: appConfig.workflowBarPos ?? 'left',
          mergeTopBar: appConfig.mergeTopBar ?? false,
          mergedTopBarSide: appConfig.mergedTopBarSide ?? 'right',
        }
      }
    }
  }
  return toData;
}
