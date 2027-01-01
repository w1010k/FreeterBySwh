/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { RefObject, useEffect, useEffectEvent } from 'react';
import { IpcZoomWebpageDirection } from '@common/ipc/channels';
import { WEBPAGE_FIND_EVENT } from '@/widgets/webpage/findEvents';
import { WEBPAGE_GO_HOME_EVENT } from '@/widgets/webpage/homeEvents';
import { TRANSLATE_MUTATION_MARKER } from '@/widgets/webpage/translate';
import { WEBPAGE_NEW_TAB_EVENT, WebpageNewTabEventDetail } from '@/widgets/webpage/newTabEvents';
import { WEBPAGE_WINDOW_BLOCKED_EVENT, WebpageWindowBlockedEventDetail } from '@/widgets/webpage/windowBlockedEvents';
import { WEBPAGE_ZOOM_EVENT, WebpageZoomEventDetail } from '@/widgets/webpage/zoomEvents';

const ZOOM_WHEEL_MARKER = '__FREETER_WEBPAGE_ZOOM_WHEEL__';
const zoomWheelInjectionJs = `
(function() {
  if (window.__freeterWebpageZoomHooked) { return; }
  window.__freeterWebpageZoomHooked = true;
  window.addEventListener('wheel', function(e) {
    if (!e.ctrlKey && !e.metaKey) { return; }
    e.preventDefault();
    console.log('${ZOOM_WHEEL_MARKER}', e.deltaY);
  }, { passive: false, capture: true });
})();
`;

export const NOTIFICATION_CLICK_MARKER =
  `__FREETER_WEBPAGE_NOTIFICATION_CLICK_${Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('')}__`;
/**
 * A named subclass, so `instanceof`, `permission`, `requestPermission` and `Notification.name` stay the same. The click
 * handlers of the page run too.
 */
const notificationClickInjectionJs = `
(function() {
  if (window.__freeterWebpageNotificationHooked || typeof window.Notification !== 'function') { return; }
  window.__freeterWebpageNotificationHooked = true;
  var Orig = window.Notification;
  var log = console.log.bind(console);
  window.Notification = class Notification extends Orig {
    constructor(...args) {
      super(...args);
      this.addEventListener('click', function() { log('${NOTIFICATION_CLICK_MARKER}'); });
    }
  };
})();
`;

/** Runs the scripts the host needs in a page that was just loaded. Call on every dom-ready. */
export function injectGuestScripts(webviewEl: Electron.WebviewTag): void {
  for (const script of [zoomWheelInjectionJs, notificationClickInjectionJs]) {
    webviewEl.executeJavaScript(script).catch(() => undefined);
  }
}

/** What can happen in the page of a `<webview>` that the widget has to act on. */
export interface GuestPageHandlers {
  onZoom: (direction: IpcZoomWebpageDirection) => void;
  onGoHome: () => void;
  onFind: () => void;
  onWindowBlocked: (detail: WebpageWindowBlockedEventDetail) => void;
  onNotificationClick: () => void;
  /** The page asked for a new tab. Return true when the widget opens it; else the web browser does. */
  onNewTab: (detail: WebpageNewTabEventDetail) => boolean;
  /** The text of a translated page changed. */
  onTextChange: () => void;
}

/**
 * Calls the handlers for what happens in this webview's page. Hides the two ways the news arrives: window events that
 * main sent for any webview (matched by its webContents id, known once the page is ready), and marked console messages.
 */
export function useGuestPage(webviewRef: RefObject<Electron.WebviewTag | null>, isReady: boolean, handlers: GuestPageHandlers): void {
  const handleConsoleMessage = useEffectEvent((message: string) => {
    if (message.startsWith(TRANSLATE_MUTATION_MARKER)) {
      handlers.onTextChange();
    } else if (message.startsWith(NOTIFICATION_CLICK_MARKER)) {
      handlers.onNotificationClick();
    } else if (message.startsWith(ZOOM_WHEEL_MARKER)) {
      const deltaY = Number(message.slice(ZOOM_WHEEL_MARKER.length).trim());
      if (Number.isFinite(deltaY) && deltaY !== 0) {
        handlers.onZoom(deltaY < 0 ? 'in' : 'out');
      }
    }
  });
  useEffect(() => {
    const webviewEl = webviewRef.current;
    if (!webviewEl) {
      return undefined;
    }
    const onConsoleMessage = (e: Electron.ConsoleMessageEvent) => handleConsoleMessage(e.message || '');
    webviewEl.addEventListener('console-message', onConsoleMessage);
    return () => { webviewEl.removeEventListener('console-message', onConsoleMessage); };
  }, [webviewRef]);

  const handleWindowEvent = useEffectEvent((e: Event) => {
    const { detail } = e as CustomEvent;
    switch (e.type) {
      case WEBPAGE_ZOOM_EVENT:
        handlers.onZoom((detail as WebpageZoomEventDetail).direction);
        break;
      case WEBPAGE_GO_HOME_EVENT:
        handlers.onGoHome();
        break;
      case WEBPAGE_FIND_EVENT:
        handlers.onFind();
        break;
      case WEBPAGE_WINDOW_BLOCKED_EVENT:
        handlers.onWindowBlocked(detail as WebpageWindowBlockedEventDetail);
        break;
      case WEBPAGE_NEW_TAB_EVENT:
        if (handlers.onNewTab(detail as WebpageNewTabEventDetail)) {
          e.preventDefault();
        }
        break;
    }
  });
  useEffect(() => {
    const webviewEl = webviewRef.current;
    if (!isReady || !webviewEl) {
      return undefined;
    }
    let myId: number;
    try {
      myId = webviewEl.getWebContentsId();
    } catch {
      return undefined;
    }
    const onWindowEvent = (e: Event) => {
      if ((e as CustomEvent<{ webContentsId: number } | null>).detail?.webContentsId === myId) {
        handleWindowEvent(e);
      }
    };
    const eventTypes = [WEBPAGE_ZOOM_EVENT, WEBPAGE_GO_HOME_EVENT, WEBPAGE_FIND_EVENT, WEBPAGE_WINDOW_BLOCKED_EVENT, WEBPAGE_NEW_TAB_EVENT];
    eventTypes.forEach(type => window.addEventListener(type, onWindowEvent));
    return () => eventTypes.forEach(type => window.removeEventListener(type, onWindowEvent));
  }, [webviewRef, isReady]);
}
