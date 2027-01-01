/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import Electron from 'electron';
import { TrayProvider } from '@/application/interfaces/trayProvider';
import { createElectronMenuFromMenuItemsAndIpc } from '@/infra/utils/menu';
import { drawUnreadDot } from './unreadDot';
import { IpcClickTrayMenuActionArgs, ipcClickTrayMenuActionChannel } from '@common/ipc/channels';

const toolTip = 'AceDeck';
const iconSize = 16;

/** The tray icon with the unread dot, in the exact pixel size of the taskbar, so Windows does not scale it. */
function createUnreadIcon(trayIcon: string, urgent: boolean): Electron.NativeImage {
  const { nativeImage, screen } = Electron;
  const large = { width: iconSize * 2, height: iconSize * 2 };
  const size = Math.round(iconSize * screen.getPrimaryDisplay().scaleFactor);
  const icon = nativeImage.createFromBitmap(nativeImage.createFromPath(trayIcon).toBitmap({ scaleFactor: 2 }), large)
    .resize({ width: size, height: size, quality: 'best' });
  return nativeImage.createFromBitmap(drawUnreadDot(icon.toBitmap(), size, urgent), { width: size, height: size });
}

export function createTrayProvider(trayIcon: string): TrayProvider {
  const tray = new Electron.Tray(trayIcon);
  tray.setToolTip(toolTip);

  let shownUnread: Parameters<TrayProvider['setUnread']>[0] = null;
  /** Without unread it gives the original file again, so the icon is the same to the pixel as at the start. */
  const showUnread = () => {
    tray.setImage(shownUnread ? createUnreadIcon(trayIcon, shownUnread.urgent) : trayIcon);
    tray.setToolTip(shownUnread ? `${toolTip} - ${shownUnread.label}` : toolTip);
  };
  if (process.platform === 'win32') {
    /** The icon size follows the display scale, which changes with the displays. */
    const redraw = () => {
      if (shownUnread) {
        showUnread();
      }
    };
    Electron.screen.on('display-metrics-changed', redraw);
    Electron.screen.on('display-added', redraw);
    Electron.screen.on('display-removed', redraw);
  }

  let prevMainAction: (() => void) | null = null;

  return {
    setMenu: (items, actionsTarget) => {
      const contextMenu = createElectronMenuFromMenuItemsAndIpc(items, actionsTarget ? actionId => {
        type ElectronSend = typeof actionsTarget.send;
        type SendIpcClickTrayMenuAction = (channel: Parameters<ElectronSend>[0], ...args: IpcClickTrayMenuActionArgs) => void;
        (<SendIpcClickTrayMenuAction>actionsTarget.send)(ipcClickTrayMenuActionChannel, actionId);
      } : () => undefined);
      tray.setContextMenu(contextMenu);
    },
    setMainAction: (action) => {
      if (prevMainAction) {
        tray.removeListener('balloon-click', prevMainAction);
        tray.removeListener('click', prevMainAction);
        prevMainAction = null;
      }
      if (action) {
        tray.on('balloon-click', action);
        tray.on('click', action);
        prevMainAction = action;
      }
    },
    setUnread: badge => {
      if (process.platform === 'win32') {
        shownUnread = badge;
        showUnread();
      }
    },
    destroy: () => {
      shownUnread = null;
      tray.destroy();
    }
  }
}
