/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createWidgetViewModelHook } from '@/ui/components/widget/widgetViewModel';
import { createWidgetComponent } from '@/ui/components/widget/widget';
import { Widget, WidgetEnv, WidgetEnvAreaShelf, WidgetEnvAreaWorkflow } from '@/base/widget';
import { fixtureWidgetA, fixtureWidgetCoreSettingsA, fixtureWidgetEnvAreaShelf, fixtureWidgetEnvAreaWorkflow } from '@tests/base/fixtures/widget';
import { createAppStateHook } from '@/ui/hooks/appState';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureWidgetTypeAInColl, fixtureWidgetTypeBInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { ActionBarItem, ContextMenuEvent, WidgetReactComponent } from '@/widgets/appModules';
import { AppState } from '@/base/state/app';
import { WidgetApi, WidgetApiModuleName, WidgetApiTarget, WidgetHeaderTabs } from '@/base/widgetApi';
import { useEffect } from 'react';
import { fixtureActionBarItemA, fixtureActionBarItemB, fixtureActionBarItemC, fixtureActionBarItemD } from '@tests/base/fixtures/actionBar';
import { fixtureDragDropNotDragging } from '@tests/base/state/fixtures/dragDropState';
import { fixtureWorktableNotResizing, fixtureWorktableResizingItem } from '@tests/base/state/fixtures/worktable';
import { SharedStateSliceName } from '@/base/state/shared';
import { fixtureAppA } from '@tests/base/fixtures/app';
import { fixtureApps } from '@tests/base/state/fixtures/apps';

type SetupProps = {
  widget: Widget;
  env?: WidgetEnv;
  maximizeAction?: ActionBarItem | undefined;
  appState: AppState;
  mocks?: {
    getWidgetApiUseCase?: jest.Mock;
  }
}
async function setup({
  widget,
  env,
  maximizeAction,
  appState,
  mocks,
}: SetupProps) {
  const [appStore, appStoreForUi] = await fixtureAppStore(appState);
  const useAppState = createAppStateHook(appStoreForUi);

  const openWidgetSettingsUseCase = jest.fn();
  const deleteWidgetUseCase = jest.fn();
  const showWidgetContextMenuUseCase = jest.fn();
  const copyWidgetUseCase = jest.fn();
  const showContextMenuUseCase = jest.fn();
  const setExposedApiUseCase = jest.fn();
  const setWidgetDynamicTitleUseCase = jest.fn();
  const setWidgetUnreadUseCase = jest.fn();
  const getWidgetApiUseCase = mocks?.getWidgetApiUseCase || jest.fn(
    ({ handlers }: WidgetApiTarget) => {
      const widgetApi: Partial<WidgetApi> = {
        updateActionBar: (actionBarItems) => act(() => handlers.updateActionBar(actionBarItems)),
        setContextMenuFactory: (factory) => act(() => handlers.setContextMenuFactory(factory)),
        exposeApi: (api) => act(()=>handlers.exposeApi(api)),
        setDynamicTitle: () => undefined,
        setHeaderTabs: (tabs) => act(() => handlers.setHeaderTabs(tabs))
      }
      return widgetApi as WidgetApi;
    }
  );

  const nudgeLayoutItemUseCase = Object.assign(jest.fn(), { canNudge: jest.fn(() => true) });
  const useWidgetViewModel = createWidgetViewModelHook({
    useAppState,
    nudgeLayoutItemUseCase,
    openWidgetSettingsUseCase,
    deleteWidgetUseCase,
    showWidgetContextMenuUseCase,
    getWidgetApiUseCase,
    copyWidgetUseCase,
    showContextMenuUseCase,
    setExposedApiUseCase,
    setWidgetDynamicTitleUseCase,
    setWidgetUnreadUseCase,
    logTelemetryActivityUseCase: jest.fn(),
  })
  const Widget = createWidgetComponent({
    useWidgetViewModel
  })
  const widgetEnv = env || fixtureWidgetEnvAreaShelf();
  const comp = await waitFor(() => render(
    <Widget widget={ widget } env={widgetEnv} maximizeAction={maximizeAction} />
  ));
  const rerenderWithMaximizeAction = (newMaximizeAction: ActionBarItem | undefined) => comp.rerender(
    <Widget widget={ widget } env={widgetEnv} maximizeAction={newMaximizeAction} />
  );

  return {
    comp,
    appStore,
    openWidgetSettingsUseCase,
    deleteWidgetUseCase,
    showWidgetContextMenuUseCase,
    showContextMenuUseCase,
    getWidgetApiUseCase,
    nudgeLayoutItemUseCase,
    rerenderWithMaximizeAction,
  }
}

const widgetId = 'WIDGET-ID';
const widgetTypeId1 = 'WIDGET-TYPE-1';
const widgetTypeId2 = 'WIDGET-TYPE-2';
const testId1 = 'TEST-1';
const testId2 = 'TEST-2';

describe('<Widget />', () => {
  it('takes the focus out of the widget body when Edit Mode turns on', async () => {
    const { appStore } = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: { type: 'react', Comp: () => <input data-testid={testId1}/> } as WidgetReactComponent<{prop: string}>
            })
          }
        },
        ui: { editMode: false }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 })
    });
    screen.getByTestId(testId1).focus();
    const state = appStore.get();
    act(() => appStore.set({ ...state, ui: { ...state.ui, editMode: true } }));
    expect(document.body).toHaveFocus();
  });

  it('should display a widget comp as per its type', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId1}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
            ...fixtureWidgetTypeBInColl({
              id: widgetTypeId2,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId2}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1
      }),
    });

    expect(screen.getByTestId(testId1)).toBeInTheDocument();
    expect(screen.queryByTestId(testId2)).not.toBeInTheDocument();
  })

  it('should contain a widget crash in an error message with a Retry button', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    let shouldThrow = true;
    function Crashing() {
      if (shouldThrow) {
        throw new Error('boom');
      }
      return <div data-testid={testId1}></div>;
    }
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: { type: 'react', Comp: Crashing } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent('boom');
    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByTestId(testId1)).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  })

  it('should display a widget name, if it is set', async () => {
    const widgetName = 'Widget Name';
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
        coreSettings: fixtureWidgetCoreSettingsA({
          name: widgetName
        })
      }),
    });

    expect(screen.queryAllByText(widgetName).length).toBe(1);
  })

  it('should display header tabs instead of the widget name when the widget publishes them, and call onSelect on tab click', async () => {
    const widgetName = 'Widget Name';
    const onSelect = jest.fn();
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({
                      tabs: [{label: 'Tab One'}, {label: 'Tab Two', title: 'https://two/'}],
                      active: 1,
                      onSelect
                    });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
        coreSettings: fixtureWidgetCoreSettingsA({ name: widgetName })
      }),
    });

    expect(screen.queryByText(widgetName)).not.toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBe(2);
    expect(tabs[0]).toHaveTextContent('Tab One');
    expect(tabs[1]).toHaveTextContent('Tab Two');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(tabs[0]);
    expect(onSelect).toHaveBeenCalledWith(0);
  })

  it('should hide the name of an icon-only tab only while an icon or a spinner stands in for it', async () => {
    let publish: (loading: boolean) => void = () => undefined;
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    publish = mailIsLoading => widgetApi.setHeaderTabs({
                      tabs: [
                        {label: 'Mail', title: 'https://mail/', icon: 'https://mail/i.png', iconOnly: true, loading: mailIsLoading},
                        {label: 'No icon', title: 'https://none/', iconOnly: true},
                        {label: 'Loading', iconOnly: true, loading: true},
                        {label: 'Named', icon: 'https://named/i.png'},
                      ],
                      active: 0,
                      onSelect: jest.fn()
                    });
                    publish(false);
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    const [mail, noIcon, loading, named] = screen.getAllByRole('tab');
    expect(mail).toHaveTextContent('');
    expect(mail).toHaveAccessibleName('Mail');
    expect(mail).toHaveAttribute('title', 'Mail\nhttps://mail/');
    expect(noIcon).toHaveTextContent('No icon');
    expect(noIcon).toHaveAttribute('title', 'https://none/');
    expect(loading).toHaveTextContent('');
    expect(loading).toHaveAccessibleName('Loading');
    expect(named).toHaveTextContent('Named');

    fireEvent.error(mail.getElementsByTagName('img')[0]);
    expect(mail).toHaveTextContent('Mail');
    expect(mail.getElementsByTagName('img')).toHaveLength(0);

    publish(true);
    publish(false);
    expect(mail.getElementsByTagName('img')).toHaveLength(1);
    expect(mail).toHaveTextContent('');
  })

  it('should show + to add a tab and x to close one when the widget handles them (no edit mode needed)', async () => {
    const onSelect = jest.fn();
    const onAdd = jest.fn();
    const onClose = jest.fn();
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({
                      tabs: [{label: 'Shell 1'}, {label: 'Shell 2'}],
                      active: 0,
                      onSelect,
                      onAdd,
                      addTitle: 'New Tab',
                      addHint: 'What it does',
                      onClose
                    });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    const tablist = screen.getByRole('tablist');
    expect(within(tablist).queryAllByRole('button')).toEqual([]);
    expect(screen.getByRole('button', { name: 'New Tab' })).toHaveAttribute('title', 'New Tab\nWhat it does');
    fireEvent.click(screen.getByRole('button', { name: 'New Tab' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTitle('Close Shell 2'));
    expect(onClose).toHaveBeenCalledWith(1);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getAllByRole('tab')[0], { key: 'Delete' });
    expect(onClose).toHaveBeenLastCalledWith(0);
  })

  it('should show a menu of what + can add, next to +, when the widget gives one', async () => {
    const addMenu = [{ label: 'PowerShell 7' }, { label: 'Command Prompt' }];
    const { showContextMenuUseCase } = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({ tabs: [{label: 'Shell 1'}], active: 0, onSelect: jest.fn(), onAdd: jest.fn(), addTitle: 'New Tab', addMenu });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'New Tab: choose' }));
    expect(showContextMenuUseCase).toHaveBeenCalledWith(addMenu);
  })

  it('should name the tab list and the action bar, and show a cut tab label in full on hover', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({ tabs: [{label: 'A long shell title'}], active: 0, onSelect: jest.fn(), onAdd: jest.fn() });
                    widgetApi.updateActionBar([fixtureActionBarItemA()]);
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1, coreSettings: { name: 'Shells' } }),
    });

    expect(screen.getByRole('tablist', { name: 'Shells tabs' })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Shells actions' })).toBeInTheDocument();
    expect(screen.getByRole('tab')).toHaveAttribute('title', 'A long shell title');
    expect(screen.getByRole('tablist').closest('.widget-header')).toHaveClass('widget-header-with-tabs');
  })

  it('should show no + or x for tabs that only switch (a webpage)', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({ tabs: [{label: 'A'}, {label: 'B'}], active: 0, onSelect: jest.fn() });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    expect(screen.queryByRole('button', { name: /^Close / })).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  })

  it('should scroll the tab bar horizontally on wheel and scroll the active tab into view', async () => {
    const scrollIntoView = jest.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({ tabs: [{label: 'Tab One'}, {label: 'Tab Two'}], active: 1, onSelect: () => undefined });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());

    const tablist = screen.getAllByRole('tab')[0].parentElement as HTMLElement;
    fireEvent.wheel(tablist, { deltaY: 40 });
    expect(tablist.scrollLeft).toBe(40);
  })

  it('should display a favicon on a tab with an icon, and a spinner instead while loading', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({
                      tabs: [
                        {label: 'With Icon', icon: 'https://one/favicon.ico'},
                        {label: 'Loading', icon: 'https://two/favicon.ico', loading: true}
                      ],
                      active: 0,
                      onSelect: () => undefined
                    });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });

    const tabs = screen.getAllByRole('tab');
    expect(tabs[0].getElementsByTagName('img')[0]).toHaveAttribute('src', 'https://one/favicon.ico');
    expect(tabs[0].querySelector('[role="progressbar"]')).toBeNull();
    expect(tabs[1].getElementsByTagName('img').length).toBe(0);
    expect(tabs[1].querySelector('[role="progressbar"]')).not.toBeNull();
  })

  it('should display the widget name instead of header tabs in edit mode', async () => {
    const widgetName = 'Widget Name';
    await setup({
      appState: fixtureAppState({
        ui: { editMode: true },
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({ tabs: [{label: 'Tab One'}, {label: 'Tab Two'}], active: 0, onSelect: () => undefined });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
        coreSettings: fixtureWidgetCoreSettingsA({ name: widgetName })
      }),
    });

    expect(screen.queryAllByRole('tab').length).toBe(0);
    expect(screen.queryAllByText(widgetName).length).toBe(1);
  })

  it('should let tabs be dragged in edit mode when the widget can move them, without dragging the widget', async () => {
    const onMove = jest.fn();
    await setup({
      appState: fixtureAppState({
        ui: { editMode: true },
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.setHeaderTabs({ tabs: [{label: 'A'}, {label: 'B'}, {label: 'C'}], active: 0, onSelect: jest.fn(), onMove });
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({ type: widgetTypeId1 }),
    });
    const [a, b, c] = screen.getAllByRole('tab');
    const onWidgetDrag = jest.fn();
    document.body.addEventListener('dragstart', onWidgetDrag);
    const dataTransfer = {};

    expect(fireEvent.dragOver(c, { dataTransfer })).toBe(true);
    fireEvent.dragStart(a, { dataTransfer });
    expect(fireEvent.dragOver(c, { dataTransfer })).toBe(false);
    expect(c).toHaveClass('widget-header-tab-drop-area');
    fireEvent.drop(c, { dataTransfer });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith(0, 2);
    expect(c).not.toHaveClass('widget-header-tab-drop-area');

    fireEvent.dragStart(b, { dataTransfer });
    fireEvent.dragEnd(b, { dataTransfer });
    fireEvent.drop(c, { dataTransfer });
    fireEvent.dragStart(b, { dataTransfer });
    fireEvent.drop(b, { dataTransfer });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onWidgetDrag).not.toHaveBeenCalled();
    document.body.removeEventListener('dragstart', onWidgetDrag);
  })

  describe('header tabs with a menu, a badge and a name field', () => {
    async function setupTabs(headerTabs: Partial<WidgetHeaderTabs>, editMode = false) {
      const api: { current?: WidgetApi } = {};
      const Comp = ({ widgetApi }: { widgetApi: WidgetApi }) => {
        useEffect(() => { api.current = widgetApi; }, [widgetApi]);
        return <></>;
      };
      const sut = await setup({
        appState: fixtureAppState({
          ui: { editMode },
          entities: { widgetTypes: { ...fixtureWidgetTypeAInColl({ id: widgetTypeId1, widgetComp: { type: 'react', Comp } as WidgetReactComponent }) } }
        }),
        widget: fixtureWidgetA({ type: widgetTypeId1 }),
      });
      const show = (tabs: Partial<WidgetHeaderTabs>) => api.current?.setHeaderTabs({
        tabs: [{ label: 'A' }, { label: 'B' }], active: 0, onSelect: jest.fn(), onMove: jest.fn(), ...headerTabs, ...tabs
      });
      show({});
      return { ...sut, show };
    }

    it('should open the menu of the right-clicked tab, also on its x, without selecting it', async () => {
      const onSelect = jest.fn();
      const menuOf = jest.fn((idx: number) => [{ label: `Menu ${idx}` }]);
      const { showContextMenuUseCase, showWidgetContextMenuUseCase } = await setupTabs({ onSelect, menuOf, onClose: jest.fn() });

      fireEvent.contextMenu(screen.getByRole('tab', { name: 'B' }));
      fireEvent.contextMenu(screen.getByTitle('Close A'));

      expect(showContextMenuUseCase.mock.calls).toEqual([[[{ label: 'Menu 1' }]], [[{ label: 'Menu 0' }]]]);
      expect(showWidgetContextMenuUseCase).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
    })

    it('should open the widget menu in edit mode, and for tabs without a menu', async () => {
      const menuOf = jest.fn(() => []);
      const editing = await setupTabs({ menuOf }, true);
      fireEvent.contextMenu(screen.getByRole('tab', { name: 'B' }));
      expect(menuOf).not.toHaveBeenCalled();
      expect(editing.showContextMenuUseCase).not.toHaveBeenCalled();
      expect(editing.showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
      editing.comp.unmount();

      const plain = await setupTabs({});
      fireEvent.contextMenu(screen.getByRole('tab', { name: 'B' }));
      expect(plain.showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    })

    it('should show a badge and say it in the tab name', async () => {
      await setupTabs({ tabs: [
        { label: 'Chat', icon: 'https://a/i.png', iconOnly: true, badge: { text: '3', label: '3 unread', urgent: false } },
        { label: 'Team', badge: { text: '', label: 'Unread', urgent: false } },
        { label: 'Mail' }
      ] });

      expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['3', 'Team', 'Mail']);
      expect(screen.getByRole('tab', { name: 'Chat, 3 unread' }).querySelector('.widget-header-tab-badge')).not.toHaveClass('is-dot');
      expect(screen.getByRole('tab', { name: 'Team, Unread' }).querySelector('.widget-header-tab-badge')).toHaveClass('is-dot');
      expect(screen.getByRole('tab', { name: 'Mail' }).querySelector('.widget-header-tab-badge')).toBeNull();
    })

    const renaming = (value: string, onDone: jest.Mock): Partial<WidgetHeaderTabs> => ({ tabs: [{ label: 'A' }, { label: 'B', rename: { value, onDone } }] });

    it('should save the typed name with Enter, but not while a Korean letter is being composed', async () => {
      const onDone = jest.fn();
      const { show } = await setupTabs(renaming('Old', onDone));
      const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Tab name' });
      expect(input).toHaveFocus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);

      fireEvent.change(input, { target: { value: '메일' } });
      fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
      expect(onDone).not.toHaveBeenCalled();
      expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
      show({ tabs: [{ label: 'A' }, { label: '메일' }] });

      expect(onDone.mock.calls).toEqual([['메일']]);
      expect(screen.getByRole('tab', { name: '메일' })).toHaveFocus();
    })

    it('should keep the typed text and the caret when the tabs change meanwhile', async () => {
      const onDone = jest.fn();
      const { show } = await setupTabs(renaming('Old', onDone));
      const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Tab name' });
      fireEvent.change(input, { target: { value: 'New' } });
      input.setSelectionRange(3, 3);

      show({ tabs: [{ label: '(1) A' }, { label: 'B', rename: { value: 'Old', onDone: jest.fn() } }] });

      expect(input).toHaveValue('New');
      expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
    })

    it('should cancel with Esc and keep the key from closing a maximized widget', async () => {
      const onDone = jest.fn();
      await setupTabs(renaming('Old', onDone));
      const input = screen.getByRole('textbox', { name: 'Tab name' });
      fireEvent.change(input, { target: { value: 'New' } });

      expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false);
      act(() => input.blur());

      expect(onDone.mock.calls).toEqual([[null]]);
    })

    it('should save a changed name when the focus moves on, and nothing when it is the same', async () => {
      const onDone = jest.fn();
      const first = await setupTabs(renaming('Old', onDone));
      act(() => screen.getByRole('textbox', { name: 'Tab name' }).blur());
      expect(onDone.mock.calls).toEqual([[null]]);
      first.comp.unmount();

      await setupTabs(renaming('Old', onDone));
      const input = screen.getByRole('textbox', { name: 'Tab name' });
      fireEvent.change(input, { target: { value: 'New' } });
      fireEvent.blur(input);
      expect(onDone).toHaveBeenCalledTimes(1);
      act(() => input.blur());
      expect(onDone).toHaveBeenLastCalledWith('New');
    })

    it('should keep the tabs in place until a click elsewhere is over', async () => {
      const onDone = jest.fn();
      const onSelect = jest.fn(() => expect(onDone).not.toHaveBeenCalled());
      await setupTabs({ ...renaming('Old', onDone), onSelect });
      const input = screen.getByRole('textbox', { name: 'Tab name' });
      fireEvent.change(input, { target: { value: 'New' } });

      const other = screen.getByRole('tab', { name: 'A' });
      fireEvent(other, new Event('pointerdown', { bubbles: true }));
      act(() => input.blur());
      fireEvent(other, new Event('pointerup', { bubbles: true }));
      fireEvent.click(other);

      expect(onSelect).toHaveBeenCalledWith(0);
      await waitFor(() => expect(onDone.mock.calls).toEqual([['New']]));
    })

    it('should save the name when the press elsewhere turns into a drag', async () => {
      const onDone = jest.fn();
      await setupTabs(renaming('Old', onDone));
      const input = screen.getByRole('textbox', { name: 'Tab name' });
      fireEvent.change(input, { target: { value: 'New' } });

      fireEvent(document.body, new Event('pointerdown', { bubbles: true }));
      act(() => input.blur());
      fireEvent(document.body, new Event('pointercancel', { bubbles: true }));

      await waitFor(() => expect(onDone.mock.calls).toEqual([['New']]));
    })

    it('should save the name when Edit Mode turns on, as the field would hide the edit buttons', async () => {
      const onDone = jest.fn();
      const { appStore } = await setupTabs(renaming('Old', onDone));
      fireEvent.change(screen.getByRole('textbox', { name: 'Tab name' }), { target: { value: 'New' } });

      act(() => appStore.set({ ...appStore.get(), ui: { ...appStore.get().ui, editMode: true } }));

      expect(onDone.mock.calls).toEqual([['New']]);
    })

    it('should open a text menu, not the page menu, in the name field', async () => {
      const { showContextMenuUseCase, showWidgetContextMenuUseCase } = await setupTabs(renaming('Old', jest.fn()));
      fireEvent.contextMenu(screen.getByRole('textbox', { name: 'Tab name' }));

      expect(showContextMenuUseCase).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ role: 'paste' })]));
      expect(showWidgetContextMenuUseCase).not.toHaveBeenCalled();
    })
  })

  it('should display a widget type name, if the widget name is not set', async () => {
    const widgetTypeName = 'Widget Type Name';
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              name: widgetTypeName
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
        coreSettings: fixtureWidgetCoreSettingsA({
          name: ''
        })
      }),
    });

    expect(screen.queryAllByText(widgetTypeName).length).toBe(1);
  })

  it('should not display an action bar, when a widget instance does not have actions', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1
      }),
    });

    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  })

  it('should display an action bar, when a widget instance has actions', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA(),
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1
      }),
    });

    expect(screen.getByRole('toolbar')).toBeInTheDocument();
  })

  it('should not add "dont-show-action-bar" class name to the widget, when not dragging nor resizing', async () => {
    const {comp} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          dragDrop: fixtureDragDropNotDragging(),
          worktable: fixtureWorktableNotResizing()
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1
      }),
    });
    expect(comp.container.firstChild).not.toHaveClass('dont-show-action-bar');
  })

  it('should add "dont-show-action-bar" class name to the widget, when dragging', async () => {
    const {comp} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          dragDrop: {
            from: {}
          },
          worktable: fixtureWorktableNotResizing()
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1
      }),
    });
    expect(comp.container.firstChild).toHaveClass('dont-show-action-bar');
  })

  it('should add "dont-show-action-bar" class name to the widget, when resizing item in the worktable', async () => {
    const {comp} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          dragDrop: fixtureDragDropNotDragging(),
          worktable: fixtureWorktableResizingItem()
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1
      }),
    });
    expect(comp.container.firstChild).toHaveClass('dont-show-action-bar');
  })


  it('should display 1 widget action, when a widget instance has 1 action1', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA()
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.queryAllByRole('button').length).toBe(1);
  })

  it('should display 4 widget actions, if a widget instance has 4 actions', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA(),
                      fixtureActionBarItemB(),
                      fixtureActionBarItemC(),
                      fixtureActionBarItemD()
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.queryAllByRole('button').length).toBe(4);
  })

  it('should display titles of widget actions', async () => {
    const testTitle = 'TEST TITLE';
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(()=>{
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA({title: testTitle}),
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.queryAllByRole('button', {name: testTitle}).length).toBe(1);
  })

  it('should not display actions set by widget, when edit mode is on', async () => {
    const testTitle = 'TEST TITLE';
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(()=>{
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA({title: testTitle}),
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent
            }),
          }
        },
        ui: {
          editMode: true
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.queryAllByRole('button', {name: testTitle}).length).toBe(0);
  })

  it('should display edit-mode widget actions, when edit mode is on', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          editMode: true
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.queryAllByRole('button', {name: /widget settings/i}).length).toBe(1);
    expect(screen.queryAllByRole('button', {name: /delete widget/i}).length).toBe(1);
  })

  it('should not display edit-mode widget actions, when edit mode is off', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          editMode: false
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.queryAllByRole('button', {name: /widget settings/i}).length).toBe(0);
    expect(screen.queryAllByRole('button', {name: /delete widget/i}).length).toBe(0);
  })

  it('should display the "maximize" widget action, when the maximizeAction prop is set, the widget type supports the maximize action and the edit mode is off', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA()
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent,
              maximizable: true
            }),
          }
        },
        ui: {
          editMode: false
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
      maximizeAction: fixtureActionBarItemB()
    });

    expect(screen.queryAllByRole('button').length).toBe(2);
  })

  it('should swap the "maximize" widget action without recreating the widget API, when the maximizeAction prop changes', async () => {
    const { getWidgetApiUseCase, rerenderWithMaximizeAction } = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA()
                    ]);
                  }, [widgetApi])
                  return <></>;
                }
              } as WidgetReactComponent,
              maximizable: true
            }),
          }
        },
        ui: {
          editMode: false
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
      maximizeAction: fixtureActionBarItemB()
    });
    expect(screen.getByRole('button', { name: 'title B' })).toBeInTheDocument();

    rerenderWithMaximizeAction(fixtureActionBarItemC());

    expect(screen.getByRole('button', { name: 'title C' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'title B' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'title A' })).toBeInTheDocument();
    expect(getWidgetApiUseCase).toHaveBeenCalledTimes(1);
  })

  it('should not display the "maximize" widget action, when the maximizeAction prop is not set', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA()
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent,
              maximizable: true
            }),
          }
        },
        ui: {
          editMode: false
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
      maximizeAction: undefined
    });

    expect(screen.queryAllByRole('button').length).toBe(1);
  })

  it('should not display the "maximize" widget action, when the widget type does not support the maximize action', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA()
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent,
              maximizable: false
            }),
          }
        },
        ui: {
          editMode: false
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
      maximizeAction: fixtureActionBarItemB()
    });

    expect(screen.queryAllByRole('button').length).toBe(1);
  })

  it('should not display the "maximize" widget action, when the edit mode is on', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(() => {
                    widgetApi.updateActionBar([
                      fixtureActionBarItemA()
                    ]);
                  }, [])
                  return <></>;
                }
              } as WidgetReactComponent,
              maximizable: true
            }),
          }
        },
        ui: {
          editMode: true
        }
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
      maximizeAction: fixtureActionBarItemB()
    });

    expect(screen.queryAllByRole('button').length).not.toBe(1);
  })

  it('should call the open widget settings usecase with right params, when clicking the Widget Settings button', async () => {
    const {openWidgetSettingsUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          editMode: true
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1,
      }),
      env: fixtureWidgetEnvAreaShelf()
    });

    const elButton = screen.getByRole('button', {name: /widget settings/i});
    fireEvent.click(elButton);

    expect(openWidgetSettingsUseCase).toHaveBeenCalledTimes(1);
    expect(openWidgetSettingsUseCase).toHaveBeenCalledWith(widgetId, expect.objectContaining<WidgetEnvAreaShelf>({
      area: 'shelf'
    }))
  })

  it('should call the delete widget usecase with right params, when clicking the Delete Widget button', async () => {
    const env = fixtureWidgetEnvAreaShelf();
    const {deleteWidgetUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
            }),
          }
        },
        ui: {
          editMode: true
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1,
      }),
      env
    });

    const elButton = screen.getByRole('button', {name: /delete widget/i});
    fireEvent.click(elButton);

    expect(deleteWidgetUseCase).toHaveBeenCalledTimes(1);
    expect(deleteWidgetUseCase).toHaveBeenCalledWith(widgetId, env);
  })

  it('should include Widget Settings and Delete Widget in the More Actions menu (reachable when the bar is too small)', async () => {
    const env = fixtureWidgetEnvAreaShelf();
    const { showContextMenuUseCase } = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({ id: widgetTypeId1 }),
          }
        },
        ui: {
          editMode: true
        }
      }),
      widget: fixtureWidgetA({ id: widgetId, type: widgetTypeId1 }),
      env
    });

    fireEvent.click(screen.getByRole('button', { name: /more actions/i }));

    expect(showContextMenuUseCase).toHaveBeenCalledTimes(1);
    const items = showContextMenuUseCase.mock.calls[0][0] as Array<{ label?: string }>;
    const labels = items.map(i => i.label).filter(Boolean);
    expect(labels).toEqual(expect.arrayContaining(['Widget Settings', 'Copy Widget', 'Delete Widget']));
  })

  it('should disable Widget Settings but keep Delete Widget, if the widget has an unexisting type', async () => {
    const { showContextMenuUseCase } = await setup({
      appState: fixtureAppState({ entities: { widgetTypes: {} }, ui: { editMode: true } }),
      widget: fixtureWidgetA({ id: widgetId, type: 'NO-SUCH-TYPE' }),
      env: fixtureWidgetEnvAreaShelf()
    });

    expect(screen.getByRole('button', { name: /widget settings/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /delete widget/i })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
    const items = showContextMenuUseCase.mock.calls[0][0] as Array<{ label?: string; enabled?: boolean }>;
    expect(items.find(i => i.label === 'Widget Settings')?.enabled).toBe(false);
  })

  it('should display a warning and nothing else, if the widget has an unexisting type', async () => {
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId1}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        type: 'UNKNOWN-TYPE'
      }),
    });

    expect(screen.getByText('Unknown widget type')).toBeInTheDocument()
    expect(screen.getByText(/Turn on Edit Mode to delete it/)).toBeInTheDocument();

    expect(screen.queryByTestId(testId1)).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  })

  it.each(['markdown-editor', 'pomodoro', 'stopwatch'])('should allow deleting a removed %s widget in edit mode', async (type) => {
    const env = fixtureWidgetEnvAreaShelf();
    const { deleteWidgetUseCase } = await setup({
      appState: fixtureAppState({ entities: { widgetTypes: {} }, ui: { editMode: true } }),
      widget: fixtureWidgetA({ id: widgetId, type }),
      env,
    });

    expect(screen.getByText('Unknown widget type')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /delete widget/i }));

    expect(deleteWidgetUseCase).toHaveBeenCalledWith(widgetId, env);
  });

  it('should have access to own id', async () => {
    const testWidgetId = 'TEST-WIDGET-ID';
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({id}) => <>{id}</>
              } as WidgetReactComponent
            }),
          }
        }
      }),

      widget: fixtureWidgetA({
        id: testWidgetId,
        type: widgetTypeId1,
      }),
    });

    expect(screen.getByText(testWidgetId)).toBeInTheDocument();
  })

  it('should have access to the widget environment data', async () => {
    const testEnvProjectId = 'TEST-ENV-PROJECT-ID';
    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({env}) => <>{(env as WidgetEnvAreaWorkflow).projectId}</>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      env: fixtureWidgetEnvAreaWorkflow({
        projectId: testEnvProjectId
      }),
      widget: fixtureWidgetA({
        type: widgetTypeId1,
      }),
    });

    expect(screen.getByText(testEnvProjectId)).toBeInTheDocument();
  })

  it('should offer Move and Resize in edit mode for a workflow widget, one grid cell per step', async () => {
    const env = fixtureWidgetEnvAreaWorkflow({ workflowId: 'WF' });
    const { showContextMenuUseCase, nudgeLayoutItemUseCase } = await setup({
      appState: fixtureAppState({
        entities: { widgetTypes: { ...fixtureWidgetTypeAInColl({ id: widgetTypeId1 }) } },
        ui: { editMode: true }
      }),
      env,
      widget: fixtureWidgetA({ id: widgetId, type: widgetTypeId1 }),
    });

    fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
    const items = showContextMenuUseCase.mock.calls.at(-1)?.[0] as { label?: string; submenu?: { label?: string; doAction?: () => Promise<void> }[] }[];
    await items.find(item => item.label === 'Move')!.submenu!.find(item => item.label === 'Left')!.doAction!();
    await items.find(item => item.label === 'Resize')!.submenu!.find(item => item.label === 'Taller')!.doAction!();

    expect(nudgeLayoutItemUseCase).toHaveBeenNthCalledWith(1, 'WF', widgetId, { x: -1 });
    expect(nudgeLayoutItemUseCase).toHaveBeenNthCalledWith(2, 'WF', widgetId, { h: 1 });
  })

  it('should offer no Move or Resize for a shelf widget', async () => {
    const { showContextMenuUseCase } = await setup({
      appState: fixtureAppState({
        entities: { widgetTypes: { ...fixtureWidgetTypeAInColl({ id: widgetTypeId1 }) } },
        ui: { editMode: true }
      }),
      widget: fixtureWidgetA({ id: widgetId, type: widgetTypeId1 }),
    });

    fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
    const items = showContextMenuUseCase.mock.calls.at(-1)?.[0] as { label?: string }[];
    expect(items.map(item => item.label)).not.toContain('Move');
  })

  it('should have access to the current settings state', async () => {
    const someValue = 'SOME VALUE';

    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({settings}) => <>{settings.prop}</>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1,
        settings: {
          prop: someValue
        }
      }),
    });

    expect(screen.getByText(someValue)).toBeInTheDocument();
  })

  it('should have access to the shared app state, required by the widget type', async () => {
    const testRequiresState: SharedStateSliceName[] = ['apps'];
    const testApp = fixtureAppA();
    const testAppIds = [testApp.id];

    await setup({
      appState: fixtureAppState({
        entities: {
          apps: {
            [testApp.id]: testApp
          },
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({sharedState}) => <>{sharedState.apps.appIds[0]} {sharedState.apps.apps[testApp.id]?.settings.name}</>
              } as WidgetReactComponent,
              requiresState: testRequiresState
            }),
          }
        },
        ui: {
          apps: fixtureApps({
            appIds: testAppIds
          })
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1,
      }),
    });

    expect(screen.getByText(`${testAppIds[0]} ${testApp.settings.name}`)).toBeInTheDocument();
  })

  it('should call getWidgetApiUseCase with right params and give access to the returned value as widgetApi prop in Comp', async () => {
    const testRequiresApi: WidgetApiModuleName[] = ['clipboard'];
    const getWidgetApiUseCaseRes = 'USECASE RES';
    const getWidgetApiUseCase = jest.fn(() => getWidgetApiUseCaseRes);

    await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => <>{widgetApi}</>
              } as WidgetReactComponent,
              requiresApi: testRequiresApi
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
      mocks: {
        getWidgetApiUseCase
      }
    });

    expect(getWidgetApiUseCase).toHaveBeenCalledTimes(1);
    expect(getWidgetApiUseCase).toHaveBeenCalledWith({
      widgetId,
      dataScope: 'app',
      isPreview: false,
      handlers: {
        updateActionBar: expect.any(Function),
        setHeaderTabs: expect.any(Function),
        setContextMenuFactory: expect.any(Function),
        exposeApi: expect.any(Function),
        setDynamicTitle: expect.any(Function),
        setUnread: expect.any(Function),
        logActivity: expect.any(Function),
      }
    }, testRequiresApi);
    expect(screen.queryByText(getWidgetApiUseCaseRes)).toBeInTheDocument();
  })

  it('should call showWidgetContextMenuUseCase with undefined contextMenuFactory, when the widget did not set the factory and a context menu is called', async () => {
    const {showWidgetContextMenuUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId1}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
    });

    fireEvent.contextMenu(screen.getByTestId(testId1));

    expect(showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    expect(showWidgetContextMenuUseCase).toHaveBeenCalledWith(widgetId, undefined, '', undefined);
  })

  it('should call showWidgetContextMenuUseCase with a contextMenuFactory set by the widget, when a context menu is called', async () => {
    const contextMenuFactory = () => [];
    const {showWidgetContextMenuUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: ({widgetApi}) => {
                  useEffect(()=>{
                    widgetApi.setContextMenuFactory(contextMenuFactory)
                  }, [])
                  return <div data-testid={testId1}></div>
                }
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
    });

    fireEvent.contextMenu(screen.getByTestId(testId1));

    expect(showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    expect(showWidgetContextMenuUseCase).toHaveBeenCalledWith(widgetId, contextMenuFactory, '', undefined);
  })

  it('should call showWidgetContextMenuUseCase with contextId==="", when a context menu is called and no Comp elements have a data-widget-context attribute', async () => {
    const {showWidgetContextMenuUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId1}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
    });

    fireEvent.contextMenu(screen.getByTestId(testId1));

    expect(showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    expect(showWidgetContextMenuUseCase).toHaveBeenCalledWith(widgetId, undefined, '', undefined);
  })

  it('should call showWidgetContextMenuUseCase with contextId specified by "data-widget-context" attribute of an element where a context menu is called', async () => {
    const contextId = 'context-id';
    const {showWidgetContextMenuUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId1} data-widget-context={contextId}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
    });

    fireEvent.contextMenu(screen.getByTestId(testId1));

    expect(showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    expect(showWidgetContextMenuUseCase).toHaveBeenCalledWith(widgetId, undefined, contextId, undefined);
  })

  it('should call showWidgetContextMenuUseCase with contextId specified by "data-widget-context" attribute of a parent element, if an element where a context menu is called does not have it', async () => {
    const contextId = 'context-id';
    const {showWidgetContextMenuUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-widget-context={contextId}><div><div data-testid={testId1}></div></div></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
    });

    fireEvent.contextMenu(screen.getByTestId(testId1));

    expect(showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    expect(showWidgetContextMenuUseCase).toHaveBeenCalledWith(widgetId, undefined, contextId, undefined);
  })

  it('should call showWidgetContextMenuUseCase with contextData specified in Event object, when the widget fires a custom contextmenu event with `contextData` property', async () => {
    const testContextData = { data: 'test'};
    const {showWidgetContextMenuUseCase} = await setup({
      appState: fixtureAppState({
        entities: {
          widgetTypes: {
            ...fixtureWidgetTypeAInColl({
              id: widgetTypeId1,
              widgetComp: {
                type: 'react',
                Comp: () => <div data-testid={testId1}></div>
              } as WidgetReactComponent<{prop: string}>
            }),
          }
        }
      }),
      widget: fixtureWidgetA({
        id: widgetId,
        type: widgetTypeId1
      }),
    });

    const evt = new MouseEvent('contextmenu', {bubbles: true}) as ContextMenuEvent;
    evt.contextData = testContextData;
    fireEvent(screen.getByTestId(testId1), evt);

    expect(showWidgetContextMenuUseCase).toHaveBeenCalledTimes(1);
    expect(showWidgetContextMenuUseCase).toHaveBeenCalledWith(widgetId, undefined, '', testContextData);
  })

})
