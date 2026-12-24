/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MenuItem } from '@common/base/menu';
import { AppMenuProvider } from '@/application/interfaces/appMenuProvider';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { createInitAppMenuUseCase } from '@/application/useCases/appMenu/initAppMenu';
import { AppState } from '@/base/state/app';
import { ProcessInfo } from '@common/base/process';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { mockShellProvider } from '@tests/infra/mocks/shellProvider';
import { fixtureProcessInfoLinux, fixtureProcessInfoMac } from '@testscommon/base/fixtures/process'

async function setup(initState: AppState, opts?: {
  processInfo?: ProcessInfo
}) {
  const [appStore] = await fixtureAppStore(initState);
  const appMenuProviderMock: AppMenuProvider = {
    setMenu: jest.fn(),
    setAutoHide: jest.fn(),
    popup: jest.fn(),
    setTitleBarColors: jest.fn(),
  }
  const processProviderMock: ProcessProvider = {
    getProcessInfo: () => opts?.processInfo || fixtureProcessInfoLinux()
  }
  const shellProviderMock = mockShellProvider({
    openExternal: jest.fn()
  })
  const toggleEditModeUseCase = jest.fn();
  const toggleMenuBarUseCase = jest.fn();
  const toggleTopBarUseCase = jest.fn();
  const toggleUiThemeUseCase = jest.fn();
  const setProjectSwitcherPositionUseCase = jest.fn();
  const setEditTogglePositionUseCase = jest.fn();
  const openApplicationSettingsUseCase = jest.fn();
  const openAnalyticsUseCase = jest.fn();
  const openAboutUseCase = jest.fn();
  const openAppManagerUseCase = jest.fn();
  const openProjectManagerUseCase = jest.fn();
  const switchWorkflowByOffsetUseCase = jest.fn();
  const switchWorkflowByIndexUseCase = jest.fn();
  const switchProjectByOffsetUseCase = jest.fn();
  const openTitleBarMenu = jest.fn();
  const appDataBackupProvider = { backUp: jest.fn(async () => undefined), restore: jest.fn(async () => undefined) };
  const flushAppData = jest.fn();
  const initAppMenuUseCase = createInitAppMenuUseCase({
    appStore,
    appMenu: appMenuProviderMock,
    processProvider: processProviderMock,
    shellProvider: shellProviderMock,
    appDataBackupProvider,
    flushAppData,
    toggleEditModeUseCase,
    toggleMenuBarUseCase,
    toggleTopBarUseCase,
    toggleUiThemeUseCase,
    setProjectSwitcherPositionUseCase,
    setEditTogglePositionUseCase,
    openApplicationSettingsUseCase,
    openAnalyticsUseCase,
    openAboutUseCase,
    openAppManagerUseCase,
    openProjectManagerUseCase,
    switchWorkflowByOffsetUseCase,
    switchWorkflowByIndexUseCase,
    switchProjectByOffsetUseCase,
    openTitleBarMenu,
  });
  return {
    appStore,
    appMenuProviderMock,
    shellProviderMock,
    initAppMenuUseCase,
    toggleEditModeUseCase,
    toggleMenuBarUseCase,
    toggleTopBarUseCase,
    toggleUiThemeUseCase,
    setProjectSwitcherPositionUseCase,
    openAboutUseCase,
    switchWorkflowByOffsetUseCase,
    switchWorkflowByIndexUseCase,
    switchProjectByOffsetUseCase,
    openTitleBarMenu,
    appDataBackupProvider,
    flushAppData,
  }
}

function itemsByAccelerator(appMenu: AppMenuProvider) {
  const flatten = (items: ReadonlyArray<MenuItem>): MenuItem[] => items.flatMap(i => [i, ...flatten(i.submenu ?? [])]);
  const items = flatten((appMenu.setMenu as jest.Mock).mock.calls[0][0]).filter(i => i.accelerator);
  return new Map(items.map(i => [i.accelerator, i]));
}

describe('initAppMenuUseCase()', () => {
  it('should call appMenu\'s setAutoHide() right after call', async () => {
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
    } = await setup(fixtureAppState({}))

    initAppMenuUseCase();

    expect(appMenuProviderMock.setAutoHide).toHaveBeenCalledTimes(1);
  });

  it('should subscribe to state changes and call appMenu\'s setAutoHide() with right params, when the menuBar state value changes', async () => {
    const state = fixtureAppState({ ui: { menuBar: false } })
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        menuBar: true
      }
    })

    expect(appMenuProviderMock.setAutoHide).toHaveBeenCalledTimes(2);
    expect(appMenuProviderMock.setAutoHide).toHaveBeenNthCalledWith(2, false);

    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        menuBar: false
      }
    })

    expect(appMenuProviderMock.setAutoHide).toHaveBeenNthCalledWith(3, true);
  });

  it('should not call appMenu\'s setAutoHide(), when non menuBar state changes', async () => {
    const state = fixtureAppState({ ui: { editMode: false } })
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        editMode: true
      }
    })

    expect(appMenuProviderMock.setAutoHide).toHaveBeenCalledTimes(1);
  });

  it('should not call appMenu\'s setAutoHide(), when the new state has isLoading=true', async () => {
    const state = fixtureAppState({ ui: { menuBar: true } });
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({ ...state, isLoading: true, ui: { ...state.ui, menuBar: false } })

    expect(appMenuProviderMock.setAutoHide).toHaveBeenCalledTimes(1);
  });

  it('should call appMenu\'s setAutoHide(), when the new state has isLoading=undefined', async () => {
    const { isLoading: _, ...state } = fixtureAppState({ ui: { menuBar: true } });
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({ ...state, ui: { ...state.ui, menuBar: false } })

    expect(appMenuProviderMock.setAutoHide).toHaveBeenCalledTimes(2);
  });

  it('should call appMenu\'s setMenu() right after call', async () => {
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
    } = await setup(fixtureAppState({}))

    initAppMenuUseCase();

    expect(appMenuProviderMock.setMenu).toHaveBeenCalledTimes(1);
  });

  it('should subscribe to state changes and call appMenu\'s setMenu(), when the new state has changes the app menu depends on', async () => {
    const state = fixtureAppState({ ui: { editMode: false } })
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        editMode: true
      }
    })

    expect(appMenuProviderMock.setMenu).toHaveBeenCalledTimes(2);
  });

  it('should not call appMenu\'s setMenu(), when the new state does not have changes the app menu depends on', async () => {
    const state = fixtureAppState({ ui: { editMode: false } })
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({
      ...state,
    })

    expect(appMenuProviderMock.setMenu).toHaveBeenCalledTimes(1);
  });

  it('should not call appMenu\'s setMenu(), when the new state has isLoading=true', async () => {
    const state = fixtureAppState({ ui: { editMode: true } });
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({ ...state, isLoading: true, ui: { ...state.ui, editMode: false } })

    expect(appMenuProviderMock.setMenu).toHaveBeenCalledTimes(1);
  });

  it('should call appMenu\'s setMenu(), when the new state has isLoading=undefined', async () => {
    const { isLoading: _, ...state } = fixtureAppState({ ui: { editMode: true } });
    const {
      initAppMenuUseCase,
      appMenuProviderMock,
      appStore
    } = await setup(state)

    initAppMenuUseCase();

    appStore.set({ ...state, ui: { ...state.ui, editMode: false } })

    expect(appMenuProviderMock.setMenu).toHaveBeenCalledTimes(2);
  });

  it('File menu Back Up Data writes the pending data first, then asks main to back up; Restore Data asks main to restore', async () => {
    const { initAppMenuUseCase, appMenuProviderMock, appDataBackupProvider, flushAppData } = await setup(fixtureAppState({}));
    initAppMenuUseCase();

    const menus = (appMenuProviderMock.setMenu as jest.Mock).mock.calls[0][0] as MenuItem[];
    const file = menus.find(m => m.label === '&File')!.submenu!;
    const backUp = file.find(i => i.label === 'Back Up Data…')!;
    const restore = file.find(i => i.label === 'Restore Data…')!;
    expect(file.map(i => i.label)).toEqual(expect.arrayContaining(['Open Data Folder', 'Back Up Data…', 'Restore Data…']));

    await backUp.doAction!();
    expect(flushAppData.mock.invocationCallOrder[0]).toBeLessThan(appDataBackupProvider.backUp.mock.invocationCallOrder[0]);
    await restore.doAction!();
    expect(appDataBackupProvider.restore).toHaveBeenCalledTimes(1);
  });

  it('Help menu starts with AceDeck Releases, which opens the releases page of this app', async () => {
    const { initAppMenuUseCase, appMenuProviderMock, shellProviderMock } = await setup(fixtureAppState({}));
    initAppMenuUseCase();

    const menus = (appMenuProviderMock.setMenu as jest.Mock).mock.calls[0][0] as MenuItem[];
    const help = menus.find(m => m.label === '&Help')!.submenu!;
    expect(help[0].label).toBe('AceDeck Releases');
    expect(help[1].type).toBe('separator');
    await help[0].doAction!();
    expect(shellProviderMock.openExternal).toHaveBeenCalledWith('https://github.com/w1010k/FreeterBySwh/releases');
  });

  it('puts the top-level menu names in the state, for the app\'s own menu bar', async () => {
    const { initAppMenuUseCase, appStore } = await setup(fixtureAppState({}));
    initAppMenuUseCase();

    expect(appStore.get().ui.appMenuLabels).toEqual(['&File', '&Edit', '&View', '&Help']);
  });

  it('View > Appearance switches the light/dark theme with CmdOrCtrl+Shift+L', async () => {
    const { initAppMenuUseCase, appMenuProviderMock, toggleUiThemeUseCase } = await setup(fixtureAppState({}));
    initAppMenuUseCase();

    const menus = (appMenuProviderMock.setMenu as jest.Mock).mock.calls[0][0] as MenuItem[];
    const appearance = menus.find(m => m.label === '&View')!.submenu!.find(i => i.label === 'Appearance')!.submenu!;
    const item = appearance.find(i => i.label === 'Switch Light/Dark Theme')!;
    expect(item.accelerator).toBe('CmdOrCtrl+Shift+L');

    await item.doAction!();
    expect(toggleUiThemeUseCase).toHaveBeenCalledTimes(1);
  });

  it('switches workflows with Ctrl+Tab on every OS (Cmd+Tab is the macOS app switcher) and with CmdOrCtrl+1-9, and projects with CmdOrCtrl+Shift+[ ]', async () => {
    const {
      initAppMenuUseCase, appMenuProviderMock, switchWorkflowByOffsetUseCase, switchWorkflowByIndexUseCase, switchProjectByOffsetUseCase
    } = await setup(fixtureAppState({}), { processInfo: fixtureProcessInfoMac({ hasAppTitleBar: false }) });
    initAppMenuUseCase();
    const items = itemsByAccelerator(appMenuProviderMock);

    for (const accelerator of ['Ctrl+Tab', 'Ctrl+Shift+Tab', 'CmdOrCtrl+1', 'CmdOrCtrl+9', 'CmdOrCtrl+Shift+]', 'CmdOrCtrl+Shift+[']) {
      await items.get(accelerator)!.doAction!();
    }
    expect(switchWorkflowByOffsetUseCase.mock.calls).toEqual([[1], [-1]]);
    expect(switchWorkflowByIndexUseCase.mock.calls).toEqual([[0], [8]]);
    expect(switchProjectByOffsetUseCase.mock.calls).toEqual([[1], [-1]]);
    expect(items.has('Alt+F')).toBe(false);
  });

  it('leaves the main screen as it is while a modal screen is open', async () => {
    const base = fixtureAppState({});
    const sut = await setup({ ...base, ui: { ...base.ui, modalScreens: { ...base.ui.modalScreens, order: ['applicationSettings'] } } });
    sut.initAppMenuUseCase();
    const items = itemsByAccelerator(sut.appMenuProviderMock);

    for (const accelerator of ['CmdOrCtrl+E', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'CmdOrCtrl+1', 'CmdOrCtrl+Shift+]', 'CmdOrCtrl+Shift+[']) {
      await items.get(accelerator)!.doAction!();
    }
    expect(sut.toggleEditModeUseCase).not.toHaveBeenCalled();
    expect(sut.switchWorkflowByOffsetUseCase).not.toHaveBeenCalled();
    expect(sut.switchWorkflowByIndexUseCase).not.toHaveBeenCalled();
    expect(sut.switchProjectByOffsetUseCase).not.toHaveBeenCalled();
  });

  it('opens the title bar menus with hidden Alt+letter items, for keys a webview page did not use', async () => {
    const { initAppMenuUseCase, appMenuProviderMock, openTitleBarMenu } = await setup(fixtureAppState({}));
    initAppMenuUseCase();
    const items = itemsByAccelerator(appMenuProviderMock);

    for (const accelerator of ['Alt+F', 'Alt+E', 'Alt+V', 'Alt+H']) {
      expect(items.get(accelerator)!.visible).toBe(false);
      await items.get(accelerator)!.doAction!();
    }
    expect(openTitleBarMenu.mock.calls).toEqual([[0], [1], [2], [3]]);
  });
})
