/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { globalShortcut } from 'electron';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { GlobalShortcutProvider } from '@/application/interfaces/globalShortcutProvider';

/** Electron throws on a string it cannot read: that is a failure too. */
function register(accelerator: string, windowTarget: BrowserWindow): boolean {
  try {
    return globalShortcut.register(accelerator, () => {
      if (!windowTarget.isFocused() || !windowTarget.isVisible()) {
        windowTarget.show();
      } else {
        windowTarget.hide();
      }
    });
  } catch {
    return false;
  }
}

export function createGlobalShortcutProvider(): GlobalShortcutProvider {
  let curMainAccelerator: string = '';
  return {
    setMainShortcut: async (accelerator, windowTarget) => {
      if (accelerator === curMainAccelerator) {
        return true;
      }
      if (accelerator !== '' && !register(accelerator, windowTarget)) {
        return false;
      }
      if (curMainAccelerator !== '') {
        globalShortcut.unregister(curMainAccelerator);
      }
      curMainAccelerator = accelerator;
      return true;
    },
    destroy: () => {
      globalShortcut.unregisterAll();
    }
  }
}
