/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSaveChangesInProjectManagerUseCase } from '@/application/useCases/projectManager/saveChangesInProjectManager';
import { createOpenProjectManagerUseCase } from '@/application/useCases/projectManager/openProjectManager';
import { modalScreensStateActions } from '@/base/state/actions';
import { AppState } from '@/base/state/app';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectManager } from '@tests/base/state/fixtures/projectManager';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { fixtureProjectA, fixtureProjectB, fixtureProjectC, fixtureProjectD, fixtureProjectSettingsA } from '@tests/base/fixtures/project';
import { fixtureProjectAInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureProjectSwitcher } from '@tests/base/state/fixtures/projectSwitcher';
import { fixtureWorkflowA, fixtureWorkflowB, fixtureWorkflowC, fixtureWorkflowSettingsA, fixtureWorkflowSettingsB } from '@tests/base/fixtures/workflow';
import { fixtureModalScreens, fixtureModalScreensData } from '@tests/base/state/fixtures/modalScreens';
import { createCloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { Workflow } from '@/base/workflow';
import { Project } from '@/base/project';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { IdGenerator } from '@/application/interfaces/idGenerator';
import { createCloneWidgetSubCase, WidgetCloneError } from '@/application/useCases/widget/subs/cloneWidget';
import { createCloneWidgetLayoutItemSubCase } from '@/application/useCases/workflow/subs/cloneWidgetLayoutItem';
import { fixtureWidgetA, fixtureWidgetB, fixtureWidgetC } from '@tests/base/fixtures/widget';
import { Widget } from '@/base/widget';
import { fixtureWidgetLayoutItemA, fixtureWidgetLayoutItemB, fixtureWidgetLayoutItemC } from '@tests/base/fixtures/widgetLayout';
import { WidgetLayoutItem } from '@/base/widgetLayout';
import { createCreateWorkflowSubCase } from '@/application/useCases/workflow/subs/createWorkflow';
import { createDeactivateWorkflowUseCase } from '@/application/useCases/memSaver/deactivateWorkflow';

const newItemId = 'NEW-ITEM-ID';

async function setup(initState: AppState) {
  const [appStore] = await fixtureAppStore(initState);
  let i = 1;
  const workflowIdGeneratorMock: jest.MockedFn<IdGenerator> = jest.fn().mockImplementation(() => newItemId + (i++))
  const widgetIdGeneratorMock: jest.MockedFn<IdGenerator> = jest.fn().mockImplementation(() => newItemId + (i++))
  const widgetLayoutItemIdGeneratorMock: jest.MockedFn<IdGenerator> = jest.fn().mockImplementation(() => newItemId + (i++))
  const clearedWidgetIds: string[] = [];
  const widgetDataStorageManager = {
    copyObjectData: jest.fn().mockResolvedValue(true),
    getObject: jest.fn(async (id: string) => ({ clear: async () => { clearedWidgetIds.push(id); } }) as DataStorageRenderer)
  };
  const onCopyError = jest.fn();
  const cloneWidgetSubCase = createCloneWidgetSubCase({
    idGenerator: widgetIdGeneratorMock,
    widgetDataStorageManager,
    onCopyError
  })
  const cloneWidgetLayoutItemSubCase = createCloneWidgetLayoutItemSubCase({
    cloneWidgetSubCase,
    idGenerator: widgetLayoutItemIdGeneratorMock
  })
  const cloneWorkflowSubCase = createCloneWorkflowSubCase({
    cloneWidgetLayoutItemSubCase,
    idGenerator: workflowIdGeneratorMock,
    widgetDataStorageManager
  });
  const createWorkflowSubCase = createCreateWorkflowSubCase({
    idGenerator: workflowIdGeneratorMock
  });
  const deactivateWorkflowUseCase = createDeactivateWorkflowUseCase({ appStore });
  const saveChangesInProjectManagerUseCase = createSaveChangesInProjectManagerUseCase({
    appStore,
    cloneWorkflowSubCase,
    createWorkflowSubCase,
    deactivateWorkflowUseCase,
    widgetDataStorageManager,
  });

  return {
    appStore,
    clearedWidgetIds,
    onCopyError,
    widgetDataStorageManager,
    saveChangesInProjectManagerUseCase,
    workflowIdGeneratorMock,
    widgetLayoutItemIdGeneratorMock,
    widgetIdGeneratorMock
  }
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('saveChangesInProjectManagerUseCase()', () => {
  it('keeps a workflow switch made while the window was open (e.g. Ctrl+Tab), and saves the drafted settings', async () => {
    const workflowA = fixtureWorkflowA();
    const workflowB = fixtureWorkflowB();
    const liveProject = fixtureProjectA({ workflowIds: [workflowA.id, workflowB.id], currentWorkflowId: workflowB.id });
    const draft = fixtureProjectA({
      workflowIds: [workflowA.id, workflowB.id],
      currentWorkflowId: workflowA.id,
      settings: fixtureProjectSettingsA({ name: 'Renamed' })
    });
    const { appStore, saveChangesInProjectManagerUseCase } = await setup(fixtureAppState({
      entities: { workflows: { [workflowA.id]: workflowA, [workflowB.id]: workflowB }, projects: { [liveProject.id]: liveProject } },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({ projectIds: [liveProject.id], currentProjectId: liveProject.id }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: { [draft.id]: draft },
              currentId: draft.id,
              ids: [draft.id],
              deleteIds: {},
              duplicateIds: {}
            })
          }),
          order: ['projectManager']
        })
      }
    }));

    await saveChangesInProjectManagerUseCase();

    const saved = appStore.get().entities.projects[liveProject.id];
    expect(saved?.currentWorkflowId).toBe(workflowB.id);
    expect(saved?.settings.name).toBe('Renamed');
  });

  it('runs once when OK is pressed again while a save is still copying widgets', async () => {
    const widget = fixtureWidgetA();
    const workflow = fixtureWorkflowA({ layout: [fixtureWidgetLayoutItemA({ widgetId: widget.id })] });
    const source = fixtureProjectA({ workflowIds: [workflow.id], currentWorkflowId: workflow.id });
    const copy = fixtureProjectB({ workflowIds: [], currentWorkflowId: '' });
    const { appStore, saveChangesInProjectManagerUseCase, widgetIdGeneratorMock, clearedWidgetIds } = await setup(fixtureAppState({
      entities: { widgets: { [widget.id]: widget }, workflows: { [workflow.id]: workflow }, projects: { [source.id]: source } },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({ projectIds: [source.id], currentProjectId: source.id }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: { [source.id]: source, [copy.id]: copy },
              currentId: copy.id,
              ids: [source.id, copy.id],
              deleteIds: {},
              duplicateIds: { [copy.id]: source.id }
            })
          }),
          order: ['projectManager']
        })
      }
    }));

    await Promise.all([saveChangesInProjectManagerUseCase(), saveChangesInProjectManagerUseCase()]);

    expect(widgetIdGeneratorMock).toHaveBeenCalledTimes(1);
    expect(appStore.get().entities.projects[copy.id]?.workflowIds).toHaveLength(1);
    expect(clearedWidgetIds).toEqual([]);
  });

  it('saves nothing when the window was closed while a save was still copying widgets, and a save after opening it again works', async () => {
    const widget = fixtureWidgetA();
    const workflow = fixtureWorkflowA({ layout: [fixtureWidgetLayoutItemA({ widgetId: widget.id })] });
    const source = fixtureProjectA({ workflowIds: [workflow.id], currentWorkflowId: workflow.id });
    const doomed = fixtureProjectC({ workflowIds: [], currentWorkflowId: '' });
    const copy = fixtureProjectB({ workflowIds: [], currentWorkflowId: '' });
    const { appStore, saveChangesInProjectManagerUseCase, clearedWidgetIds, widgetDataStorageManager } = await setup(fixtureAppState({
      entities: { widgets: { [widget.id]: widget }, workflows: { [workflow.id]: workflow }, projects: { [source.id]: source, [doomed.id]: doomed } },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({ projectIds: [source.id, doomed.id], currentProjectId: source.id }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: { [source.id]: source, [doomed.id]: doomed, [copy.id]: copy },
              currentId: copy.id,
              ids: [source.id, doomed.id, copy.id],
              deleteIds: { [doomed.id]: true },
              duplicateIds: { [copy.id]: source.id }
            })
          }),
          order: ['projectManager']
        })
      }
    }));
    const cancelledSave = saveChangesInProjectManagerUseCase();
    appStore.set(modalScreensStateActions.closeModalScreen(appStore.get(), 'projectManager'));
    const cancelled = appStore.get();
    createOpenProjectManagerUseCase({ appStore })();
    const reopened = appStore.get();
    appStore.set(modalScreensStateActions.updateModalScreen(reopened, 'projectManager', { ids: [doomed.id, source.id] }));
    const secondSave = saveChangesInProjectManagerUseCase();
    await Promise.all([cancelledSave, secondSave]);

    const { entities, ui } = appStore.get();
    expect(Object.keys(entities.projects)).toEqual(Object.keys(cancelled.entities.projects));
    expect(entities.workflows).toEqual(cancelled.entities.workflows);
    expect(entities.widgets).toEqual(cancelled.entities.widgets);
    expect(ui.projectSwitcher.projectIds).toEqual([doomed.id, source.id]);
    expect(ui.modalScreens.order).toEqual([]);
    const copiedWidgetIds = widgetDataStorageManager.copyObjectData.mock.calls.map(([, toId]) => toId);
    expect(copiedWidgetIds).toHaveLength(1);
    expect(clearedWidgetIds).toEqual(copiedWidgetIds);
  });

  describe('when a duplicate project with two workflows of two widgets each is not saved', () => {
    async function setupDuplicate() {
      const widgets = [fixtureWidgetA(), fixtureWidgetB()];
      const layout = [fixtureWidgetLayoutItemA({ widgetId: widgets[0].id }), fixtureWidgetLayoutItemB({ widgetId: widgets[1].id })];
      const workflows = [fixtureWorkflowA({ layout }), fixtureWorkflowB({ layout })];
      const source = fixtureProjectA({ workflowIds: workflows.map(({ id }) => id), currentWorkflowId: workflows[0].id });
      const copy = fixtureProjectB({ workflowIds: [], currentWorkflowId: '' });
      const sut = await setup(fixtureAppState({
        entities: {
          widgets: Object.fromEntries(widgets.map(widget => [widget.id, widget])),
          workflows: Object.fromEntries(workflows.map(workflow => [workflow.id, workflow])),
          projects: { [source.id]: source }
        },
        ui: {
          projectSwitcher: fixtureProjectSwitcher({ projectIds: [source.id], currentProjectId: source.id }),
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                items: { [source.id]: source, [copy.id]: copy },
                currentId: copy.id,
                ids: [source.id, copy.id],
                deleteIds: {},
                duplicateIds: { [copy.id]: source.id }
              })
            }),
            order: ['projectManager']
          })
        }
      }));
      const { copyObjectData } = sut.widgetDataStorageManager;
      return { ...sut, copyObjectData, copiedWidgetIds: () => copyObjectData.mock.calls.map(([, toId]) => toId as string) };
    }

    it.each([1, 2, 3, 4])('clears every copy when the copy of widget %d fails', async failing => {
      const { appStore, saveChangesInProjectManagerUseCase, copyObjectData, copiedWidgetIds, clearedWidgetIds, onCopyError } = await setupDuplicate();
      const before = appStore.get();
      let n = 0;
      copyObjectData.mockImplementation(async () => ++n !== failing);

      await saveChangesInProjectManagerUseCase();

      expect(appStore.get()).toBe(before);
      expect(copiedWidgetIds()).toHaveLength(failing);
      expect([...new Set(clearedWidgetIds)].sort()).toEqual(copiedWidgetIds().sort());
      expect(onCopyError).toHaveBeenCalledTimes(1);
    });

    it.each([1, 2, 3, 4])('stops copying and clears every copy, without an error, when the window is closed during the copy of widget %d', async last => {
      const { appStore, saveChangesInProjectManagerUseCase, copyObjectData, copiedWidgetIds, clearedWidgetIds, onCopyError } = await setupDuplicate();
      let n = 0;
      copyObjectData.mockImplementation(async () => {
        if (++n === last) {
          appStore.set(modalScreensStateActions.closeModalScreen(appStore.get(), 'projectManager'));
        }
        return n <= last;
      });

      await saveChangesInProjectManagerUseCase();

      expect(Object.keys(appStore.get().entities.projects)).toHaveLength(1);
      expect(copiedWidgetIds()).toHaveLength(last);
      expect([...new Set(clearedWidgetIds)].sort()).toEqual(copiedWidgetIds().sort());
      expect(onCopyError).not.toHaveBeenCalled();
    });
  });

  it('keeps changes made while a duplicate project is being copied', async () => {
    const widget = fixtureWidgetA();
    const workflow = fixtureWorkflowA({ layout: [fixtureWidgetLayoutItemA({ widgetId: widget.id })] });
    const source = fixtureProjectA({ workflowIds: [workflow.id], currentWorkflowId: workflow.id });
    const copy = fixtureProjectB({ workflowIds: [], currentWorkflowId: '' });
    const { appStore, saveChangesInProjectManagerUseCase } = await setup(fixtureAppState({
      entities: { widgets: { [widget.id]: widget }, workflows: { [workflow.id]: workflow }, projects: { [source.id]: source } },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({ projectIds: [source.id], currentProjectId: source.id }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: { [source.id]: source, [copy.id]: copy },
              currentId: copy.id,
              ids: [source.id, copy.id],
              deleteIds: {},
              duplicateIds: { [copy.id]: source.id }
            })
          }),
          order: ['projectManager']
        })
      }
    }));
    const addedWorkflow = fixtureWorkflowB();
    const addedWidget = fixtureWidgetB();

    const saving = saveChangesInProjectManagerUseCase();
    const state = appStore.get();
    appStore.set({
      ...state,
      entities: {
        ...state.entities,
        widgets: { ...state.entities.widgets, [addedWidget.id]: addedWidget },
        workflows: { ...state.entities.workflows, [addedWorkflow.id]: addedWorkflow },
        projects: { [source.id]: { ...source, workflowIds: [workflow.id, addedWorkflow.id], currentWorkflowId: addedWorkflow.id } }
      }
    });
    await saving;

    const { entities, ui } = appStore.get();
    expect(entities.widgets[addedWidget.id]).toBe(addedWidget);
    expect(entities.workflows[addedWorkflow.id]).toBe(addedWorkflow);
    expect(entities.projects[source.id]).toMatchObject({ workflowIds: [workflow.id, addedWorkflow.id], currentWorkflowId: addedWorkflow.id });
    expect(entities.projects[copy.id]?.workflowIds).toHaveLength(1);
    expect(Object.keys(entities.widgets)).toHaveLength(3);
    expect(ui.projectSwitcher.projectIds).toEqual([source.id, copy.id]);
    expect(ui.modalScreens.order).toEqual([]);
  });

  it('should do nothing, if projects is null', async () => {
    const initState = fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: null,
              ids: ['SOME-ID'],
              deleteIds: {},
              duplicateIds: {}
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    const expectState = appStore.get();
    await saveChangesInProjectManagerUseCase();

    expect(appStore.get()).toBe(expectState);
  })

  it('should do nothing, if projectIds is null', async () => {
    const initState = fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: fixtureProjectAInColl(),
              ids: null,
              deleteIds: { 'SOME-ID': true },
              duplicateIds: {}
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    const expectState = appStore.get();
    await saveChangesInProjectManagerUseCase();

    expect(appStore.get()).toBe(expectState);
  })

  it('should do nothing, if deleteProjectIds is null', async () => {
    const initState = fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: fixtureProjectAInColl(),
              ids: [],
              deleteIds: null,
              duplicateIds: {}
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    const expectState = appStore.get();
    await saveChangesInProjectManagerUseCase();

    expect(appStore.get()).toBe(expectState);
  })

  it('should do nothing, if duplicateProjectIds is null', async () => {
    const initState = fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: fixtureProjectAInColl(),
              ids: [],
              deleteIds: {},
              duplicateIds: null
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    const expectState = appStore.get();
    await saveChangesInProjectManagerUseCase();

    expect(appStore.get()).toBe(expectState);
  })

  it('should update the projects entities and the projects order in the project switcher, add a new workflow entity to every new non-duplicate project as a current workflow, and reset the project manager data', async () => {
    const workflowA = fixtureWorkflowA();
    const workflowB = fixtureWorkflowB({ id: newItemId + '1', settings: fixtureWorkflowSettingsA({ name: 'Workflow 1' }) });
    const workflowC = fixtureWorkflowC({ id: newItemId + '2', settings: fixtureWorkflowSettingsB({ name: 'Workflow 1' }) });
    const projectA = fixtureProjectA({ currentWorkflowId: '', workflowIds: [] });
    const projectB = fixtureProjectB({ currentWorkflowId: '', workflowIds: [] });
    const projectC = fixtureProjectC({ currentWorkflowId: '', workflowIds: [] });
    const projectD = fixtureProjectD({ currentWorkflowId: '', workflowIds: [] });

    const updProjectA = fixtureProjectA({
      currentWorkflowId: '',
      workflowIds: [],
      settings: fixtureProjectSettingsA({ name: 'New Name' })
    })
    const initState = fixtureAppState({
      entities: {
        workflows: {
          [workflowA.id]: workflowA
        },
        projects: {
          [projectA.id]: projectA,
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectA.id],
          currentProjectId: projectA.id
        }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: {
                [projectA.id]: updProjectA,
                [projectB.id]: projectB,
                [projectC.id]: projectC,
                [projectD.id]: projectD
              },
              currentId: projectA.id,
              ids: [projectB.id, projectA.id, projectC.id, projectD.id],
              deleteIds: {},
              duplicateIds: { [projectD.id]: projectA.id }
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const expectState: AppState = {
      ...initState,
      entities: {
        ...initState.entities,
        workflows: {
          [workflowA.id]: workflowA,
          [workflowB.id]: workflowB,
          [workflowC.id]: workflowC,
        },
        projects: {
          [projectA.id]: updProjectA,
          [projectB.id]: {
            ...projectB,
            workflowIds: [workflowB.id],
            currentWorkflowId: workflowB.id
          },
          [projectC.id]: {
            ...projectC,
            workflowIds: [workflowC.id],
            currentWorkflowId: workflowC.id
          },
          [projectD.id]: projectD
        },
      },
      ui: {
        ...initState.ui,
        projectSwitcher: {
          ...initState.ui.projectSwitcher,
          projectIds: [projectB.id, projectA.id, projectC.id, projectD.id],
          currentProjectId: projectA.id
        },
        modalScreens: {
          ...initState.ui.modalScreens,
          data: {
            ...initState.ui.modalScreens.data,
            projectManager: {
              currentId: '',
              deleteIds: null,
              duplicateIds: null,
              ids: null,
              items: null
            }
          },
          order: ['about']
        }
      }
    }

    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    await saveChangesInProjectManagerUseCase();

    const newState = appStore.get();
    expect(newState).toEqual(expectState);
  });

  it('should delete projects from the state after applying project and project order changes and resetting the project manager state, when there are marked projects', async () => {
    const workflowB = fixtureWorkflowB({ id: newItemId + '2', settings: fixtureWorkflowSettingsB({ name: 'Workflow 1' }) });
    const projectA = fixtureProjectA({ currentWorkflowId: '', workflowIds: [] });
    const projectB = fixtureProjectB({ currentWorkflowId: '', workflowIds: [] });
    const projectC = fixtureProjectC({ currentWorkflowId: '', workflowIds: [] });
    const projectD = fixtureProjectD({ currentWorkflowId: '', workflowIds: [] });
    const updProjectA = fixtureProjectA({
      currentWorkflowId: '',
      workflowIds: [],
      settings: fixtureProjectSettingsA({ name: 'New Name' })
    })
    const initState = fixtureAppState({
      entities: {
        projects: {
          [projectA.id]: projectA,
          [projectB.id]: projectB,
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectA.id, projectB.id],
          currentProjectId: projectA.id
        }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: {
                [projectA.id]: updProjectA,
                [projectB.id]: projectB,
                [projectC.id]: projectC,
                [projectD.id]: projectD,
              },
              currentId: projectA.id,
              ids: [projectB.id, projectC.id, projectA.id, projectD.id],
              deleteIds: {
                [projectB.id]: true,
                [projectC.id]: true,
                [projectD.id]: false,
              },
              duplicateIds: {}
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const expectState: AppState = {
      ...initState,
      entities: {
        ...initState.entities,
        projects: {
          [projectA.id]: {
            ...initState.ui.modalScreens.data.projectManager.items![projectA.id]!,
          },
          [projectD.id]: {
            ...initState.ui.modalScreens.data.projectManager.items![projectD.id]!,
            currentWorkflowId: workflowB.id,
            workflowIds: [workflowB.id]
          }
        },
        workflows: {
          [workflowB.id]: workflowB,
        }
      },
      ui: {
        ...initState.ui,
        projectSwitcher: {
          ...initState.ui.projectSwitcher,
          projectIds: [projectA.id, projectD.id],
        },
        modalScreens: {
          ...initState.ui.modalScreens,
          data: {
            ...initState.ui.modalScreens.data,
            projectManager: {
              currentId: '',
              deleteIds: null,
              duplicateIds: null,
              ids: null,
              items: null
            }
          },
          order: ['about']
        }
      }
    }

    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    await saveChangesInProjectManagerUseCase();

    expect(appStore.get()).toEqual(expectState);
  });

  it('should correctly clone workflows for duplicate projects ids, when there are duplicate projects', async () => {
    const widgetA = fixtureWidgetA();
    const widgetAClone: Widget = { ...widgetA, id: widgetA.id + 'CLONE' };
    const widgetB = fixtureWidgetB();
    const widgetBClone: Widget = { ...widgetB, id: widgetB.id + 'CLONE' };
    const widgetC = fixtureWidgetC();
    const widgetCClone: Widget = { ...widgetC, id: widgetC.id + 'CLONE' };
    const widgetLayoutItemA = fixtureWidgetLayoutItemA({ widgetId: widgetA.id });
    const widgetLayoutItemAClone: WidgetLayoutItem = { ...widgetLayoutItemA, id: widgetLayoutItemA.id + 'CLONE', widgetId: widgetAClone.id };
    const widgetLayoutItemB = fixtureWidgetLayoutItemB({ widgetId: widgetB.id });
    const widgetLayoutItemBClone: WidgetLayoutItem = { ...widgetLayoutItemB, id: widgetLayoutItemB.id + 'CLONE', widgetId: widgetBClone.id };
    const widgetLayoutItemC = fixtureWidgetLayoutItemC({ widgetId: widgetC.id });
    const widgetLayoutItemCClone: WidgetLayoutItem = { ...widgetLayoutItemC, id: widgetLayoutItemC.id + 'CLONE', widgetId: widgetCClone.id };
    const workflowA = fixtureWorkflowA({ layout: [widgetLayoutItemA, widgetLayoutItemB] });
    const workflowAClone: Workflow = { ...workflowA, id: workflowA.id + 'CLONE', layout: [widgetLayoutItemAClone, widgetLayoutItemBClone] };
    const workflowB = fixtureWorkflowB({ layout: [widgetLayoutItemC] });
    const workflowBClone: Workflow = { ...workflowB, id: workflowB.id + 'CLONE', layout: [widgetLayoutItemCClone] };
    const workflowC = fixtureWorkflowC();
    const workflowCClone: Workflow = { ...workflowC, id: workflowC.id + 'CLONE' };
    const projectA = fixtureProjectA({ currentWorkflowId: workflowA.id, workflowIds: [workflowA.id] });
    const projectAClone: Project = { ...projectA, id: projectA.id + 'CLONE', currentWorkflowId: workflowAClone.id, workflowIds: [workflowAClone.id] };
    const projectB = fixtureProjectB({ currentWorkflowId: workflowB.id, workflowIds: [workflowB.id, workflowC.id] });
    const projectBClone: Project = { ...projectB, id: projectB.id + 'CLONE', currentWorkflowId: workflowBClone.id, workflowIds: [workflowBClone.id, workflowCClone.id] };
    const projectC = fixtureProjectC({ currentWorkflowId: 'NO-SUCH-ID', workflowIds: ['NO-SUCH-ID'] });
    const projectCClone: Project = { ...projectC, id: projectC.id + 'CLONE', currentWorkflowId: '', workflowIds: [] };
    const initState = fixtureAppState({
      entities: {
        workflows: {
          [workflowA.id]: workflowA,
          [workflowB.id]: workflowB,
          [workflowC.id]: workflowC,
        },
        projects: {
          [projectA.id]: projectA,
          [projectB.id]: projectB,
          [projectC.id]: projectC,
        },
        widgets: {
          [widgetA.id]: widgetA,
          [widgetB.id]: widgetB,
          [widgetC.id]: widgetC
        },
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectA.id],
          currentProjectId: projectA.id
        }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: {
                [projectA.id]: projectA,
                [projectAClone.id]: {
                  ...projectA,
                  id: projectAClone.id,
                  currentWorkflowId: '',
                  workflowIds: []
                },
                [projectB.id]: projectB,
                [projectBClone.id]: {
                  ...projectB,
                  id: projectBClone.id,
                  currentWorkflowId: '',
                  workflowIds: []
                },
                [projectC.id]: projectC,
                [projectCClone.id]: {
                  ...projectC,
                  id: projectCClone.id,
                  currentWorkflowId: '',
                  workflowIds: []
                },
              },
              currentId: projectA.id,
              ids: [projectA.id, projectAClone.id, projectB.id, projectBClone.id, projectC.id, projectCClone.id],
              deleteIds: {},
              duplicateIds: {
                [projectAClone.id]: projectA.id,
                [projectBClone.id]: projectB.id,
                [projectCClone.id]: projectC.id,
              }
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })

    const expectState: AppState = {
      ...initState,
      entities: {
        ...initState.entities,
        projects: {
          ...initState.ui.modalScreens.data.projectManager.items!,
          [projectAClone.id]: projectAClone,
          [projectBClone.id]: projectBClone
        },
        workflows: {
          ...initState.entities.workflows,
          [workflowAClone.id]: workflowAClone,
          [workflowBClone.id]: workflowBClone,
          [workflowCClone.id]: workflowCClone
        },
        widgets: {
          ...initState.entities.widgets,
          [widgetAClone.id]: widgetAClone,
          [widgetBClone.id]: widgetBClone,
          [widgetCClone.id]: widgetCClone
        }
      },
      ui: {
        ...initState.ui,
        projectSwitcher: {
          ...initState.ui.projectSwitcher,
          projectIds: initState.ui.modalScreens.data.projectManager.ids!,
        },
        modalScreens: {
          ...initState.ui.modalScreens,
          data: {
            ...initState.ui.modalScreens.data,
            projectManager: {
              currentId: '',
              deleteIds: null,
              duplicateIds: null,
              ids: null,
              items: null
            }
          },
          order: ['about']
        }
      }
    }

    const {
      appStore,
      widgetIdGeneratorMock,
      widgetLayoutItemIdGeneratorMock,
      workflowIdGeneratorMock,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)
    workflowIdGeneratorMock.mockReturnValueOnce(workflowAClone.id);
    workflowIdGeneratorMock.mockReturnValueOnce(workflowBClone.id);
    workflowIdGeneratorMock.mockReturnValueOnce(workflowCClone.id);
    widgetLayoutItemIdGeneratorMock.mockReturnValueOnce(widgetLayoutItemAClone.id)
    widgetLayoutItemIdGeneratorMock.mockReturnValueOnce(widgetLayoutItemBClone.id)
    widgetLayoutItemIdGeneratorMock.mockReturnValueOnce(widgetLayoutItemCClone.id)
    widgetIdGeneratorMock.mockReturnValueOnce(widgetAClone.id)
    widgetIdGeneratorMock.mockReturnValueOnce(widgetBClone.id)
    widgetIdGeneratorMock.mockReturnValueOnce(widgetCClone.id)

    await saveChangesInProjectManagerUseCase();

    expect(appStore.get()).toEqual(expectState);
  });

  it('should update the current project id = first project on the list, when the id does not exist', async () => {
    const projectA = fixtureProjectA();
    const projectB = fixtureProjectB();

    const initState = fixtureAppState({
      entities: {
        projects: {
          [projectA.id]: projectA,
          [projectB.id]: projectB,
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectB.id, projectA.id],
          currentProjectId: 'NO-SUCH-ID'
        }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: {
                [projectA.id]: projectA,
                [projectB.id]: projectB,
              },
              currentId: projectA.id,
              ids: [projectB.id, projectA.id],
              deleteIds: {},
              duplicateIds: {}
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const expectState: AppState = {
      ...initState,
      entities: {
        ...initState.entities,
        projects: {
          [projectA.id]: projectA,
          [projectB.id]: projectB,
        },
      },
      ui: {
        ...initState.ui,
        projectSwitcher: {
          ...initState.ui.projectSwitcher,
          projectIds: [projectB.id, projectA.id],
          currentProjectId: projectB.id
        },
        modalScreens: {
          ...initState.ui.modalScreens,
          data: {
            ...initState.ui.modalScreens.data,
            projectManager: {
              currentId: '',
              deleteIds: null,
              duplicateIds: null,
              ids: null,
              items: null
            }
          },
          order: ['about']
        }
      }
    }

    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    await saveChangesInProjectManagerUseCase();

    const newState = appStore.get();
    expect(newState).toEqual(expectState);
  });

  it('should update the current project id = empty, when the id does not exist and there are no projects', async () => {
    const initState = fixtureAppState({
      entities: {
        projects: {
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [],
          currentProjectId: 'NO-SUCH-ID'
        }),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              items: {
              },
              currentId: '',
              ids: [],
              deleteIds: {},
              duplicateIds: {}
            })
          }),
          order: ['about', 'projectManager']
        })
      }
    })
    const expectState: AppState = {
      ...initState,
      entities: {
        ...initState.entities,
        projects: {
        },
      },
      ui: {
        ...initState.ui,
        projectSwitcher: {
          ...initState.ui.projectSwitcher,
          projectIds: [],
          currentProjectId: ''
        },
        modalScreens: {
          ...initState.ui.modalScreens,
          data: {
            ...initState.ui.modalScreens.data,
            projectManager: {
              currentId: '',
              deleteIds: null,
              duplicateIds: null,
              ids: null,
              items: null
            }
          },
          order: ['about']
        }
      }
    }

    const {
      appStore,
      saveChangesInProjectManagerUseCase
    } = await setup(initState)

    await saveChangesInProjectManagerUseCase();

    const newState = appStore.get();
    expect(newState).toEqual(expectState);
  });
})

it('does not copy a duplicate marked for deletion when saving the manager', async () => {
  const workflow = fixtureWorkflowA();
  const project = fixtureProjectA({ workflowIds: [workflow.id], currentWorkflowId: workflow.id });
  const duplicate = fixtureProjectB({ workflowIds: [] });
  const [appStore] = await fixtureAppStore(fixtureAppState({
    entities: { projects: { [project.id]: project }, workflows: { [workflow.id]: workflow } },
    ui: {
      projectSwitcher: fixtureProjectSwitcher({ projectIds: [project.id], currentProjectId: project.id }),
      modalScreens: { order: ['projectManager'], data: fixtureModalScreensData({ projectManager: {
        items: { [project.id]: project, [duplicate.id]: duplicate }, ids: [project.id, duplicate.id],
        currentId: project.id, duplicateIds: { [duplicate.id]: project.id }, deleteIds: { [duplicate.id]: true }
      } }) }
    }
  }));
  const cloneWorkflowSubCase = jest.fn().mockRejectedValue(new WidgetCloneError('Disk unavailable'));
  await createSaveChangesInProjectManagerUseCase({ appStore, cloneWorkflowSubCase,
    createWorkflowSubCase: jest.fn(), deactivateWorkflowUseCase: jest.fn(),
    widgetDataStorageManager: { getObject: jest.fn(), copyObjectData: jest.fn() } })();
  expect(cloneWorkflowSubCase).not.toHaveBeenCalled();
  expect(appStore.get().ui.modalScreens.order).not.toContain('projectManager');
});
