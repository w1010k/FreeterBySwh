/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {BrowserWindow} from '@/application/interfaces/browserWindow'
import {GetWindowStateUseCase} from '@/application/useCases/browserWindow/getWindowState';
import {SetWindowStateUseCase} from '@/application/useCases/browserWindow/setWindowState';
import {decideWindowOpen, isWidgetTabRequest} from '@/infra/browserWindow/windowOpenPolicy';
import {decideGuestKey} from '@/infra/browserWindow/guestKeyPolicy';
import {
  ipcAppFocusChangedChannel,
  ipcFindInWebpageChannel,
  ipcGoHomeWebpageChannel,
  ipcSwitchWorkflowByOffsetChannel,
  ipcWebpageNewTabChannel, ipcWebpageWindowBlockedChannel,
  IpcWebpageWindowBlockedReason,
  maxPopupsPerGuest,
  ipcZoomWebpageChannel
} from '@common/ipc/channels';
import {
  app,
  BrowserWindow as ElectronBrowserWindow,
  BrowserWindowConstructorOptions,
  screen,
  shell,
  webContents
} from 'electron';

import { appTitleBarHeight } from '@common/base/titleBar';
import { isWindowPositionVisible } from '@/base/state/window';
import { hasAppTitleBar } from '@/infra/browserWindow/appTitleBar';

const minWidth = 1200;
const minHeight = 600;

/** The app name, so that a repo run shows "(dev)". */
const winTitle = () => app.getName();

const defaultWinParams = {
  width: 1200,
  height: 700,
}

const reUrlsRequiringOriginalUA: RegExp[] = [
  /^https?:\/\/(?:[a-z0-9-_]*\.)+google.com\/?/i
]

/** Some sites sign in only a browser that does not hide what it is. */
export function needsOriginalUserAgent(url: string): boolean {
  return reUrlsRequiringOriginalUA.some(re => re.test(url));
}

/** The webview of a Webpage widget that a page belongs to: itself, or for a popup the one that opened it. */
const guestIdOf = new WeakMap<Electron.WebContents, number>();
let appPage: Electron.WebContents | null = null;
/** A longer URL (a data: URL) is reported without the URL, and the notice has no button then. */
const maxReportedUrl = 32768;

/**
 * Tells the Webpage widget that a request of its page was not opened: a new window (decideWindowOpen) or an app link
 * the page navigated to (the session permission handler). Pages that are not a widget's are ignored.
 */
export function reportBlockedRequest(source: Electron.WebContents, url: string, reason: IpcWebpageWindowBlockedReason): void {
  const guestId = guestIdOf.get(source);
  if (guestId === undefined || !appPage || appPage.isDestroyed()) {
    return;
  }
  appPage.send(ipcWebpageWindowBlockedChannel, guestId, url.length > maxReportedUrl ? '' : url, reason);
}

/** The permission handler tells the app page from web pages by this. */
export function isAppPage(source: Electron.WebContents): boolean {
  return source === appPage;
}

/**
 * The origin of the page, or the whole URL when it has none (about:blank, data:). A popup has no address bar and
 * carries the icon of the app, so a page must not choose the title: it could pass a fake login form off as a dialog of
 * the app. An empty popup shows what its opener writes into it, so it takes the origin of the opener.
 */
function popupTitle(url: string): string {
  try {
    const {origin} = new URL(url);
    return origin !== 'null' ? origin : url;
  } catch {
    return url || app.getName();
  }
}

function navigateHistory(target: Electron.WebContents, dir: 'back' | 'forward') {
  const nav = target.navigationHistory;
  if (dir === 'back' && nav.canGoBack()) {
    nav.goBack();
  } else if (dir === 'forward' && nav.canGoForward()) {
    nav.goForward();
  }
}

/**
 * BrowserWindow factory
 *
 * Should be called **in `app.whenReady().then(...)`**
 */
export function createRendererWindow(
  preload: string,
  url: string,
  icon: string | undefined,
  uaOriginal: string,
  deps: {
    getWindowStateUseCase: GetWindowStateUseCase,
    setWindowStateUseCase: SetWindowStateUseCase,
    /** A page of a Webpage widget was created: a webview (its id is `guestId`) or an in-app popup of it. */
    onGuestPage: (page: Electron.WebContents, guestId: number) => void,
    /** Where the new windows of the AI's own pages go. */
    webpageAi: {
      isAiPage: (page: Electron.WebContents) => boolean,
      openTabFrom: (opener: Electron.WebContents, url: string) => void,
      popupOpened: (opener: Electron.WebContents, popup: ElectronBrowserWindow) => void,
    },
  },
  opts: {
    devTools?: boolean,
  }
): BrowserWindow {
  const {getWindowStateUseCase, setWindowStateUseCase, onGuestPage, webpageAi} = deps;
  const {h, w, x, y, isFull, isMaxi, isMini} = getWindowStateUseCase();
  const setDefaultValues = h < minHeight || w < minWidth;
  const keepPosition = isWindowPositionVisible({x, y, w}, screen.getAllDisplays().map(d => d.workArea));

  const win = new ElectronBrowserWindow({
    ...(setDefaultValues
        ? defaultWinParams
        : {
          width: w,
          height: h,
          ...(keepPosition ? {x, y} : {})
        }
    ),
    icon,
    title: winTitle(),
    minWidth,
    minHeight,
    ...(hasAppTitleBar
      ? { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: '#F8F8F8', symbolColor: '#000000', height: appTitleBarHeight } }
      : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      preload,
      webviewTag: true,
    }
  });
  if (isMaxi) {
    win.maximize();
  }
  if (isFull) {
    win.setFullScreen(true)
  }
  if (isMini) {
    win.minimize();
  }

  function winStateUpdateHandler() {
    const {height, width, x, y} = win.getNormalBounds();
    setWindowStateUseCase({
      x,
      y,
      w: width,
      h: height,
      isFull: win.isFullScreen(),
      isMini: win.isMinimized(),
      isMaxi: win.isMaximized()
    })
  }

  let isQuittingApp = false;
  app.on('before-quit', () => {
    isQuittingApp = true;
  });
  if (!app.isPackaged) {
    win.on('page-title-updated', e => e.preventDefault());
  }

  win.on('close', e => {
    if (!isQuittingApp) {
      win.hide();
      e.preventDefault();
    }
  });
  win.on('session-end', () => app.quit());

  win.on('resize', winStateUpdateHandler);
  win.on('move', winStateUpdateHandler);
  win.on('minimize', winStateUpdateHandler);
  win.on('restore', winStateUpdateHandler);
  win.on('maximize', winStateUpdateHandler);
  win.on('unmaximize', winStateUpdateHandler);
  win.on('enter-full-screen', winStateUpdateHandler);
  win.on('leave-full-screen', winStateUpdateHandler);

  win.on('focus', () => win.webContents.send(ipcAppFocusChangedChannel, true));
  win.on('blur', () => win.webContents.send(ipcAppFocusChangedChannel, false));

  win.webContents.on('will-navigate', evt => evt.preventDefault());
  appPage = win.webContents;
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));

  win.webContents.on('will-attach-webview', (_, wp, params) => {
    if (needsOriginalUserAgent(params.src)) {
      params.useragent = uaOriginal;
    }
  })

  /**
   * For a webview and every popup under it, which share `popups` and report to the webview `guestId`. A new tab that
   * the widget can open goes to the renderer, which alone knows the setting of the widget. New windows of a page the AI
   * works in belong to the AI, whatever the setting: in the default browser it could not follow them, and a popup stays
   * hidden until the AI is done. D18, D60, D81.
   */
  const attachWindowOpenHandler = (opener: Electron.WebContents, popups: {open: number}, guestId: number) => {
    opener.setWindowOpenHandler(({url, disposition, features}) => {
      const decision = decideWindowOpen({url, disposition, features, openPopups: popups.open, maxPopups: maxPopupsPerGuest});
      const isAiPage = webpageAi.isAiPage(opener);
      if (decision.kind === 'external' && isAiPage) {
        if (isWidgetTabRequest(decision, true)) {
          webpageAi.openTabFrom(opener, decision.url);
        }
        return {action: 'deny'};
      }
      if (decision.kind === 'external' && isWidgetTabRequest(decision, opener.id === guestId)) {
        win.webContents.send(ipcWebpageNewTabChannel, guestId, decision.url, disposition === 'background-tab');
        return {action: 'deny'};
      }
      if (decision.kind === 'external') {
        shell.openExternal(decision.url);
        return {action: 'deny'};
      }
      if (decision.kind === 'blocked') {
        reportBlockedRequest(opener, url, decision.reason);
        return {action: 'deny'};
      }
      const {height, width, x, y} = win.getBounds();
      const newW = width - 200;
      const newH = height - 150;
      const newX = x + Math.round((width - newW) / 2);
      const newY = y + Math.round((height - newH) / 2);
      const browserWinOpts: BrowserWindowConstructorOptions = {
        width: newW,
        height: newH,
        x: newX,
        y: newY,
        minimizable: false,
        icon,
        parent: win,
        show: !isAiPage,
        title: popupTitle(url === '' || url === 'about:blank' ? opener.getURL() : url),
        webPreferences: {
          session: opener.session,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webviewTag: false
        }
      };
      return {
        action: 'allow',
        outlivesOpener: false,
        overrideBrowserWindowOptions: browserWinOpts
      };
    });
    opener.on('did-create-window', (popup) => {
      popups.open++;
      guestIdOf.set(popup.webContents, guestId);
      onGuestPage(popup.webContents, guestId);
      if (webpageAi.isAiPage(opener)) {
        webpageAi.popupOpened(opener, popup);
      }
      popup.on('closed', () => { popups.open--; });
      popup.on('page-title-updated', evt => evt.preventDefault());
      popup.webContents.on('did-navigate', (_evt, navUrl) => {
        if (!popup.isDestroyed()) {
          popup.setTitle(popupTitle(navUrl));
        }
      });
      attachWindowOpenHandler(popup.webContents, popups, guestId);
    });
  };

  win.webContents.on('did-attach-webview', (_, wc) => {
    wc.on('before-input-event', (event, input) => {
      const action = decideGuestKey(input, () => wc.getURL());
      if (!action) {
        return;
      }
      event.preventDefault();
      switch (action.kind) {
        case 'switchWorkflow':
          win.webContents.send(ipcSwitchWorkflowByOffsetChannel, action.offset);
          break;
        case 'history':
          navigateHistory(wc, action.dir);
          break;
        case 'goHome':
          win.webContents.send(ipcGoHomeWebpageChannel, wc.id);
          break;
        case 'find':
          win.webContents.send(ipcFindInWebpageChannel, wc.id);
          break;
        case 'reload':
          wc.reload();
          break;
        case 'openInBrowser':
          if (action.url) {
            shell.openExternal(action.url);
          }
          break;
        case 'zoom':
          win.webContents.send(ipcZoomWebpageChannel, wc.id, action.direction);
          break;
        default: {
          /** A new kind without a case fails the type check instead of swallowing the key. */
          const unhandled: never = action;
          throw new Error(`Unhandled guest key action: ${JSON.stringify(unhandled)}`);
        }
      }
    });

    guestIdOf.set(wc, wc.id);
    onGuestPage(wc, wc.id);
    attachWindowOpenHandler(wc, {open: 0}, wc.id);
  })

  /**
   * By the cursor, not the focus: a side button does not move the focus, which often stays in a webview clicked before
   * (D19). The webview of an empty tab is inert, so elementFromPoint gives its parent. While the page reloads or the
   * window closes the script fails; the navigation is then left out.
   */
  const navigateWebviewUnderCursor = async (dir: 'back' | 'forward') => {
    const cursor = screen.getCursorScreenPoint();
    const bounds = win.getContentBounds();
    const localX = cursor.x - bounds.x;
    const localY = cursor.y - bounds.y;
    if (localX < 0 || localY < 0 || localX >= bounds.width || localY >= bounds.height) {
      return;
    }
    let webContentsId: unknown;
    try {
      webContentsId = await win.webContents.executeJavaScript(
        `(() => { const el = document.elementFromPoint(${localX}, ${localY});
          const wv = el && el.closest ? el.closest('webview') || el.querySelector(':scope > webview[inert]') : null;
          return wv ? wv.getWebContentsId() : null; })()`
      );
    } catch {
      return;
    }
    if (typeof webContentsId !== 'number') {
      return;
    }
    const target = webContents.fromId(webContentsId);
    if (!target || target.isDestroyed() || target.getType() !== 'webview') {
      return;
    }
    navigateHistory(target, dir);
  };

  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') {
      navigateWebviewUnderCursor('back');
    } else if (cmd === 'browser-forward') {
      navigateWebviewUnderCursor('forward');
    }
  });

  if (process.platform === 'win32') {
    /**
     * Many mouse drivers on Windows do not turn the side buttons into WM_APPCOMMAND, which `app-command` needs. The
     * button number is the high word of wParam.
     */
    const WM_XBUTTONUP = 0x020C;
    const XBUTTON1 = 1;
    const XBUTTON2 = 2;
    win.hookWindowMessage(WM_XBUTTONUP, (wParam) => {
      const whichButton = wParam.readUInt16LE(2);
      if (whichButton === XBUTTON1) {
        navigateWebviewUnderCursor('back');
      } else if (whichButton === XBUTTON2) {
        navigateWebviewUnderCursor('forward');
      }
    });
  }

  win.loadURL(url);
  if (opts.devTools) {
    win.webContents.openDevTools();
  }

  return win;
}
