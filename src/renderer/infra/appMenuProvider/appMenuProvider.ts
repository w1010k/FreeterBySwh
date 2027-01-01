/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcClickAppMenuActionArgs, IpcPopupAppMenuArgs, IpcPopupAppMenuRes, IpcSetAppMenuArgs, IpcSetAppMenuAutoHideArgs, IpcSetAppMenuAutoHideRes, IpcSetAppMenuRes,
  IpcSetTitleBarColorsArgs, IpcSetTitleBarColorsRes, ipcClickAppMenuActionChannel, ipcPopupAppMenuChannel, ipcSetAppMenuAutoHideChannel, ipcSetAppMenuChannel,
  ipcSetTitleBarColorsChannel
} from '@common/ipc/channels';
import { AppMenuProvider } from '@/application/interfaces/appMenuProvider';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { prepareMenuItemsForIpc } from '@/infra/ipc/prepareMenuItemsForIpc';
import { ClickAppMenuItemUseCase } from '@/application/useCases/appMenu/clickAppMenuItem';
import { MenuItem } from '@common/base/menu';

interface Deps {
  clickAppMenuItemUseCase: ClickAppMenuItemUseCase;
}

export function createAppMenuProvider({ clickAppMenuItemUseCase }: Deps): AppMenuProvider {
  /**
   * The ids go on from menu to menu, and the items of the last menu are kept: main applies a new menu at once, so
   * clicks of the old and the new one can arrive mixed. With ids from 0 a click on the old menu ran a wrong item of the
   * new one.
   */
  let nextActionId = 0;
  let currentItems = new Map<number, MenuItem>();
  let previousItems = new Map<number, MenuItem>();
  electronIpcRenderer.on<IpcClickAppMenuActionArgs>(ipcClickAppMenuActionChannel, (actionId) => {
    clickAppMenuItemUseCase(currentItems.get(actionId) ?? previousItems.get(actionId));
  })
  return {
    setMenu: async (items) => {
      const firstActionId = nextActionId;
      const [itemsIpc, menuItemsByActionId] = prepareMenuItemsForIpc(items, firstActionId);
      nextActionId += menuItemsByActionId.length;
      previousItems = currentItems;
      currentItems = new Map(menuItemsByActionId.map((item, i) => [firstActionId + i, item]));
      await electronIpcRenderer.invoke<IpcSetAppMenuArgs, IpcSetAppMenuRes>(
        ipcSetAppMenuChannel,
        itemsIpc
      )
    },
    setAutoHide: async (autoHide) => {
      await electronIpcRenderer.invoke<IpcSetAppMenuAutoHideArgs, IpcSetAppMenuAutoHideRes>(
        ipcSetAppMenuAutoHideChannel,
        autoHide
      )
    },
    popup: async (index, x, y) => {
      await electronIpcRenderer.invoke<IpcPopupAppMenuArgs, IpcPopupAppMenuRes>(ipcPopupAppMenuChannel, index, x, y);
    },
    setTitleBarColors: async (color, symbolColor) => {
      await electronIpcRenderer.invoke<IpcSetTitleBarColorsArgs, IpcSetTitleBarColorsRes>(ipcSetTitleBarColorsChannel, color, symbolColor);
    }
  }
}
