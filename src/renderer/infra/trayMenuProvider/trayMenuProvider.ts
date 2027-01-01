/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IpcClickTrayMenuActionArgs, IpcSetTrayMenuArgs, IpcSetTrayMenuRes, ipcClickTrayMenuActionChannel, ipcSetTrayMenuChannel } from '@common/ipc/channels';
import { TrayMenuProvider } from '@/application/interfaces/trayMenuProvider';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { prepareMenuItemsForIpc } from '@/infra/ipc/prepareMenuItemsForIpc';
import { ClickTrayMenuItemUseCase } from '@/application/useCases/trayMenu/clickTrayMenuItem';
import { MenuItem } from '@common/base/menu';

interface Deps {
  clickTrayMenuItemUseCase: ClickTrayMenuItemUseCase;
}

export function createTrayMenuProvider({ clickTrayMenuItemUseCase }: Deps): TrayMenuProvider {
  /** As in the app menu provider: a click on the old menu must not switch to a wrong project. */
  let nextActionId = 0;
  let currentItems = new Map<number, MenuItem>();
  let previousItems = new Map<number, MenuItem>();
  electronIpcRenderer.on<IpcClickTrayMenuActionArgs>(ipcClickTrayMenuActionChannel, (actionId) => {
    clickTrayMenuItemUseCase(currentItems.get(actionId) ?? previousItems.get(actionId));
  })
  return {
    setMenu: async (items) => {
      const firstActionId = nextActionId;
      const [itemsIpc, menuItemsByActionId] = prepareMenuItemsForIpc(items, firstActionId);
      nextActionId += menuItemsByActionId.length;
      previousItems = currentItems;
      currentItems = new Map(menuItemsByActionId.map((item, i) => [firstActionId + i, item]));
      await electronIpcRenderer.invoke<IpcSetTrayMenuArgs, IpcSetTrayMenuRes>(
        ipcSetTrayMenuChannel,
        itemsIpc
      )
    },
  }
}
