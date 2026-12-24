/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {AppState} from '@/base/state/app';
import {ModalScreenId} from '@/base/state/ui';
import {createAppComponent} from '@/ui/components/app/app';
import {createAppViewModelHook} from '@/ui/components/app/appViewModel';
import {createAppStateHook} from '@/ui/hooks/appState';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {fixtureAppConfig} from '@tests/base/fixtures/appConfig';
import {fixtureAppState} from '@tests/base/state/fixtures/appState';
import {fixtureProjectAInColl} from '@tests/base/state/fixtures/entitiesState';
import {fixtureModalScreens} from '@tests/base/state/fixtures/modalScreens';
import {fixtureProjectSwitcher} from '@tests/base/state/fixtures/projectSwitcher';
import {fixtureAppStore} from '@tests/data/fixtures/appStore';

const strTopBar = 'TopBar';
const strWidgetSettings = 'WidgetSettings';
const strWorkflowSettings = 'WorkflowSettings';
const strWorkflowSwitcher = 'WorkflowSwitcher';
const strProjectManager = 'ProjectManager';
const strApplicationSettings = 'ApplicationSettings';
const strAppManager = 'AppManager';
const strWorktable = 'Worktable';
const strAbout = 'About';
const mockTopBar = () => <div>{strTopBar}<button>Open About</button></div>;
const mockWidgetSettings = () => <div>{strWidgetSettings}</div>;
const mockWorkflowSettings = () => <div>{strWorkflowSettings}</div>;
const mockProjectManager = () => <div>{strProjectManager}</div>;
const mockApplicationSettings = () => <div role="dialog" tabIndex={-1} aria-label={strApplicationSettings}>{strApplicationSettings}</div>;
const mockAppManager = () => <div role="dialog" tabIndex={-1} aria-label={strAppManager}>{strAppManager}<input aria-label="App name" autoFocus/></div>;
const mockAbout = () => <div role="dialog" tabIndex={-1} aria-label={strAbout}>{strAbout}</div>;
const mockWorkflowSwitcher = () => <div>{strWorkflowSwitcher}</div>;
const mockWorktable = () => <div>{strWorktable}</div>;

async function setup(
  appState: AppState,
) {
  const [appStore, appStoreForUi] = await fixtureAppStore(appState);
  const useAppState = createAppStateHook(appStoreForUi);

  const showContextMenuUseCase = jest.fn();
  const setWorkflowBarWidthUseCase = jest.fn();

  const useAppViewModel = createAppViewModelHook({
    useAppState,
    WidgetSettings: mockWidgetSettings,
    WorkflowSettings: mockWorkflowSettings,
    ProjectManager: mockProjectManager,
    ApplicationSettings: mockApplicationSettings,
    AppManager: mockAppManager,
    About: mockAbout,
    showContextMenuUseCase,
    setWorkflowBarWidthUseCase
  });

  const App = createAppComponent({
    TitleBar: () => <div role="menubar"><button role="menuitem">File</button></div>,
    TopBar: mockTopBar,
    WorkflowSwitcher: mockWorkflowSwitcher,
    Worktable: mockWorktable,
    useAppViewModel,
  })
  const comp = render(
    <App/>
  );

  return {
    comp,
    appStore,
    showContextMenuUseCase,
    setWorkflowBarWidthUseCase
  }
}

describe('<App />', () => {
  it('keeps the focus on a field the top modal screen focused itself', async () => {
    await setup(fixtureAppState({ ui: { modalScreens: fixtureModalScreens({ order: ['appManager'] }) } }));
    expect(screen.getByLabelText('App name')).toHaveFocus();
  });

  it('moves the focus into the top modal screen when it opens and when it is raised over another', async () => {
    const { appStore } = await setup(fixtureAppState({
      ui: { modalScreens: fixtureModalScreens({ order: ['applicationSettings'] }) }
    }));
    expect(screen.getByRole('dialog', { name: strApplicationSettings })).toHaveFocus();
    const setOrder = (order: ModalScreenId[]) => act(() => {
      const state = appStore.get();
      appStore.set({ ...state, ui: { ...state.ui, modalScreens: { ...state.ui.modalScreens, order } } });
    });

    setOrder(['applicationSettings', 'about']);
    expect(screen.getByRole('dialog', { name: strAbout })).toHaveFocus();

    setOrder(['about', 'applicationSettings']);
    expect(screen.getByRole('dialog', { name: strApplicationSettings })).toHaveFocus();

    setOrder(['about']);
    expect(screen.getByRole('dialog', { name: strAbout })).toHaveFocus();
  });

  it('gives the focus back to the button that opened a modal screen when it closes', async () => {
    const { appStore } = await setup(fixtureAppState({}));
    const setOrder = (order: ModalScreenId[]) => act(() => {
      const state = appStore.get();
      appStore.set({ ...state, ui: { ...state.ui, modalScreens: { ...state.ui.modalScreens, order } } });
    });
    screen.getByRole('button', { name: 'Open About' }).focus();

    setOrder(['about']);
    expect(screen.getByRole('dialog', { name: strAbout })).toHaveFocus();
    setOrder([]);

    expect(screen.getByRole('button', { name: 'Open About' })).toHaveFocus();
  });

  it('does not give the focus back to a title bar menu name, where the next Enter would open the menu again', async () => {
    const { appStore } = await setup(fixtureAppState({}));
    const setOrder = (order: ModalScreenId[]) => act(() => {
      const state = appStore.get();
      appStore.set({ ...state, ui: { ...state.ui, modalScreens: { ...state.ui.modalScreens, order } } });
    });
    screen.getByRole('menuitem', { name: 'File' }).focus();

    setOrder(['about']);
    setOrder([]);

    expect(screen.getByRole('menuitem', { name: 'File' })).not.toHaveFocus();
  });

  it('should display TopBar', async () => {
    await setup(fixtureAppState({}));
    expect(screen.getByText(strTopBar)).toBeInTheDocument();
  });

  it('should not display TopBar, when it is merged into a top workflow bar', async () => {
    await setup(fixtureAppState({ui: {topBar: true, appConfig: fixtureAppConfig({workflowBarPos: 'top', mergeTopBar: true})}}));
    expect(screen.queryByText(strTopBar)).not.toBeInTheDocument();
  });

  it('should display TopBar with the merge setting on, when the workflow bar is not at the top', async () => {
    await setup(fixtureAppState({ui: {topBar: true, appConfig: fixtureAppConfig({workflowBarPos: 'left', mergeTopBar: true})}}));
    expect(screen.getByText(strTopBar)).toBeInTheDocument();
  });

  it('should not display "No Projects" text, when there are projects in the project switcher', async () => {
    const projectId = 'PROJECT-ID';
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId})
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectId]
        })
      }
    }));
    expect(screen.queryByText(/You don't have any projects/i)).not.toBeInTheDocument();
  });

  it('should display "No Projects" text, when there are not projects in the project switcher', async () => {
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl()
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: ['NO-SUCH-ID']
        })
      }
    }));
    expect(screen.getByText(/You don't have any projects/i)).toBeInTheDocument();
  });

  it('should display Workflow Switcher', async () => {
    await setup(fixtureAppState({}));
    expect(screen.getByText(strWorkflowSwitcher)).toBeInTheDocument();
  });

  it('should display Worktable, when there are projects', async () => {
    const projectId = 'PROJECT-ID';
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId})
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectId]
        })
      }
    }));
    expect(screen.getByText(strWorktable)).toBeInTheDocument();
  });

  it('should keep the same Worktable instance when the workflow bar position changes', async () => {
    const projectId = 'PROJECT-ID';
    const stateFor = (workflowBarPos: 'top' | 'bottom' | 'left' | 'right') => fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId})
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: [projectId]
        }),
        appConfig: fixtureAppConfig({workflowBarPos})
      }
    });
    const {appStore} = await setup(stateFor('top'));
    const worktableEl = screen.getByText(strWorktable);
    const switcherEl = screen.getByText(strWorkflowSwitcher);

    for (const pos of ['left', 'bottom', 'right', 'top'] as const) {
      act(() => appStore.set(stateFor(pos)));
      expect(screen.getByText(strWorktable)).toBe(worktableEl);
      expect(screen.getByText(strWorkflowSwitcher)).toBe(switcherEl);
    }
  });

  describe('workflow bar resizer', () => {
    const sideEditState = () => fixtureAppState({
      ui: {
        editMode: true,
        appConfig: fixtureAppConfig({workflowBarPos: 'left', workflowBarWidth: 200})
      }
    });

    it('should resize while the primary button is held', async () => {
      const {setWorkflowBarWidthUseCase} = await setup(sideEditState());
      fireEvent.mouseDown(screen.getByRole('separator'), {button: 0, clientX: 100});
      fireEvent.mouseMove(window, {buttons: 1, clientX: 150});
      expect(setWorkflowBarWidthUseCase).toHaveBeenLastCalledWith(250);
      fireEvent.mouseUp(window);
      expect(screen.queryByTestId('resize-overlay')).not.toBeInTheDocument();
    });

    it('should not start a drag on a non-primary button', async () => {
      await setup(sideEditState());
      fireEvent.mouseDown(screen.getByRole('separator'), {button: 2, clientX: 100});
      expect(screen.queryByTestId('resize-overlay')).not.toBeInTheDocument();
    });

    it('should end the drag when the button was released unseen (no button held on move)', async () => {
      const {setWorkflowBarWidthUseCase} = await setup(sideEditState());
      fireEvent.mouseDown(screen.getByRole('separator'), {button: 0, clientX: 100});
      fireEvent.mouseMove(window, {buttons: 0, clientX: 150});
      expect(setWorkflowBarWidthUseCase).not.toHaveBeenCalled();
      expect(screen.queryByTestId('resize-overlay')).not.toBeInTheDocument();
    });

    it('should end the drag when the window loses focus', async () => {
      await setup(sideEditState());
      fireEvent.mouseDown(screen.getByRole('separator'), {button: 0, clientX: 100});
      expect(screen.getByTestId('resize-overlay')).toBeInTheDocument();
      fireEvent.blur(window);
      expect(screen.queryByTestId('resize-overlay')).not.toBeInTheDocument();
    });
  });

  it('should not display Worktable, when there are no projects in the project switcher', async () => {
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl()
        }
      },
      ui: {
        projectSwitcher: fixtureProjectSwitcher({
          projectIds: ['NO-SUCH-ID']
        })
      }
    }));
    expect(screen.queryByText(strWorktable)).not.toBeInTheDocument();
  });

  describe.each<{ name: string, modalScreen: ModalScreenId | undefined, expectRendered: string }>([
    {name: 'no modal screens', modalScreen: undefined, expectRendered: ''},
    {name: 'WidgetSettings', modalScreen: 'widgetSettings', expectRendered: strWidgetSettings},
    {name: 'WorkflowSettings', modalScreen: 'workflowSettings', expectRendered: strWorkflowSettings},
    {name: 'ProjectManager', modalScreen: 'projectManager', expectRendered: strProjectManager},
    {name: 'ApplicationSettings', modalScreen: 'applicationSettings', expectRendered: strApplicationSettings},
    {name: 'AppManager', modalScreen: 'appManager', expectRendered: strAppManager},
    {name: 'About', modalScreen: 'about', expectRendered: strAbout},
  ])('When modal screens state = $name', ({modalScreen, expectRendered}) => {
    beforeEach(async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            order: modalScreen ? [modalScreen] : []
          })
        }
      }));
    })

    if (expectRendered === strWidgetSettings) {
      it('should display WidgetSettings', async () => {
        expect(screen.getByText(strWidgetSettings)).toBeInTheDocument();
      });
    } else {
      it('should not display WidgetSettings', async () => {
        expect(screen.queryByText(strWidgetSettings)).not.toBeInTheDocument();
      });
    }

    if (expectRendered === strWorkflowSettings) {
      it('should display WorkflowSettings', async () => {
        expect(screen.getByText(strWorkflowSettings)).toBeInTheDocument();
      });
    } else {
      it('should not display WorkflowSettings', async () => {
        expect(screen.queryByText(strWorkflowSettings)).not.toBeInTheDocument();
      });
    }

    if (expectRendered === strProjectManager) {
      it('should display ProjectManager', async () => {
        expect(screen.getByText(strProjectManager)).toBeInTheDocument();
      });
    } else {
      it('should not display ProjectManager', async () => {
        expect(screen.queryByText(strProjectManager)).not.toBeInTheDocument();
      });
    }

    if (expectRendered === strApplicationSettings) {
      it('should display ApplicationSettings', async () => {
        expect(screen.getByText(strApplicationSettings)).toBeInTheDocument();
      });
    } else {
      it('should not display ApplicationSettings', async () => {
        expect(screen.queryByText(strApplicationSettings)).not.toBeInTheDocument();
      });
    }

    if (expectRendered === strAppManager) {
      it('should display AppManager', async () => {
        expect(screen.getByText(strAppManager)).toBeInTheDocument();
      });
    } else {
      it('should not display AppManager', async () => {
        expect(screen.queryByText(strAppManager)).not.toBeInTheDocument();
      });
    }

    if (expectRendered === strAbout) {
      it('should display About', async () => {
        expect(screen.getByText(strAbout)).toBeInTheDocument();
      });
    } else {
      it('should not display About', async () => {
        expect(screen.queryByText(strAbout)).not.toBeInTheDocument();
      });
    }

    if (modalScreen) {
      it('should make the main screen inert, and show the modal screen area', async () => {
        expect(screen.getByTestId('main-screen')).toHaveAttribute('inert');
        expect(screen.getByTestId('modal-screen')).toBeInTheDocument();
      })
    } else {
      it('should not make the main screen inert, nor show the modal screen area', async () => {
        expect(screen.getByTestId('main-screen')).not.toHaveAttribute('inert');
        expect(screen.queryByTestId('modal-screen')).not.toBeInTheDocument();
      })
    }
  })

  describe('when modal screens state = multiple screens', () => {
    beforeEach(async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            order: ['projectManager', 'applicationSettings', 'about']
          })
        }
      }));
    })

    it('should render all the modal screen components in the right order', () => {
      const modals = screen.queryAllByTestId('modal-screen');
      expect(modals.length).toBe(3);
      expect(within(modals[0]).getByText(strProjectManager)).toBeInTheDocument()
      expect(within(modals[1]).getByText(strApplicationSettings)).toBeInTheDocument()
      expect(within(modals[2]).getByText(strAbout)).toBeInTheDocument()
    })

    it('should make all the screens inert, excepting the last one', () => {
      const modals = screen.queryAllByTestId('modal-screen');
      expect(modals[0]).toHaveAttribute('inert');
      expect(modals[1]).toHaveAttribute('inert');
      expect(modals[2]).not.toHaveAttribute('inert');
    })
  })

});
