/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcSetUnreadBadgeArgs, IpcSetUnreadBadgeRes, ipcSetUnreadBadgeChannel, IpcShowBrowserWindowArgs, IpcShowBrowserWindowRes, ipcShowBrowserWindowChannel
} from '@common/ipc/channels';
import { BrowserWindowProvider } from '@/application/interfaces/browserWindowProvider';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { createUnreadBadge } from '@/base/unread';
import { drawUnreadIcon } from './unreadIcon';

export function createBrowserWindowProvider(): BrowserWindowProvider {
  return {
    show: async () => {
      electronIpcRenderer.invoke<IpcShowBrowserWindowArgs, IpcShowBrowserWindowRes>(
        ipcShowBrowserWindowChannel
      )
    },
    setUnreadBadge: async unread => {
      const badge = unread && createUnreadBadge(unread);
      await electronIpcRenderer.invoke<IpcSetUnreadBadgeArgs, IpcSetUnreadBadgeRes>(
        ipcSetUnreadBadgeChannel,
        unread && badge && { count: unread.count, label: badge.label, urgent: badge.urgent, icon: drawUnreadIcon(badge) }
      );
    }
  }
}
