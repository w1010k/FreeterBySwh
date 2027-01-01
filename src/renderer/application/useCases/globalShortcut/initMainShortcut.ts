/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { GetMainHotkeyOptionsUseCase } from '@/application/useCases/applicationSettings/getMainHotkeyOptions';
import { GlobalShortcutProvider } from '@/application/interfaces/globalShortcutProvider';

type Deps = {
  appStore: AppStore;
  globalShortcut: GlobalShortcutProvider;
  dialogProvider: DialogProvider;
  processProvider: ProcessProvider;
  getMainHotkeyOptionsUseCase: GetMainHotkeyOptionsUseCase;
}

export function createInitMainShortcutUseCase({
  appStore,
  globalShortcut,
  dialogProvider,
  processProvider,
  getMainHotkeyOptionsUseCase,
}: Deps) {
  const captionOf = (hotkey: string) => getMainHotkeyOptionsUseCase().find(({ value }) => value === hotkey)?.caption ?? hotkey;

  const initMainShortcutUseCase = () => {
    let isStartup = true;
    /** The subscription runs at once, inside `set`: this keeps the save that restores the setting from registering again. */
    let isRestoring = false;
    let setting = '';
    let isSettingOn = false;

    /**
     * A failure at the start keeps the setting, since it may work the next time, and says nothing in a repo run, which
     * always fails beside the installed app. A failure of a new value brings back the one before, which main still
     * holds.
     */
    const apply = async (hotkey: string) => {
      const atStartup = isStartup;
      isStartup = false;
      const isOn = await globalShortcut.setMainShortcut(hotkey);
      if (isOn || atStartup) {
        setting = hotkey;
        isSettingOn = isOn;
      }
      if (isOn) {
        return;
      }
      const failed = `Could not turn on the hotkey ${captionOf(hotkey)}. Another app may already use it.`;
      if (atStartup) {
        if (!processProvider.getProcessInfo().isDevMode) {
          await dialogProvider.showMessageBox({ type: 'warning', message: `${failed} Choose another one, or Disable Hotkey, in Settings.` });
        }
        return;
      }
      const state = appStore.get();
      if (state.ui.appConfig.mainHotkey === hotkey) {
        isRestoring = true;
        appStore.set({ ...state, ui: { ...state.ui, appConfig: { ...state.ui.appConfig, mainHotkey: setting } } });
        isRestoring = false;
      }
      let now = `The hotkey is still ${captionOf(setting)}.`;
      if (setting === '') {
        now = 'The hotkey is off. Choose another one in Settings.';
      } else if (!isSettingOn) {
        now = `The setting is back to ${captionOf(setting)}, which does not work now either. Choose another one in Settings.`;
      }
      await dialogProvider.showMessageBox({ type: 'warning', message: `${failed} ${now}` });
    };

    appStore.subscribe(state => ({
      isLoading: state.isLoading,
      mainHotkey: state.ui.appConfig.mainHotkey,
    }), ({
      isLoading,
      mainHotkey,
    }) => {
      if (!isLoading && !isRestoring) {
        apply(mainHotkey).catch(err => console.error('Could not set the hotkey.', err));
      }
    }, { fireImmediately: true });
  }

  return initMainShortcutUseCase;
}

export type InitMainShortcutUseCase = ReturnType<typeof createInitMainShortcutUseCase>;
