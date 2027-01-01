/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WidgetApi } from '@/widgets/appModules';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { isAllowedExternalUrl } from '@common/helpers/isAllowedExternalUrl';

export const labelGoHome = 'Go to start page';
export const labelGoBack = 'Go Back';
export const labelGoForward = 'Go Forward';
export const labelReload = 'Reload this page';
export const labelHardReload = 'Hard reload this page';
export const labelAutoReloadStart = 'Start auto-reload';
export const labelAutoReloadStop = 'Stop auto-reload';
export const labelAddTab = 'Add this page as a fixed tab';
export const labelAlreadyTab = 'This page is already a fixed tab';
export const labelOpenInBrowser = 'Open in web browser';
export const labelSaveAs = 'Save as…';
export const labelCopyCurrentAddress = 'Copy current address';
export const labelZoom = 'Zoom';
export const labelZoomIn = 'Zoom in';
export const labelZoomOut = 'Zoom out';
export const labelMuteAudio = 'Mute audio';
export const labelUnmuteAudio = 'Unmute audio';
export const labelAiPanel = 'AI';
export const labelFindInPage = 'Find in page';
export const labelTranslatePage = 'Translate to Korean';
export const labelShowOriginal = 'Show original';
export const labelPrintPage = 'Print…';
export const labelOpenLinkInBrowser = 'Open link in web browser';
export const labelOpenLinkInTempTab = 'Open link in temporary tab';
export const labelAddTempTab = 'Open this page in a temporary tab';
export const labelNewTab = 'New Tab';
/** The only place that tells it: the empty tab itself shows no help (D97). */
export const hintNewTab = (isMac: boolean) => `${isMac ? 'Cmd' : 'Ctrl'}+V in an empty tab opens the copied address`;
export const labelReloadTab = 'Reload';
export const labelMuteTab = 'Mute tab';
export const labelUnmuteTab = 'Unmute tab';
export const labelUnreadBadge = 'Unread badge';
export const labelRenameTab = 'Rename…';
export const labelTabTitle = 'Show';
export const labelMakeTabFixed = 'Keep as a fixed tab';
export const labelCloseTab = 'Close';
export const labelReopenTab = 'Reopen closed temporary tab';
export const labelSaveLinkAs = 'Save link as…';
export const labelCopyLinkAddress = 'Copy link address';
export const labelSaveImageAs = 'Save image as…';
export const labelCopyImage = 'Copy image';
export const labelCopyImageAddress = 'Copy image address';
export const labelUndo = 'Undo';
export const labelRedo = 'Redo';
export const labelCut = 'Cut';
export const labelCopy = 'Copy';
export const labelPaste = 'Paste';
export const labelPasteAsPlainText = 'Paste as plain text';
export const labelSelectAll = 'Select All';
export const labelDevTools = 'Developer tools'


export function canReload() {
  return true;
}

export function reload(elWebview: Electron.WebviewTag) {
  if (elWebview.isLoading()) {
    elWebview.stop();
  }
  elWebview.reload();
}

export function hardReload(elWebview: Electron.WebviewTag) {
  if (elWebview.isLoading()) {
    elWebview.stop();
  }
  elWebview.reloadIgnoringCache();
}

export function canGoBack(elWebview: Electron.WebviewTag) {
  return elWebview.canGoBack();
}

export function goBack(elWebview: Electron.WebviewTag) {
  elWebview.goBack()
}

export function canGoForward(elWebview: Electron.WebviewTag) {
  return elWebview.canGoForward();
}

export function goForward(elWebview: Electron.WebviewTag) {
  elWebview.goForward()
}

export function canGoHome(elWebview: Electron.WebviewTag, url: string) {
  const homeUrl = sanitizeUrl(url);
  let enabled = false;
  if (homeUrl) {
    const curUrl = elWebview.getURL();
    if (!curUrl) {
      enabled = false;
    } else {
      enabled = new URL(curUrl).toString() !== new URL(homeUrl).toString();
    }
  }
  return enabled;
}

/** A failed load is shown by `did-fail-load`, so the rejection is dropped. */
export function goHome(elWebview: Electron.WebviewTag, homeUrl: string) {
  const safeUrl = sanitizeUrl(homeUrl);
  if (safeUrl) {
    elWebview.loadURL(safeUrl).catch(() => undefined);
  }
}

export function zoomPage(elWebview: Electron.WebviewTag, zoomFactor: number) {
  elWebview.setZoomFactor(zoomFactor);
}

/** Close to Chrome's steps. The zoom menu in `createContextMenuFactory` lists the same values. */
export const zoomLevels = [0.25, 0.33, 0.5, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5] as const;
/** The factor of a step just set can come back with a rounding error. */
const ZOOM_EPS = 0.001;

export function zoomStepIn(elWebview: Electron.WebviewTag) {
  const current = elWebview.getZoomFactor();
  const next = zoomLevels.find(l => l > current + ZOOM_EPS);
  if (next !== undefined) {
    elWebview.setZoomFactor(next);
  }
}

export function zoomStepOut(elWebview: Electron.WebviewTag) {
  const current = elWebview.getZoomFactor();
  let prev: number | undefined;
  for (const l of zoomLevels) {
    if (l < current - ZOOM_EPS) {
      prev = l;
    } else {
      break;
    }
  }
  if (prev !== undefined) {
    elWebview.setZoomFactor(prev);
  }
}

export function zoomReset(elWebview: Electron.WebviewTag) {
  elWebview.setZoomFactor(1);
}

export function setAudioMuted(elWebview: Electron.WebviewTag, muted: boolean) {
  elWebview.setAudioMuted(muted);
}

export function openCurrentInBrowser(elWebview: Electron.WebviewTag, widgetApi: WidgetApi) {
  const url = elWebview.getURL();
  if (isAllowedExternalUrl(url)) {
    widgetApi.shell.openExternalUrl(url);
  }
}

export function savePage(elWebview: Electron.WebviewTag) {
  elWebview.downloadURL(elWebview.getURL());
}

export function copyCurrentAddress(elWebview: Electron.WebviewTag, widgetApi: WidgetApi) {
  widgetApi.clipboard.writeText(elWebview.getURL());
}

export function printPage(elWebview: Electron.WebviewTag) {
  elWebview.print();
}

export function openLinkInBrowser(url: string, widgetApi: WidgetApi) {
  if (isAllowedExternalUrl(url)) {
    widgetApi.shell.openExternalUrl(url);
  }
}

export function saveLink(url: string, elWebview: Electron.WebviewTag) {
  elWebview.downloadURL(url);
}

export function isWebUrl(url: string): boolean {
  return /^https?:/i.test(url);
}

/** The address of a tab that shows nothing yet. */
export const blankUrl = 'about:blank';

export function isBlank(elWebview: Electron.WebviewTag): boolean {
  return [blankUrl, ''].includes(elWebview.getURL());
}

/** What a new tab opens: the start page from the Application Settings, or a blank page when there is none. */
export function newTabUrlOf(startPage: string): string {
  const url = sanitizeUrl(startPage);
  return /^(https?|file):/i.test(url) ? url : blankUrl;
}

function normalizeUrl(url: string): string {
  const safeUrl = sanitizeUrl(url);
  return safeUrl ? new URL(safeUrl).toString() : '';
}

/**
 * The settings can have the address without `https://` or the last `/`. A second tab with the same URL gets its own
 * login session, so a page that is a tab cannot be added again.
 */
export function isTabUrl(tabUrls: readonly string[], url: string): boolean {
  return tabUrls.some(tabUrl => normalizeUrl(tabUrl) === normalizeUrl(url));
}

export function canAddTab(elWebview: Electron.WebviewTag) {
  return isWebUrl(elWebview.getURL());
}

export function copyLinkAddress(url: string, widgetApi: WidgetApi) {
  widgetApi.clipboard.writeText(url);
}

export function openDevTools(elWebview: Electron.WebviewTag) {
  if (elWebview.isDevToolsOpened()) {
    elWebview.closeDevTools();
  }
  elWebview.openDevTools();
}
