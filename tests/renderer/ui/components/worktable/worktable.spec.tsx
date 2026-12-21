/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {AppState} from '@/base/state/app';
import {WidgetLayoutProps} from '@/ui/components/worktable/widgetLayout';
import {createWorktableComponent} from '@/ui/components/worktable/worktable';
import {createWorktableViewModelHook} from '@/ui/components/worktable/worktableViewModel';
import {createAppStateHook} from '@/ui/hooks/appState';
import {render, screen, waitFor} from '@testing-library/react';
import {fixtureAppConfig} from '@tests/base/fixtures/appConfig';
import {fixtureWorkflowA, fixtureWorkflowB, fixtureWorkflowC} from '@tests/base/fixtures/workflow';
import {fixtureAppState} from '@tests/base/state/fixtures/appState';
import {fixtureProjectAInColl} from '@tests/base/state/fixtures/entitiesState';
import {fixtureMemSaver} from '@tests/base/state/fixtures/memSaver';
import {fixtureProjectSwitcher} from '@tests/base/state/fixtures/projectSwitcher';
import {fixtureAppStore} from '@tests/data/fixtures/appStore';

const strWidgetLayout = 'WidgetLayout';
const projectId = 'PROJECT-ID';
const strIsVisible = 'IS-VISIBLE'

const WidgetLayout = (props: WidgetLayoutProps) =>
  <div>{strWidgetLayout} {props.projectId} {props.workflowId} {props.isVisible && strIsVisible}</div>;

async function setup(
  appState: AppState,
  getImageDataUrlUseCase: (path: string) => Promise<string | null> = jest.fn(async () => null)
) {
  const [appStore, appStoreForUi] = await fixtureAppStore(appState);
  const useAppState = createAppStateHook(appStoreForUi);

  const useWorktableViewModel = createWorktableViewModelHook({useAppState, getImageDataUrlUseCase})
  const Worktable = createWorktableComponent({
    useWorktableViewModel,
    WidgetLayout
  })
  const comp = render(
    <Worktable/>
  );

  return {
    comp,
    appStore,
  }
}

describe('<Worktable />', () => {
  it('should not display "No Workflows" text, when there are workflows active in mem saver', async () => {
    const workflowA = fixtureWorkflowA();
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId, workflowIds: [workflowA.id], currentWorkflowId: workflowA.id})
        },
        workflows: {
          [workflowA.id]: workflowA,
        }
      },
      ui: {
        editMode: false,
        memSaver: fixtureMemSaver({
          activeWorkflows: [
            {prjId: projectId, wflId: workflowA.id},
          ]
        }),
        projectSwitcher: fixtureProjectSwitcher({
          currentProjectId: projectId,
        })
      }
    }));
    expect(screen.queryByText(/The project does not have any workflows/i)).not.toBeInTheDocument();
  });

  it('should render a background layer with the configured color and opacity', async () => {
    const workflowA = fixtureWorkflowA();
    await setup(fixtureAppState({
      entities: {
        projects: {...fixtureProjectAInColl({id: projectId, workflowIds: [workflowA.id]})},
        workflows: {[workflowA.id]: workflowA}
      },
      ui: {
        editMode: false,
        memSaver: fixtureMemSaver({activeWorkflows: [{prjId: projectId, wflId: workflowA.id}]}),
        projectSwitcher: fixtureProjectSwitcher({currentProjectId: projectId}),
        appConfig: fixtureAppConfig({bgColor: 'rgb(10, 20, 30)', bgOpacity: 60})
      }
    }));
    const bg = screen.getByTestId('worktable-bg');
    expect(bg).toHaveStyle({backgroundColor: 'rgb(10, 20, 30)'});
    expect(bg).toHaveStyle({opacity: '0.6'});
  });

  it('should resolve the configured background image to a data URL and apply it with the fit mode', async () => {
    const workflowA = fixtureWorkflowA();
    const dataUrl = 'data:image/png;base64,AAAA';
    const getImageDataUrl = jest.fn(async () => dataUrl);
    await setup(fixtureAppState({
      entities: {
        projects: {...fixtureProjectAInColl({id: projectId, workflowIds: [workflowA.id]})},
        workflows: {[workflowA.id]: workflowA}
      },
      ui: {
        editMode: false,
        memSaver: fixtureMemSaver({activeWorkflows: [{prjId: projectId, wflId: workflowA.id}]}),
        projectSwitcher: fixtureProjectSwitcher({currentProjectId: projectId}),
        appConfig: fixtureAppConfig({bgImage: '/img/bg.png', bgImageMode: 'contain'})
      }
    }), getImageDataUrl);

    expect(getImageDataUrl).toHaveBeenCalledWith('/img/bg.png');
    await waitFor(() => expect(screen.getByTestId('worktable-bg')).toHaveStyle({backgroundImage: `url("${dataUrl}")`}));
    const bg = screen.getByTestId('worktable-bg');
    expect(bg).toHaveStyle({backgroundSize: 'contain'});
    expect(bg).toHaveStyle({backgroundRepeat: 'no-repeat'});
  });

  it('should not render a background layer when no custom background is configured', async () => {
    const workflowA = fixtureWorkflowA();
    await setup(fixtureAppState({
      entities: {
        projects: {...fixtureProjectAInColl({id: projectId, workflowIds: [workflowA.id]})},
        workflows: {[workflowA.id]: workflowA}
      },
      ui: {
        editMode: false,
        memSaver: fixtureMemSaver({activeWorkflows: [{prjId: projectId, wflId: workflowA.id}]}),
        projectSwitcher: fixtureProjectSwitcher({currentProjectId: projectId}),
        appConfig: fixtureAppConfig({bgColor: '', bgImage: ''})
      }
    }));
    expect(screen.queryByTestId('worktable-bg')).not.toBeInTheDocument();
  });

  it('should display "No Workflows" text, when there are no workflows active in mem saver', async () => {
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId, workflowIds: []})
        }
      },
      ui: {
        editMode: false,
        memSaver: fixtureMemSaver({
          activeWorkflows: []
        }),
        projectSwitcher: fixtureProjectSwitcher({
          currentProjectId: projectId,
        })
      },
    }));
    expect(screen.getByText(/The project does not have any workflows/i)).toBeInTheDocument();
    expect(screen.queryByText(/button in the Workflow Bar/i)).not.toBeInTheDocument();
  });

  it('should display "No Workflows" text over the kept-alive workflows of another project, when the current project has none', async () => {
    const workflowA = fixtureWorkflowA();
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId, workflowIds: [], currentWorkflowId: ''})
        },
        workflows: {[workflowA.id]: workflowA}
      },
      ui: {
        editMode: false,
        memSaver: fixtureMemSaver({activeWorkflows: [{prjId: 'OTHER-PROJECT', wflId: workflowA.id}]}),
        projectSwitcher: fixtureProjectSwitcher({currentProjectId: projectId})
      },
    }));
    expect(screen.getByText(/The project does not have any workflows/i)).toBeInTheDocument();
    expect(screen.getByText(`${strWidgetLayout} OTHER-PROJECT ${workflowA.id}`, {exact: false})).toBeInTheDocument();
  });

  it('should replace "No Workflows" with "Click button" text, when edit mode is on', async () => {
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId, workflowIds: []})
        }
      },
      ui: {
        editMode: true,
        projectSwitcher: fixtureProjectSwitcher({
          currentProjectId: projectId,
        })
      },
    }));
    expect(screen.queryByText(/The project does not have any workflows/i)).not.toBeInTheDocument();
    expect(screen.getByText(/button in the Workflow Bar/i)).toBeInTheDocument();
  });

  it('should display 0 WidgetLayout components, when there are no workflows active in mem saver', async () => {
    const workflowA = fixtureWorkflowA();
    const workflowB = fixtureWorkflowB();
    const workflowC = fixtureWorkflowC();
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId, workflowIds: [workflowA.id, workflowB.id]})
        },
        workflows: {
          [workflowA.id]: workflowA,
          [workflowB.id]: workflowB,
          [workflowC.id]: workflowC,
        }
      },
      ui: {
        memSaver: fixtureMemSaver({
          activeWorkflows: []
        }),
        projectSwitcher: fixtureProjectSwitcher({
          currentProjectId: projectId,
        })
      }
    }));
    expect(screen.queryAllByText(strWidgetLayout, {exact: false}).length).toBe(0);
  });

  it('should display 2 WidgetLayout components, when there are 2 workflows active in mem saver', async () => {
    const workflowA = fixtureWorkflowA();
    const workflowB = fixtureWorkflowB();
    const workflowC = fixtureWorkflowC();
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({id: projectId, workflowIds: [workflowA.id, workflowB.id, workflowC.id]})
        },
        workflows: {
          [workflowA.id]: workflowA,
          [workflowB.id]: workflowB,
          [workflowC.id]: workflowC,
        }
      },
      ui: {
        memSaver: fixtureMemSaver({
          activeWorkflows: [
            {prjId: projectId, wflId: workflowA.id},
            {prjId: projectId, wflId: workflowB.id}
          ]
        }),
        projectSwitcher: fixtureProjectSwitcher({
          currentProjectId: projectId,
        })
      }
    }));
    expect(screen.queryAllByText(strWidgetLayout, {exact: false}).length).toBe(2);
  });

  it('should set isVisible prop for a WidgetLayout of a current workflow', async () => {
    const workflowA = fixtureWorkflowA();
    const workflowB = fixtureWorkflowB();
    await setup(fixtureAppState({
      entities: {
        projects: {
          ...fixtureProjectAInColl({
            id: projectId,
            workflowIds: [workflowA.id, workflowB.id],
            currentWorkflowId: workflowB.id
          })
        },
        workflows: {
          [workflowA.id]: workflowA,
          [workflowB.id]: workflowB
        }
      },
      ui: {
        memSaver: fixtureMemSaver({
          activeWorkflows: [
            {prjId: projectId, wflId: workflowA.id},
            {prjId: projectId, wflId: workflowB.id}
          ]
        }),
        projectSwitcher: fixtureProjectSwitcher({
          currentProjectId: projectId,
        })
      }
    }));

    const layoutEls = screen.queryAllByText(strWidgetLayout, {exact: false});
    expect(layoutEls[0]).not.toHaveTextContent(strIsVisible);
    expect(layoutEls[1]).toHaveTextContent(strIsVisible);
  });
});
