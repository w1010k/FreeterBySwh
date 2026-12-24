/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { SHARED_DATA_CHANGED_EVENT, SharedDataChangedEventDetail } from '@/base/sharedDataEvents';
import { WEBPAGE_FIND_EVENT, WebpageFindEventDetail } from '@/widgets/webpage/findEvents';
import { WEBPAGE_GO_HOME_EVENT, WebpageGoHomeEventDetail } from '@/widgets/webpage/homeEvents';
import { WEBPAGE_WINDOW_BLOCKED_EVENT, WebpageWindowBlockedEventDetail } from '@/widgets/webpage/windowBlockedEvents';
import { WEBPAGE_ZOOM_EVENT, WebpageZoomEventDetail } from '@/widgets/webpage/zoomEvents';
import {
  ipcFindInWebpageChannel,
  ipcGoHomeWebpageChannel,
  ipcSharedDataChangedChannel,
  ipcWebpageWindowBlockedChannel,
  ipcWebpageWindowBlockedReasons,
  ipcZoomWebpageChannel,
  ipcZoomWebpageDirections
} from '@common/ipc/channels';

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value);
}

function dispatch<T>(eventName: string, detail: T) {
  window.dispatchEvent(new CustomEvent(eventName, { detail }));
}

/**
 * Re-emits main's widget signals as window CustomEvents, so a widget subscribes without IPC wiring of its own and
 * picks its messages by `webContentsId` (Webpage) or widget type and key (shared data). Arguments are checked here,
 * since they cross the process seam. Call once at startup: the listeners live for the app's lifetime.
 */
export function startWidgetEventRelay(): void {
  electronIpcRenderer.on(ipcZoomWebpageChannel, (webContentsId, direction) => {
    if (typeof webContentsId === 'number' && isOneOf(ipcZoomWebpageDirections, direction)) {
      dispatch<WebpageZoomEventDetail>(WEBPAGE_ZOOM_EVENT, { webContentsId, direction });
    }
  });

  electronIpcRenderer.on(ipcGoHomeWebpageChannel, (webContentsId) => {
    if (typeof webContentsId === 'number') {
      dispatch<WebpageGoHomeEventDetail>(WEBPAGE_GO_HOME_EVENT, { webContentsId });
    }
  });

  electronIpcRenderer.on(ipcFindInWebpageChannel, (webContentsId) => {
    if (typeof webContentsId === 'number') {
      dispatch<WebpageFindEventDetail>(WEBPAGE_FIND_EVENT, { webContentsId });
    }
  });

  electronIpcRenderer.on(ipcWebpageWindowBlockedChannel, (webContentsId, url, reason) => {
    if (typeof webContentsId === 'number' && typeof url === 'string' && isOneOf(ipcWebpageWindowBlockedReasons, reason)) {
      dispatch<WebpageWindowBlockedEventDetail>(WEBPAGE_WINDOW_BLOCKED_EVENT, { webContentsId, url, reason });
    }
  });

  electronIpcRenderer.on(ipcSharedDataChangedChannel, (widgetType, sharedKeyId) => {
    if (typeof widgetType === 'string' && typeof sharedKeyId === 'string') {
      dispatch<SharedDataChangedEventDetail>(SHARED_DATA_CHANGED_EVENT, { widgetType, sharedKeyId });
    }
  });
}
