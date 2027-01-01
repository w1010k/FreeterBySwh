/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mapEntityCollection } from '@/base/entityCollection';
import { createEntitiesState, EntitiesState } from '@/base/state/entities';
import { createUiState, UiState } from '@/base/state/ui';
import { Widget } from '@/base/widget';
import { halveLayoutUnits, WidgetLayoutItem } from '@/base/widgetLayout';
import { MigrateVersionedObject } from '@common/base/versionedObject';
import { shallow } from 'zustand/vanilla/shallow';

export const currentAppStateVersion = 4;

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

function isPlainObject(val: unknown): val is object {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isUsableWidget(widget: unknown): widget is Widget {
  return isPlainObject(widget) && 'id' in widget && typeof widget.id === 'string' && 'type' in widget && typeof widget.type === 'string';
}

/**
 * Fills each widget's settings through its type's `createSettingsState`. A stored widget that is not an object with an
 * id and a type (damaged data) is dropped, and missing settings count as empty, so one broken widget does not stop the load.
 */
export function initAppStateWidgets(appState: AppState): AppState {
  const { widgets, widgetTypes } = appState.entities;
  const updWidgets: EntitiesState['widgets'] = {};
  for (const [id, widget] of Object.entries(isPlainObject(widgets) ? widgets : {})) {
    if (!isUsableWidget(widget)) {
      continue;
    }
    const type = widgetTypes[widget.type];
    const settings = isPlainObject(widget.settings) ? widget.settings : {};
    const coreSettings = isPlainObject(widget.coreSettings) && typeof widget.coreSettings.name === 'string' ? widget.coreSettings : { name: '' };
    updWidgets[id] = { ...widget, coreSettings, settings: type ? type.createSettingsState(settings) : settings };
  }

  return {
    ...appState,
    entities: {
      ...appState.entities,
      widgets: updWidgets
    }
  }
}

/** The one list of the UI fields that are left out of the saved state. */
function pickPersistentUi(ui: UiState) {
  const {
    copy, dragDrop, editMode, palette, memSaver, modalScreens, worktable, widgetDynamicTitles, widgetUnread, systemThemeKind, appMenuLabels,
    ...persistentUi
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

function sameWidgetsExceptExposedApi(a: EntitiesState['widgets'], b: EntitiesState['widgets']): boolean {
  if (a === b) {
    return true;
  }
  const ids = Object.keys(a);
  if (ids.length !== Object.keys(b).length) {
    return false;
  }
  return ids.every(id => {
    const wa = a[id];
    const wb = b[id];
    if (wa === wb) {
      return true;
    }
    if (!wa || !wb) {
      return false;
    }
    const { exposedApi: _a, ...restA } = wa;
    const { exposedApi: _b, ...restB } = wb;
    return shallow(restA, restB);
  });
}

function samePersistentEntities(a: EntitiesState, b: EntitiesState): boolean {
  const { widgets: widgetsA, ...restA } = a;
  const { widgets: widgetsB, ...restB } = b;
  return shallow(restA, restB) && sameWidgetsExceptExposedApi(widgetsA, widgetsB);
}

/**
 * Returns a memoized `createPersistentAppState` that hands back its previous result while the persisted entities and every
 * persisted `ui` key keep their references, so a store write that touches only runtime state skips the rebuild.
 * A widget whose only change is `exposedApi` (set on every widget mount and unmount) counts as unchanged.
 */
export function createMemoizedPersistentAppStateFactory(): (appState: AppState) => PersistentAppState {
  let last: { entities: EntitiesState; ui: ReturnType<typeof pickPersistentUi>; result: PersistentAppState } | null = null;
  return appState => {
    const ui = pickPersistentUi(appState.ui);
    if (last && shallow(last.ui, ui) && samePersistentEntities(last.entities, appState.entities)) {
      last = { ...last, entities: appState.entities };
      return last.result;
    }
    const result = createPersistentAppState(appState);
    last = { entities: appState.entities, ui, result };
    return result;
  }
}

export function isPersistentAppState(state: PersistentAppState): boolean {
  const s = state as Partial<PersistentAppState>;
  return isPlainObject(s.entities) && isPlainObject(s.ui);
}

function kindOf(val: unknown): string {
  if (Array.isArray(val)) {
    return 'array';
  }
  return val === null ? 'null' : typeof val;
}

/**
 * The stored fields whose kind (plain object, array, or primitive type) matches the default, so a damaged field falls back
 * to its default instead of crashing a selector. A field whose default is null or missing is kept as stored.
 */
function fieldsOfDefaultKind<T extends object>(defaults: T, stored: unknown): Partial<T> {
  if (!isPlainObject(stored)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(stored)) {
    const def = (defaults as Record<string, unknown>)[key];
    if (def === undefined || def === null || kindOf(def) === kindOf(val)) {
      out[key] = val;
    }
  }
  return out as Partial<T>;
}

/**
 * Whether the app would start without a part of the stored state: `mergeAppStateWithPersistentAppState` leaves out fields
 * of a wrong kind, and `initAppStateWidgets` leaves out widgets without an id or a type.
 */
export function leavesOutStoredData({ entities, ui }: PersistentAppState): boolean {
  const defaults = createAppState();
  const pairs: [defaults: object, stored: unknown][] = [
    [defaults.entities, entities],
    [defaults.ui, ui],
    [defaults.ui.appConfig, ui.appConfig],
    [defaults.ui.apps, ui.apps],
    [defaults.ui.projectSwitcher, ui.projectSwitcher],
    [defaults.ui.shelf, ui.shelf],
  ];
  return pairs.some(([def, stored]) => isPlainObject(stored) && Object.keys(fieldsOfDefaultKind(def, stored)).length < Object.keys(stored).length)
    || (isPlainObject(entities.widgets) && !Object.values(entities.widgets).every(isUsableWidget));
}

export function mergeAppStateWithPersistentAppState(
  appState: AppState,
  persistentAppState: PersistentAppState
): AppState {
  const storedUi = fieldsOfDefaultKind(appState.ui, persistentAppState.ui);
  return {
    ...appState,
    entities: {
      ...appState.entities,
      ...fieldsOfDefaultKind(appState.entities, persistentAppState.entities),
    },
    ui: {
      ...appState.ui,
      ...storedUi,
      appConfig: {
        ...appState.ui.appConfig,
        ...fieldsOfDefaultKind(appState.ui.appConfig, storedUi.appConfig),
      },
      apps: {
        ...appState.ui.apps,
        ...fieldsOfDefaultKind(appState.ui.apps, storedUi.apps),
      },
      projectSwitcher: {
        ...appState.ui.projectSwitcher,
        ...fieldsOfDefaultKind(appState.ui.projectSwitcher, storedUi.projectSwitcher),
      },
      shelf: {
        ...appState.ui.shelf,
        ...fieldsOfDefaultKind(appState.ui.shelf, storedUi.shelf),
      },
    }
  }
}

/** Items without four finite coordinates are dropped when a layout is converted; the original stays in the `-old-v` copy. */
function isLayoutItem(val: unknown): val is WidgetLayoutItem {
  if (!isPlainObject(val) || !('id' in val) || !('rect' in val) || !isPlainObject(val.rect)) {
    return false;
  }
  const { x, y, w, h } = val.rect as Record<string, unknown>;
  return [x, y, w, h].every(Number.isFinite);
}

/**
 * Version 4: the grid went back from 32x16 to 16x8 (#121, D91). Version 1 is from the time of the 16x8 grid, so it is
 * left alone. Version 2 data saved before 2026-06-06 is 16x8 too, but the version does not tell, so it is halved as
 * well.
 */
function halveWorkflowLayouts(workflows: EntitiesState['workflows']): EntitiesState['workflows'] {
  return Object.fromEntries(Object.entries(workflows).map(([id, wfl]) => [
    id,
    isPlainObject(wfl) && Array.isArray(wfl.layout)
      ? { ...wfl, layout: halveLayoutUnits(wfl.layout.filter(isLayoutItem)) }
      : wfl
  ]));
}

/**
 * Below 3, a layout field that is missing gets the default of its time, so that an update does not move the user's bars
 * (#114: a new install has one merged bar). Stored values stay.
 */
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
  if (fromVer >= 2 && fromVer < 4 && isPlainObject(toData.entities?.workflows)) {
    toData = {
      ...toData,
      entities: {
        ...toData.entities,
        workflows: halveWorkflowLayouts(toData.entities.workflows)
      }
    }
  }
  return toData;
}
