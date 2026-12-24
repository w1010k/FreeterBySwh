/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { GlobalShortcutProvider } from '@/application/interfaces/globalShortcutProvider';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { MessageBoxConfig } from '@common/base/dialog';
import { fixtureProcessInfoLinux } from '@testscommon/base/fixtures/process';
import { createInitMainShortcutUseCase } from '@/application/useCases/globalShortcut/initMainShortcut';
import { AppState } from '@/base/state/app';
import { fixtureAppConfig } from '@tests/base/fixtures/appConfig';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

async function setup(initState: AppState, opts: { works?: (accelerator: string) => boolean; isDevMode?: boolean } = {}) {
  const [appStore] = await fixtureAppStore(initState);
  const globalShortcutProviderMock: GlobalShortcutProvider = {
    setMainShortcut: jest.fn(async accelerator => opts.works?.(accelerator) ?? true)
  }
  const showMessageBox = jest.fn(async (_config: MessageBoxConfig) => ({ response: 0, checkboxChecked: false }));
  const toggleEditModeUseCase = jest.fn();
  const toggleMenuBarUseCase = jest.fn();
  const initMainShortcutUseCase = createInitMainShortcutUseCase({
    appStore,
    globalShortcut: globalShortcutProviderMock,
    dialogProvider: { showMessageBox } as unknown as DialogProvider,
    processProvider: { getProcessInfo: () => fixtureProcessInfoLinux({ isDevMode: opts.isDevMode ?? false }) },
    getMainHotkeyOptionsUseCase: () => [{ caption: 'Alt+Ctrl+F', value: 'Alt+CmdOrCtrl+F' }]
  });
  return {
    appStore,
    globalShortcutProviderMock,
    showMessageBox,
    initMainShortcutUseCase,
    toggleEditModeUseCase,
    toggleMenuBarUseCase
  }
}

describe('initMainShortcutUseCase()', () => {
  it('should call mainShortcut\'s setMainShortcut() right after call', async () => {
    const {
      initMainShortcutUseCase,
      globalShortcutProviderMock,
    } = await setup(fixtureAppState({}))

    initMainShortcutUseCase();

    expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenCalledTimes(1);
  });

  it('should subscribe to state changes and call mainShortcut\'s setMainShortcut() with right params, when the mainHotkey state value changes', async () => {
    const accelerator = 'Accelerator';
    const state = fixtureAppState({ ui: { appConfig: fixtureAppConfig({ mainHotkey: '' }) } })
    const {
      initMainShortcutUseCase,
      globalShortcutProviderMock,
      appStore
    } = await setup(state)

    initMainShortcutUseCase();

    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        appConfig: {
          ...state.ui.appConfig,
          mainHotkey: accelerator
        }
      }
    })

    expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenCalledTimes(2);
    expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenNthCalledWith(2, accelerator);
  });

  it('should not call mainShortcut\'s setMainShortcut(), when non mainHotkey state changes', async () => {
    const state = fixtureAppState({ ui: { editMode: false } })
    const {
      initMainShortcutUseCase,
      globalShortcutProviderMock,
      appStore
    } = await setup(state)

    initMainShortcutUseCase();

    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        editMode: true
      }
    })

    expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenCalledTimes(1);
  });

  it('should not call mainShortcut\'s setMainShortcut(), when the new state has isLoading=true', async () => {
    const state = fixtureAppState({ ui: { appConfig: fixtureAppConfig({ mainHotkey: '' }) } });
    const {
      initMainShortcutUseCase,
      globalShortcutProviderMock,
      appStore
    } = await setup(state)

    initMainShortcutUseCase();

    appStore.set({ ...state, isLoading: true, ui: { ...state.ui, appConfig: { ...state.ui.appConfig, mainHotkey: 'accelerator' } } })

    expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenCalledTimes(1);
  });

  it('should call mainShortcut\'s setMainShortcut(), when the new state has isLoading=undefined', async () => {
    const { isLoading: _, ...state } = fixtureAppState({ ui: { appConfig: fixtureAppConfig({ mainHotkey: '' }) } });
    const {
      initMainShortcutUseCase,
      globalShortcutProviderMock,
      appStore
    } = await setup(state)

    initMainShortcutUseCase();

    appStore.set({ ...state, ui: { ...state.ui, appConfig: { ...state.ui.appConfig, mainHotkey: 'accelerator' } } })

    expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenCalledTimes(2);
  });

  describe('when the hotkey cannot be registered', () => {
    const stateWith = (mainHotkey: string) => fixtureAppState({ ui: { appConfig: fixtureAppConfig({ mainHotkey }) } });
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const change = (appStore: Awaited<ReturnType<typeof setup>>['appStore'], mainHotkey: string) => {
      const state = appStore.get();
      appStore.set({ ...state, ui: { ...state.ui, appConfig: { ...state.ui.appConfig, mainHotkey } } });
    };

    it('says so at startup and leaves the setting', async () => {
      const { appStore, initMainShortcutUseCase, showMessageBox } = await setup(stateWith('Alt+CmdOrCtrl+F'), { works: () => false });
      initMainShortcutUseCase();
      await settle();

      expect(showMessageBox).toHaveBeenCalledTimes(1);
      expect(showMessageBox.mock.calls[0][0].message).toMatch(/hotkey Alt\+Ctrl\+F\. .*Settings/);
      expect(appStore.get().ui.appConfig.mainHotkey).toBe('Alt+CmdOrCtrl+F');
    });

    it('stays quiet at startup in dev mode, where the installed app often holds the hotkey', async () => {
      const { initMainShortcutUseCase, showMessageBox } = await setup(stateWith('A'), { works: () => false, isDevMode: true });
      initMainShortcutUseCase();
      await settle();
      expect(showMessageBox).not.toHaveBeenCalled();
    });

    it('puts the setting back to the hotkey that still works after a change', async () => {
      const { appStore, initMainShortcutUseCase, showMessageBox } = await setup(stateWith('Alt+CmdOrCtrl+F'), { works: a => a !== 'B' });
      initMainShortcutUseCase();
      await settle();
      change(appStore, 'B');
      await settle();

      expect(appStore.get().ui.appConfig.mainHotkey).toBe('Alt+CmdOrCtrl+F');
      expect(showMessageBox).toHaveBeenCalledTimes(1);
      expect(showMessageBox.mock.calls[0][0].message).toContain('The hotkey is still Alt+Ctrl+F.');
    });

    it('keeps the saved hotkey that failed at startup when another one fails too, so it can work at the next start', async () => {
      const { appStore, globalShortcutProviderMock, initMainShortcutUseCase, showMessageBox } = await setup(stateWith('Alt+CmdOrCtrl+F'), { works: () => false });
      initMainShortcutUseCase();
      await settle();
      change(appStore, 'B');
      await settle();

      expect(appStore.get().ui.appConfig.mainHotkey).toBe('Alt+CmdOrCtrl+F');
      expect(showMessageBox).toHaveBeenCalledTimes(2);
      expect(showMessageBox.mock.calls[1][0].message).toContain('back to Alt+Ctrl+F, which does not work now either');
      expect(globalShortcutProviderMock.setMainShortcut).toHaveBeenCalledTimes(2);
    });

    it('leaves the hotkey off when the one chosen instead does not work', async () => {
      const { appStore, initMainShortcutUseCase, showMessageBox } = await setup(stateWith(''), { works: a => a === '' });
      initMainShortcutUseCase();
      await settle();
      change(appStore, 'B');
      await settle();

      expect(appStore.get().ui.appConfig.mainHotkey).toBe('');
      expect(showMessageBox.mock.calls[0][0].message).toContain('The hotkey is off.');
    });
  });
})
