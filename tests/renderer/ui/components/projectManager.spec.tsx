/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppState } from '@/base/state/app';
import { createProjectManagerComponent } from '@/ui/components/projectManager';
import { createAppStateHook } from '@/ui/hooks/appState';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fixtureProjectSettingsA, fixtureProjectSettingsB } from '@tests/base/fixtures/project';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectAInColl, fixtureProjectBInColl, fixtureProjectCInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureModalScreens, fixtureModalScreensData } from '@tests/base/state/fixtures/modalScreens';
import { fixtureProjectManager } from '@tests/base/state/fixtures/projectManager';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

async function setup(
  appState: AppState
) {
  const [appStore, appStoreForUi] = await fixtureAppStore(appState);
  const useAppState = createAppStateHook(appStoreForUi);

  const draft = {
    add: jest.fn(), duplicate: jest.fn(), select: jest.fn(), toggleDeletion: jest.fn(), reorder: jest.fn(), updateSettings: jest.fn(), close: jest.fn(),
  };
  const saveChanges = jest.fn();
  const ProjectManager = createProjectManagerComponent({
    useAppState,
    projectDraftUseCases: draft,
    saveChangesInProjectManagerUseCase: saveChanges,
  })
  const comp = render(
    <ProjectManager/>
  );

  return {
    comp,
    appStore,
    saveChanges,
    ...draft
  }
}

const classIsDropArea = 'is-drop-area';

describe('<ProjectManager />', () => {
  it('should not display the project manager, if the deleteProjectIds is null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              deleteIds: null,
              items: {},
              ids: []
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
  })

  it('should not display the project manager, if the projects is null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              deleteIds: {},
              items: null,
              ids: []
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
  })

  it('should not display the project manager, if the projectIds is null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              deleteIds: {},
              items: {},
              ids: null
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
  })

  it('should display the project manager, if all the required params are not null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              deleteIds: {},
              items: {},
              ids: []
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Projects')).toBeInTheDocument();
  })

  it('should call a right usecase when clicking the cancel button', async () => {
    const {close} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              deleteIds: {},
              items: {},
              ids: []
            })
          })
        })
      }
    }));

    const elButton = screen.getByRole('button', {
      name: /cancel/i
    });

    expect(close).toHaveBeenCalledTimes( 0);

    fireEvent.click(elButton);

    expect(close).toHaveBeenCalledTimes( 1);
  })

  it('should call a right usecase with right params when clicking the ok button', async () => {
    const {saveChanges} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({
              deleteIds: {},
              items: {},
              ids: []
            })
          })
        })
      }
    }));

    const elButton = screen.getByRole('button', {
      name: /ok/i
    });

    expect(saveChanges).toHaveBeenCalledTimes( 0);

    fireEvent.click(elButton);

    expect(saveChanges).toHaveBeenCalledTimes( 1);
  })

  it('should block editing, but not Cancel, while a save is running', async () => {
    const { saveChanges, close } = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({ deleteIds: {}, items: {}, ids: [] })
          })
        })
      }
    }));
    let finishSave!: () => void;
    saveChanges.mockReturnValue(new Promise<void>(resolve => { finishSave = resolve; }));
    const isBlocked = (el: HTMLElement) => el.closest('[inert]') !== null;
    const addButton = screen.getByRole('button', { name: 'Add Project' });
    const cancelButton = screen.getByRole('button', { name: 'Cancel' });
    expect(isBlocked(addButton)).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(isBlocked(addButton)).toBe(true);
    expect(isBlocked(cancelButton)).toBe(false);
    fireEvent.click(cancelButton);
    expect(close).toHaveBeenCalledTimes(1);

    await act(async () => finishSave());
    expect(isBlocked(addButton)).toBe(false);
  })

  it('should keep editing blocked when OK is clicked again while a save is running', async () => {
    const { saveChanges } = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            projectManager: fixtureProjectManager({ deleteIds: {}, items: {}, ids: [] })
          })
        })
      }
    }));
    let finishSave!: () => void;
    saveChanges.mockReturnValueOnce(new Promise<void>(resolve => { finishSave = resolve; })).mockResolvedValue(undefined);
    const okButton = screen.getByRole('button', { name: 'OK' });
    const isBlocked = () => screen.getByRole('button', { name: 'Add Project' }).closest('[inert]') !== null;

    fireEvent.click(okButton);
    await act(async () => { fireEvent.click(okButton); });
    expect(isBlocked()).toBe(true);
    expect(saveChanges).toHaveBeenCalledTimes(1);

    await act(async () => finishSave());
    expect(isBlocked()).toBe(false);
    await act(async () => { fireEvent.click(okButton); });
    expect(saveChanges).toHaveBeenCalledTimes(2);
  })

  describe('Project List', () => {
    it('should display a tablist', async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {},
                ids: []
              })
            })
          })
        }
      }));
      expect(screen.getByRole('tablist')).toBeInTheDocument();
    });

    it('should display 0 tabs, when there are 0 projects', async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {},
                ids: []
              })
            })
          })
        }
      }));
      expect(screen.queryAllByRole('tab').length).toBe(0);
    });

    it('should display 2 tabs, when there are 2 projects', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));
      expect(screen.getAllByRole('tab').length).toBe(2);
    });

    it('should display project names', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'PROJECT NAME A';
      const nameB = 'PROJECT NAME B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: nameA})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: nameB})}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));
      expect(screen.getByText(nameA)).toBeInTheDocument();
      expect(screen.getByText(nameB)).toBeInTheDocument();
    });

    it('should show an empty-state note when there are 0 projects, without a search input', async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {},
                ids: []
              })
            })
          })
        }
      }));
      expect(screen.getByText(/no projects yet/i)).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: /search projects/i })).not.toBeInTheDocument();
    });

    it('should filter the project list with the search input', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: 'Work'})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: 'Home'})}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));
      const search = screen.getByRole('textbox', { name: /search projects/i });

      fireEvent.change(search, { target: { value: 'ho' } });
      expect(screen.getAllByRole('tab').length).toBe(1);
      expect(screen.getByText('Home')).toBeInTheDocument();

      fireEvent.change(search, { target: { value: 'zzz' } });
      expect(screen.queryAllByRole('tab').length).toBe(0);
      expect(screen.getByText(/no projects found/i)).toBeInTheDocument();
    });

    it('should keep the project being edited visible under a search that does not match it (e.g. a new project)', async () => {
      const idA = 'P-A';
      const idNew = 'P-NEW';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                currentId: idNew,
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: 'Work'})}),
                  ...fixtureProjectBInColl({id: idNew, settings: fixtureProjectSettingsB({name: 'Project 2'})}),
                },
                ids: [idA, idNew]
              })
            })
          })
        }
      }));

      fireEvent.change(screen.getByRole('textbox', { name: /search projects/i }), { target: { value: 'wo' } });

      expect(screen.getAllByRole('tab').length).toBe(2);
      expect(screen.getByText('Project 2')).toBeInTheDocument();
    });

    it('should display an action bar for each project', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));

      expect(screen.queryAllByRole('toolbar').length).toBe(2);
    })

    it('should display the delete project action for each project', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));

      expect(screen.queryAllByRole('button', {name: /delete project/i}).length).toBe(2);
    })

    it('should make the delete project action pressed for each project marked for deletion', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const idC = 'P-C';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {[idA]: true, [idC]: true},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                  ...fixtureProjectCInColl({id: idC}),
                },
                ids: [idA, idB, idC]
              })
            })
          })
        }
      }));

      const delButtons = screen.queryAllByRole('button', {name: /delete project/i});
      expect(delButtons[0]).toHaveAttribute('aria-pressed', 'true');
      expect(delButtons[1]).not.toHaveAttribute('aria-pressed');
      expect(delButtons[2]).toHaveAttribute('aria-pressed', 'true');
    })

    it('should call the toggle deletion usecase with right params, when clicking the Delete Project button', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const {toggleDeletion} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));

      const elButton = screen.queryAllByRole('button', {name: /delete project/i})[1];
      fireEvent.click(elButton);

      expect(toggleDeletion).toHaveBeenCalledTimes( 1);
      expect(toggleDeletion).toHaveBeenCalledWith(idB);
    })

    it('should move a project up or down with its buttons, offering only the moves that exist', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const {reorder} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));

      const upButtons = screen.getAllByRole('button', {name: 'Move Up'});
      const downButtons = screen.getAllByRole('button', {name: 'Move Down'});
      expect(upButtons[0]).toBeDisabled();
      expect(downButtons[1]).toBeDisabled();

      fireEvent.click(downButtons[0]);

      expect(reorder).toHaveBeenCalledWith([idB, idA]);

      fireEvent.change(screen.getByRole('textbox', {name: /search projects/i}), {target: {value: 'PROJECT'}});
      screen.getAllByRole('button', {name: /Move (Up|Down)/}).forEach(button => expect(button).toBeDisabled());
    })

    it('should display projects on the list in the right order', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'PROJECT NAME A';
      const nameB = 'PROJECT NAME B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: nameA})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: nameB})}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));

      const items = screen.getAllByRole('tab');
      expect(items[0]).toHaveTextContent(nameA);
      expect(items[1]).toHaveTextContent(nameB);
    });

    it('should mark the current project on the list', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB],
                currentId: idB
              })
            })
          })
        }
      }));
      const items = screen.getAllByRole('tab');

      expect(items[0]).toHaveAttribute('aria-selected', 'false');
      expect(items[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('should call a right usecase with right params, when clicking a project item', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const {select} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      }))

      fireEvent.click(screen.getAllByRole('tab')[1]);

      expect(select).toHaveBeenCalledTimes( 1);
      expect(select).toHaveBeenCalledWith(idB);
    })

    it('should display Add Project button', async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {},
                ids: []
              })
            })
          })
        }
      }));

      expect(screen.getByRole('button', {
        name: /Add Project/i
      })).toBeInTheDocument();
    });

    it('should call a right usecase with right params, when clicking Add Project button', async () => {
      const {add} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {},
                ids: []
              })
            })
          })
        }
      }));

      fireEvent.click(screen.getByRole('button', {
        name: /Add Project/i
      }));

      expect(add).toHaveBeenCalledTimes( 1);
      expect(add).toHaveBeenCalledWith();
    })

    it('should correctly set the is-drop-rea class and call the update projects order usecase when draging & dropping an item', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const idC = 'P-C';
      const {reorder} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                  ...fixtureProjectCInColl({id: idC})
                },
                ids: [idA, idB, idC],
                currentId: idA
              })
            })
          })
        }
      }))

      const tabEls = screen.getAllByRole('tab');

      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);

      fireEvent.dragStart(tabEls[0]);

      fireEvent.dragEnter(tabEls[0]);
      fireEvent.dragOver(tabEls[0], {dataTransfer: {}});
      expect(tabEls[0].parentElement).toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
      fireEvent.dragLeave(tabEls[0]);

      fireEvent.dragEnter(tabEls[1]);
      fireEvent.dragOver(tabEls[1], {dataTransfer: {}});
      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
      fireEvent.dragLeave(tabEls[1]);

      fireEvent.dragEnter(tabEls[2]);
      fireEvent.dragOver(tabEls[2], {dataTransfer: {}});
      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).toHaveClass(classIsDropArea);
      expect(reorder).toHaveBeenCalledTimes( 0);
      fireEvent.drop(tabEls[2]);
      expect(reorder).toHaveBeenCalledTimes( 1);
      expect(reorder).toHaveBeenCalledWith([idB, idC, idA]);
      fireEvent.dragEnd(tabEls[0]);

      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
    });

    it('should do nothing when dragging something from outside', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const idC = 'P-C';
      const {reorder} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                  ...fixtureProjectCInColl({id: idC})
                },
                ids: [idA, idB, idC],
                currentId: idA
              })
            })
          })
        }
      }))

      const tabEls = screen.getAllByRole('tab');

      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);

      fireEvent.dragEnter(tabEls[0]);
      fireEvent.dragOver(tabEls[0], {dataTransfer: {}});
      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
      fireEvent.dragLeave(tabEls[0]);

      fireEvent.dragEnter(tabEls[1]);
      fireEvent.dragOver(tabEls[1], {dataTransfer: {}});
      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
      fireEvent.dragLeave(tabEls[1]);

      fireEvent.dragEnter(tabEls[2]);
      fireEvent.dragOver(tabEls[2], {dataTransfer: {}});
      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
      expect(reorder).toHaveBeenCalledTimes( 0);
      fireEvent.drop(tabEls[2]);
      expect(reorder).toHaveBeenCalledTimes( 0);

      expect(tabEls[0].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[1].parentElement).not.toHaveClass(classIsDropArea);
      expect(tabEls[2].parentElement).not.toHaveClass(classIsDropArea);
    });

  })

  describe('Project Settings', () => {
    it('should not display a tabpanel, when there is not a selected project', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB],
                currentId: ''
              })
            })
          })
        }
      }));

      expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    });

    it('should display a tabpanel, when there is a selected project', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      }));

      expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    });

    it('should fill inputs with values of a first project, when it is selected', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'PROJECT NAME A';
      const nameB = 'PROJECT NAME B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: nameA})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: nameB})}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      }));

      expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveValue(nameA);
    })

    it('should fill inputs with values of a second project, when it is selected', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'PROJECT NAME A';
      const nameB = 'PROJECT NAME B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: nameA})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: nameB})}),
                },
                ids: [idA, idB],
                currentId: idB
              })
            })
          })
        }
      }));

      expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveValue(nameB);
    })

    it('should not focus the Name input field on init', async () => {
      const idA = 'P-A';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                },
                ids: [idA],
                currentId: idA
              })
            })
          })
        }
      }));

      expect(screen.getByRole('textbox', { name: /^name$/i })).not.toHaveFocus();
    })

    it('should not focus the Name input field on project switch', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const initState = fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                  ...fixtureProjectBInColl({id: idB}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      })
      const {appStore} = await setup(initState);

      act(()=>{
        appStore.set({
          ...initState,
          ui: {
            ...initState.ui,
            modalScreens: {
              ...initState.ui.modalScreens,
              data: {
                ...initState.ui.modalScreens.data,
                projectManager: {
                  ...initState.ui.modalScreens.data.projectManager,
                  currentId: idB
                }
              }
            }
          }
        })
      })

      expect(screen.getByRole('textbox', { name: /^name$/i })).not.toHaveFocus();
    })

    it('should focus the Name input field, when adding a new project', async () => {
      const idA = 'P-A';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA}),
                },
                ids: [idA],
                currentId: idA
              })
            })
          })
        }
      }));

      fireEvent.click(screen.getByRole('button', {
        name: /Add Project/i
      }));

      const nameInput: HTMLInputElement = screen.getByRole('textbox', { name: /^name$/i });
      expect(nameInput).toHaveFocus();
    })

    it('should call updateSettings with right args when editing the name of a first project', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'PROJECT NAME A';
      const nameB = 'PROJECT NAME B';
      const addToName = '!';
      const settings = fixtureProjectSettingsA({ name: nameA });
      const {updateSettings} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: nameA})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: nameB})}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      }));
      const input = screen.getByRole('textbox', { name: /^name$/i })

      await userEvent.type(input, addToName);

      expect(updateSettings).toHaveBeenCalledTimes( 1);
      expect(updateSettings).toHaveBeenCalledWith(idA, {
        ...settings,
        name: nameA+addToName
      })
    })

    it('should call updateSettings with right args when editing the name of a second project', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'PROJECT NAME A';
      const nameB = 'PROJECT NAME B';
      const addToName = '!';
      const settings = fixtureProjectSettingsB({ name: nameB });
      const {updateSettings} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              projectManager: fixtureProjectManager({
                deleteIds: {},
                items: {
                  ...fixtureProjectAInColl({id: idA, settings: fixtureProjectSettingsA({name: nameA})}),
                  ...fixtureProjectBInColl({id: idB, settings: fixtureProjectSettingsB({name: nameB})}),
                },
                ids: [idA, idB],
                currentId: idB
              })
            })
          })
        }
      }));
      const input = screen.getByRole('textbox', { name: /^name$/i })

      await userEvent.type(input, addToName);

      expect(updateSettings).toHaveBeenCalledTimes( 1);
      expect(updateSettings).toHaveBeenCalledWith(idB, {
        ...settings,
        name: nameB+addToName
      })
    })
  })
})
