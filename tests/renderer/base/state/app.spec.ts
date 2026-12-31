/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppState, initAppStateWidgets, createPersistentAppState, createMemoizedPersistentAppStateFactory, mergeAppStateWithPersistentAppState, PersistentAppState, isPersistentAppState, leavesOutStoredData } from '@/base/state/app';
import { CreateSettingsState } from '@/widgets/appModules';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';
import { fixtureAppConfig } from '@tests/base/fixtures/appConfig';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppAInColl, fixtureAppBInColl, fixtureProjectAInColl, fixtureProjectBInColl, fixtureWidgetAInColl, fixtureWidgetBInColl, fixtureWidgetCInColl, fixtureWidgetTypeAInColl, fixtureWorkflowAInColl, fixtureWorkflowBInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureProjectSwitcher } from '@tests/base/state/fixtures/projectSwitcher'
import { fixtureShelf } from '@tests/base/state/fixtures/shelf'
import { fixtureApps } from '@tests/base/state/fixtures/apps';
import { EditTogglePos } from '@/base/state/ui';

type Settings = {
  prop: string;
  newProp: number;
}

const createSettingsState: CreateSettingsState<Settings> = settings => ({
  prop: typeof settings.prop === 'string' ? settings.prop : '',
  newProp: typeof settings.newProp === 'number' ? settings.newProp : (typeof settings.oldProp1 === 'number' ? settings.oldProp1 : (typeof settings.oldProp2 === 'number' ? settings.oldProp2 : 0)),
})

describe('AppState', () => {
  describe('initAppStateWidgets', () => {
    it('drops stored widgets that are not objects with an id and a type, and treats missing settings as empty', () => {
      const state = fixtureAppState({
        entities: {
          widgetTypes: { ...fixtureWidgetTypeAInColl({ id: 'T', createSettingsState }) },
        }
      });
      const damaged: AppState = {
        ...state,
        entities: {
          ...state.entities,
          widgets: {
            W1: null,
            W2: { id: 'W2', type: 'T', settings: null, coreSettings: { name: 'Kept' } },
            W3: { id: 'W3' },
          } as unknown as AppState['entities']['widgets']
        }
      };

      const { widgets } = initAppStateWidgets(damaged).entities;

      expect(Object.keys(widgets)).toEqual(['W2']);
      expect(widgets.W2?.settings).toEqual({ prop: '', newProp: 0 });
      expect(widgets.W2?.coreSettings.name).toBe('Kept');
    })

    it('should update widgets\' settings to the current structure', async () => {
      const widgetType = 'WIDGET-TYPE';
      const state = fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetType,
              createSettingsState
            })
          },
          widgets: {
            ...fixtureWidgetAInColl({ id: 'A', type: widgetType, settings: { prop: 'val1', oldProp1: 123, obsolete: '-' } }),
            ...fixtureWidgetBInColl({ id: 'B', type: widgetType, settings: { prop: 'val1', newProp: 222 } }),
            ...fixtureWidgetCInColl({ id: 'C', type: widgetType, settings: { prop: 'val2', oldProp2: 456 } }),
          }
        }
      });
      const expectState: AppState = {
        ...state,
        entities: {
          ...state.entities,
          widgets: {
            'A': { ...state.entities.widgets['A']!, settings: { prop: 'val1', newProp: 123 } },
            'B': { ...state.entities.widgets['B']!, settings: { prop: 'val1', newProp: 222 } },
            'C': { ...state.entities.widgets['C']!, settings: { prop: 'val2', newProp: 456 } },
          }
        }
      }

      const gotState = initAppStateWidgets(state);

      expect(gotState).toEqual(expectState);
    })

    it('should not update settings for widgets of unknown type', async () => {
      const widgetType = 'WIDGET-TYPE';
      const unknownType = 'UNKNOWN-TYPE';
      const state = fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetType,
              createSettingsState
            })
          },
          widgets: {
            ...fixtureWidgetAInColl({ id: 'A', type: unknownType, settings: { prop: 'val1', oldProp1: 123, obsolete: '-' } }),
            ...fixtureWidgetBInColl({ id: 'B', type: unknownType, settings: { prop: 'val1', newProp: 222 } }),
            ...fixtureWidgetCInColl({ id: 'C', type: widgetType, settings: { prop: 'val2', oldProp2: 456 } }),
          }
        }
      });
      const expectState: AppState = {
        ...state,
        entities: {
          ...state.entities,
          widgets: {
            ...state.entities.widgets,
            'C': { ...state.entities.widgets['C']!, settings: { prop: 'val2', newProp: 456 } },
          }
        }
      }

      const gotState = initAppStateWidgets(state);

      expect(gotState).toEqual(expectState);
    })
  })

  describe('createPersistentAppState', () => {
    it('creates PersistentAppState by picking props from AppState that should be persisted', () => {
      const widgetA = fixtureWidgetA({ exposedApi: { some: 'object' } });
      const state = fixtureAppState({
        entities: {
          apps: fixtureAppAInColl(),
          projects: fixtureProjectAInColl(),
          widgets: {
            [widgetA.id]: widgetA
          },
          widgetTypes: fixtureWidgetTypeAInColl(),
          workflows: fixtureWorkflowAInColl()
        },
      });
      const { exposedApi: _, ...persistentWidgetA } = widgetA;
      const expectPersistentState: PersistentAppState = {
        entities: {
          apps: state.entities.apps,
          projects: state.entities.projects,
          sharedDataKeys: state.entities.sharedDataKeys,
          widgets: {
            [persistentWidgetA.id]: persistentWidgetA
          },
          workflows: state.entities.workflows
        },
        ui: {
          appConfig: state.ui.appConfig,
          apps: state.ui.apps,
          menuBar: state.ui.menuBar,
          topBar: state.ui.topBar,
          editTogglePos: state.ui.editTogglePos,
          projectSwitcher: state.ui.projectSwitcher,
          shelf: state.ui.shelf
        }
      }

      const gotPersistentState = createPersistentAppState(state);

      expect(gotPersistentState).toEqual(expectPersistentState);
    })
  })

  describe('createMemoizedPersistentAppStateFactory', () => {
    it('returns the previous result while only runtime UI state changes, and rebuilds on a persisted change', () => {
      const factory = createMemoizedPersistentAppStateFactory();
      const state = fixtureAppState({});
      const first = factory(state);
      expect(first).toEqual(createPersistentAppState(state));

      const titleChanged: AppState = { ...state, ui: { ...state.ui, widgetDynamicTitles: { W: '00:59' }, widgetUnread: { W: [] } } };
      expect(factory(titleChanged)).toBe(first);

      const shelfChanged: AppState = { ...titleChanged, ui: { ...titleChanged.ui, shelf: { ...titleChanged.ui.shelf } } };
      const second = factory(shelfChanged);
      expect(second).not.toBe(first);
      expect(second).toEqual(createPersistentAppState(shelfChanged));

      const entitiesChanged: AppState = { ...shelfChanged, entities: { ...shelfChanged.entities, workflows: { ...shelfChanged.entities.workflows } } };
      expect(factory(entitiesChanged)).not.toBe(second);
    })

    it('treats a widget whose only change is exposedApi as unchanged, and rebuilds when a widget changes or goes away', () => {
      const factory = createMemoizedPersistentAppStateFactory();
      const state = fixtureAppState({ entities: { widgets: { ...fixtureWidgetAInColl({ id: 'W1' }), ...fixtureWidgetBInColl({ id: 'W2' }) } } });
      const first = factory(state);
      const withApi = (s: AppState, exposedApi: object): AppState => ({
        ...s,
        entities: { ...s.entities, widgets: { ...s.entities.widgets, W1: { ...s.entities.widgets.W1!, exposedApi } } }
      });

      const mounted = withApi(state, { control: () => true });
      expect(factory(mounted)).toBe(first);
      expect(factory(withApi(mounted, {}))).toBe(first);

      const renamed: AppState = {
        ...mounted,
        entities: { ...mounted.entities, widgets: { ...mounted.entities.widgets, W1: { ...mounted.entities.widgets.W1!, settings: { x: 1 } } } }
      };
      const second = factory(renamed);
      expect(second).not.toBe(first);
      expect(second.entities.widgets.W1).toEqual(expect.objectContaining({ settings: { x: 1 } }));

      const { W2: _removed, ...widgetsWithoutW2 } = renamed.entities.widgets;
      expect(factory({ ...renamed, entities: { ...renamed.entities, widgets: widgetsWithoutW2 } })).not.toBe(second);
    })
  })

  describe('mergeAppStateWithPersistentAppState', () => {
    it('falls back to the default for a stored field of the wrong kind, and keeps the rest', () => {
      const state = fixtureAppState({});
      const damaged = {
        entities: { projects: null, workflows: [], apps: { A: { id: 'A' } } },
        ui: {
          projectSwitcher: { projectIds: 'p1', currentProjectId: 'p1' },
          shelf: { widgetList: null },
          appConfig: { workflowBarWidth: '200' },
        }
      } as unknown as PersistentAppState;

      const merged = mergeAppStateWithPersistentAppState(state, damaged);

      expect(merged.entities.projects).toEqual(state.entities.projects);
      expect(merged.entities.workflows).toEqual(state.entities.workflows);
      expect(merged.entities.apps).toEqual({ A: { id: 'A' } });
      expect(merged.ui.projectSwitcher.projectIds).toEqual(state.ui.projectSwitcher.projectIds);
      expect(merged.ui.projectSwitcher.currentProjectId).toBe('p1');
      expect(merged.ui.shelf.widgetList).toEqual(state.ui.shelf.widgetList);
      expect(merged.ui.appConfig.workflowBarWidth).toBe(state.ui.appConfig.workflowBarWidth);
    })

    it('correctly merges AppState with all PersistentAppState props', () => {
      const widgetA = fixtureWidgetA({})
      const state = fixtureAppState({
        entities: {
          apps: fixtureAppAInColl(),
          projects: fixtureProjectAInColl(),
          widgets: {
            [widgetA.id]: widgetA
          },
          widgetTypes: fixtureWidgetTypeAInColl(),
          workflows: fixtureWorkflowAInColl()
        },
        ui: {
          menuBar: true,
          projectSwitcher: fixtureProjectSwitcher(),
          shelf: fixtureShelf()
        }
      })
      const { ...persistentWidgetA } = widgetA;
      const persistentState: PersistentAppState = {
        entities: {
          apps: fixtureAppBInColl(),
          projects: fixtureProjectBInColl(),
          sharedDataKeys: {},
          widgets: {
            [persistentWidgetA.id]: persistentWidgetA
          },
          workflows: fixtureWorkflowBInColl()
        },
        ui: {
          appConfig: fixtureAppConfig({ mainHotkey: 'Accelerator' }),
          apps: fixtureApps({ appIds: ['APP1', 'APP2'] }),
          menuBar: false,
          topBar: true,
          editTogglePos: EditTogglePos.TabBarRight,
          projectSwitcher: fixtureProjectSwitcher({ currentProjectId: 'B1', projectIds: ['B1', 'B2'] }),
          shelf: fixtureShelf({ widgetList: [{ id: 'A1', widgetId: 'A1' }] })
        }
      }
      const expectState: AppState = {
        entities: {
          ...state.entities,
          ...persistentState.entities,
          widgets: {
            [persistentWidgetA.id]: {
              ...persistentWidgetA,
            }
          }
        },
        ui: {
          ...state.ui,
          ...persistentState.ui
        }
      }

      const gotState = mergeAppStateWithPersistentAppState(state, persistentState);

      expect(gotState).toEqual(expectState);
    })
  })

  describe('leavesOutStoredData', () => {
    const stored = () => createPersistentAppState(fixtureAppState({ entities: { widgets: fixtureWidgetAInColl({ id: 'W1' }) } }));

    it('is false for sound data, also with fields this version does not know', () => {
      const state = stored();

      expect(leavesOutStoredData(state)).toBe(false);
      expect(leavesOutStoredData({ ...state, ui: { ...state.ui, unknownField: 1 } } as PersistentAppState)).toBe(false);
    })

    it('is true when a field of a wrong kind or a widget without an id or a type would be left out', () => {
      const state = stored();
      const { entities, ui } = state;

      expect(leavesOutStoredData({ ...state, entities: { ...entities, workflows: [] } } as unknown as PersistentAppState)).toBe(true);
      expect(leavesOutStoredData({ ...state, ui: { ...ui, shelf: { ...ui.shelf, widgetList: {} } } } as unknown as PersistentAppState)).toBe(true);
      expect(leavesOutStoredData({ ...state, entities: { ...entities, widgets: { W1: { id: 'W1' } } } } as unknown as PersistentAppState)).toBe(true);
    })
  })

  describe('isPersistentAppState', () => {
    it('should return true for a well-formed persistent state', () => {
      expect(isPersistentAppState(createPersistentAppState(fixtureAppState({})))).toBe(true);
    })

    it('should return false when entities or ui is missing', () => {
      expect(isPersistentAppState({ ui: {} } as unknown as PersistentAppState)).toBe(false);
      expect(isPersistentAppState({ entities: {} } as unknown as PersistentAppState)).toBe(false);
    })

    it('should return false when a top-level key is not a plain object', () => {
      expect(isPersistentAppState({ entities: [], ui: {} } as unknown as PersistentAppState)).toBe(false);
      expect(isPersistentAppState({ entities: {}, ui: null } as unknown as PersistentAppState)).toBe(false);
    })
  })
})
