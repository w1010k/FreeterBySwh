/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppState } from '@/base/state/app';
import { createAppManagerComponent } from '@/ui/components/appManager';
import { createAppStateHook } from '@/ui/hooks/appState';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fixtureAppSettingsA, fixtureAppSettingsB } from '@tests/base/fixtures/app';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppAInColl, fixtureAppBInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureModalScreens, fixtureModalScreensData } from '@tests/base/state/fixtures/modalScreens';
import { fixtureAppManager } from '@tests/base/state/fixtures/appManager';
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
  const AppManager = createAppManagerComponent({
    useAppState,
    appDraftUseCases: draft,
    saveChangesInAppManagerUseCase: saveChanges,
    showOpenFileDialogUseCase: jest.fn(),
  })
  const comp = render(
    <AppManager/>
  );

  return {
    comp,
    appStore,
    saveChanges,
    ...draft
  }
}

describe('<AppManager />', () => {
  it('should not display the app manager, if the deleteAppIds is null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
              deleteIds: null,
              items: {},
              ids: []
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Apps')).not.toBeInTheDocument();
  })

  it('should not display the app manager, if the apps is null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
              deleteIds: {},
              items: null,
              ids: []
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Apps')).not.toBeInTheDocument();
  })

  it('should not display the app manager, if the appIds is null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
              deleteIds: {},
              items: {},
              ids: null
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Apps')).not.toBeInTheDocument();
  })

  it('should display the app manager, if all the required params are not null', async () => {
    await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
              deleteIds: {},
              items: {},
              ids: [],
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Apps')).toBeInTheDocument();
  })

  it('should call a right usecase when clicking the cancel button', async () => {
    const {close} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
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
            appManager: fixtureAppManager({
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

  describe('App List', () => {
    it('should display a tablist', async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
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

    it('should filter the app list with the search input', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({name: 'Editor'})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({name: 'Browser'})}),
                },
                ids: [idA, idB]
              })
            })
          })
        }
      }));
      const search = screen.getByRole('textbox', { name: /search apps/i });

      fireEvent.change(search, { target: { value: 'brow' } });
      expect(screen.getAllByRole('tab').length).toBe(1);
      expect(screen.getByText('Browser')).toBeInTheDocument();

      fireEvent.change(search, { target: { value: 'zzz' } });
      expect(screen.queryAllByRole('tab').length).toBe(0);
      expect(screen.getByText(/no apps found/i)).toBeInTheDocument();
    });

    it('should keep the app being edited visible under a search that does not match it', async () => {
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({ settings: fixtureAppSettingsA({ name: 'Calculator' }) }),
                  ...fixtureAppBInColl({ settings: fixtureAppSettingsB({ name: 'Editor' }) })
                },
                ids: [Object.keys(fixtureAppAInColl())[0], Object.keys(fixtureAppBInColl())[0]],
                currentId: Object.keys(fixtureAppAInColl())[0]
              })
            })
          })
        }
      }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Search apps' }), { target: { value: 'edit' } });
      expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Calculator', 'Editor']);
    })

    it('should name its buttons and its empty list after apps', async () => {
      const { comp } = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({ deleteIds: {}, items: fixtureAppAInColl(), ids: [Object.keys(fixtureAppAInColl())[0]] })
            })
          })
        }
      }));
      expect(screen.getByRole('button', { name: 'Add App' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Duplicate App' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete App' })).toBeInTheDocument();
      comp.unmount();
    })
  })

  describe('App Settings', () => {
    it('should not display a tabpanel, when there is not a selected app', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA}),
                  ...fixtureAppBInColl({id: idB}),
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

    it('should display a tabpanel, when there is a selected app', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA}),
                  ...fixtureAppBInColl({id: idB}),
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

    it('should fill inputs with values of a first app, when it is selected', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'APP NAME A';
      const nameB = 'APP NAME B';
      const execPathA = 'exec path a';
      const execPathB = 'exec path b';
      const cmdArgsA = 'cmd a';
      const cmdArgsB = 'cmd b';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({name: nameA, execPath: execPathA, cmdArgs: cmdArgsA})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({name: nameB, execPath: execPathB, cmdArgs: cmdArgsB})}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      }));

      expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveValue(nameA);
      expect(screen.getByRole('textbox', { name: /^executable file$/i })).toHaveValue(execPathA);
      expect(screen.getByRole('textbox', { name: /^command line arguments$/i })).toHaveValue(cmdArgsA);
    })

    it('should fill inputs with values of a second app, when it is selected', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'APP NAME A';
      const nameB = 'APP NAME B';
      const execPathA = 'exec path a';
      const execPathB = 'exec path b';
      const cmdArgsA = 'cmd a';
      const cmdArgsB = 'cmd b';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({name: nameA, execPath: execPathA, cmdArgs: cmdArgsA})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({name: nameB, execPath: execPathB, cmdArgs: cmdArgsB})}),
                },
                ids: [idA, idB],
                currentId: idB
              })
            })
          })
        }
      }));

      expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveValue(nameB);
      expect(screen.getByRole('textbox', { name: /^executable file$/i })).toHaveValue(execPathB);
      expect(screen.getByRole('textbox', { name: /^command line arguments$/i })).toHaveValue(cmdArgsB);
    })

    it('should not focus the Name input field on init', async () => {
      const idA = 'P-A';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA}),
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

    it('should not focus the Name input field on app switch', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const initState = fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA}),
                  ...fixtureAppBInColl({id: idB}),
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
                appManager: {
                  ...initState.ui.modalScreens.data.appManager,
                  currentId: idB
                }
              }
            }
          }
        })
      })

      expect(screen.getByRole('textbox', { name: /^name$/i })).not.toHaveFocus();
    })

    it('should focus the Name input field, when adding a new app', async () => {
      const idA = 'P-A';
      await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA}),
                },
                ids: [idA],
                currentId: idA
              })
            })
          })
        }
      }));

      fireEvent.click(screen.getByRole('button', {
        name: /Add App/i
      }));

      const nameInput: HTMLInputElement = screen.getByRole('textbox', { name: /^name$/i });
      expect(nameInput).toHaveFocus();
    })

    it('should call updateSettings with right args when editing the name of a first app', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'APP NAME A';
      const nameB = 'APP NAME B';
      const addToName = '!';
      const settings = fixtureAppSettingsA({ name: nameA });
      const {updateSettings} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({name: nameA})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({name: nameB})}),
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

    it('should call updateSettings with right args when editing the name of a second app', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const nameA = 'APP NAME A';
      const nameB = 'APP NAME B';
      const addToName = '!';
      const settings = fixtureAppSettingsB({ name: nameB });
      const {updateSettings} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({name: nameA})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({name: nameB})}),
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

    it('should call updateSettings with right args when editing the execPath of a first app', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const execPathA = 'Exec Path A';
      const execPathB = 'Exec Path B';
      const addToPath = '!';
      const settings = fixtureAppSettingsA({ execPath: execPathA });
      const {updateSettings} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({execPath: execPathA})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({execPath: execPathB})}),
                },
                ids: [idA, idB],
                currentId: idA
              })
            })
          })
        }
      }));
      const input = screen.getByRole('textbox', { name: /^executable file$/i })

      await userEvent.type(input, addToPath);

      expect(updateSettings).toHaveBeenCalledTimes( 1);
      expect(updateSettings).toHaveBeenCalledWith(idA, {
        ...settings,
        execPath: execPathA+addToPath
      })
    })

    it('should call updateSettings with right args when editing the execPath of a second app', async () => {
      const idA = 'P-A';
      const idB = 'P-B';
      const execPathA = 'Exec Path A';
      const execPathB = 'Exec Path B';
      const addToPath = '!';
      const settings = fixtureAppSettingsB({ execPath: execPathB });
      const {updateSettings} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              appManager: fixtureAppManager({
                deleteIds: {},
                items: {
                  ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({execPath: execPathA})}),
                  ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({execPath: execPathB})}),
                },
                ids: [idA, idB],
                currentId: idB
              })
            })
          })
        }
      }));
      const input = screen.getByRole('textbox', { name: /^executable file$/i })

      await userEvent.type(input, addToPath);

      expect(updateSettings).toHaveBeenCalledTimes( 1);
      expect(updateSettings).toHaveBeenCalledWith(idB, {
        ...settings,
        execPath: execPathB+addToPath
      })
    })
  })

  it('should call updateSettings with right args when editing the cmdArgs of a first app', async () => {
    const idA = 'P-A';
    const idB = 'P-B';
    const cmdArgsA = 'Cmd Args A';
    const cmdArgsB = 'Cmd Args B';
    const addToPath = '!';
    const settings = fixtureAppSettingsA({ cmdArgs: cmdArgsA });
    const {updateSettings} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
              deleteIds: {},
              items: {
                ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({cmdArgs: cmdArgsA})}),
                ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({cmdArgs: cmdArgsB})}),
              },
              ids: [idA, idB],
              currentId: idA
            })
          })
        })
      }
    }));
    const input = screen.getByRole('textbox', { name: /^Command Line Arguments$/i })

    await userEvent.type(input, addToPath);

    expect(updateSettings).toHaveBeenCalledTimes( 1);
    expect(updateSettings).toHaveBeenCalledWith(idA, {
      ...settings,
      cmdArgs: cmdArgsA+addToPath
    })
  })

  it('should call updateSettings with right args when editing the cmdArgs of a second app', async () => {
    const idA = 'P-A';
    const idB = 'P-B';
    const cmdArgsA = 'Cmd Args A';
    const cmdArgsB = 'Cmd Args B';
    const addToPath = '!';
    const settings = fixtureAppSettingsB({ cmdArgs: cmdArgsB });
    const {updateSettings} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            appManager: fixtureAppManager({
              deleteIds: {},
              items: {
                ...fixtureAppAInColl({id: idA, settings: fixtureAppSettingsA({cmdArgs: cmdArgsA})}),
                ...fixtureAppBInColl({id: idB, settings: fixtureAppSettingsB({cmdArgs: cmdArgsB})}),
              },
              ids: [idA, idB],
              currentId: idB
            })
          })
        })
      }
    }));
    const input = screen.getByRole('textbox', { name: /^Command Line Arguments$/i })

    await userEvent.type(input, addToPath);

    expect(updateSettings).toHaveBeenCalledTimes( 1);
    expect(updateSettings).toHaveBeenCalledWith(idB, {
      ...settings,
      cmdArgs: cmdArgsB+addToPath
    })
  })
})
