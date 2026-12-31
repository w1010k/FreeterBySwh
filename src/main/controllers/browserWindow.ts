/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  IpcSetUnreadBadgeArgs, ipcSetUnreadBadgeChannel, IpcSetUnreadBadgeRes, IpcShowBrowserWindowArgs, ipcShowBrowserWindowChannel, IpcShowBrowserWindowRes
} from '@common/ipc/channels';
import { ShowBrowserWindowUseCase } from '@/application/useCases/browserWindow/showBrowserWindow';
import { SetUnreadBadgeUseCase } from '@/application/useCases/browserWindow/setUnreadBadge';

type Deps = {
  showBrowserWindowUseCase: ShowBrowserWindowUseCase;
  setUnreadBadgeUseCase: SetUnreadBadgeUseCase;
}

export function createBrowserWindowControllers({
  showBrowserWindowUseCase,
  setUnreadBadgeUseCase,
}: Deps): [
    Controller<IpcShowBrowserWindowArgs, IpcShowBrowserWindowRes>,
    Controller<IpcSetUnreadBadgeArgs, IpcSetUnreadBadgeRes>,
  ] {
  return [{
    channel: ipcShowBrowserWindowChannel,
    handle: async (event) => {
      const win = event.getSenderBrowserWindow();
      if (win) {
        showBrowserWindowUseCase(win);
      }
    }
  }, {
    channel: ipcSetUnreadBadgeChannel,
    handle: async (event, badge) => {
      const win = event.getSenderBrowserWindow();
      if (win) {
        setUnreadBadgeUseCase(badge, win);
      }
    }
  }]
}
