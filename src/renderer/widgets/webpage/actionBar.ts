/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionBarItem, ActionBarItems } from '@/base/actionBar';
import { isBlank, canAddTab, canGoBack, canGoForward, canGoHome, canReload, copyCurrentAddress, goBack, goForward, goHome, isTabUrl, labelAddTab, labelAiPanel, labelAlreadyTab, labelAutoReloadStart, labelAutoReloadStop, labelCopyCurrentAddress, labelFindInPage, labelGoBack, labelGoForward, labelGoHome, labelMuteAudio, labelOpenInBrowser, labelReload, labelTranslatePage, labelUnmuteAudio, labelZoomIn, labelZoomOut, openCurrentInBrowser, reload, zoomReset, zoomStepIn, zoomStepOut } from './actions';
import { addTabSvg, aiSvg, backSvg, copyUrlSvg, forwardSvg, homeSvg, openInBrowserSvg, reloadSvg, reloadStartSvg, reloadStopSvg, runScriptSvg, searchSvg, translateSvg, volumeOffSvg, volumeOnSvg, zoomInSvg, zoomOutSvg } from './icons';
import { WidgetApi } from '@/base/widgetApi';
import type { CustomActionSettings } from './settings';
import { ActionBarLayout, applyActionBarLayout } from '@/widgets/actionLayout';
import { BuiltinActionInfo, customActionBarItems } from '@/widgets/customActions';

export const builtinActionsBeforeCustom: readonly BuiltinActionInfo[] = [
  { id: 'HOME', label: labelGoHome },
  { id: 'BACK', label: labelGoBack },
  { id: 'FORWARD', label: labelGoForward },
  { id: 'AUTO-RELOAD', label: 'Start or stop auto-reload', note: 'shown when Auto-Reload is set' },
  { id: 'RELOAD', label: labelReload },
  { id: 'ZOOM-OUT', label: labelZoomOut },
  { id: 'ZOOM-IN', label: labelZoomIn },
  { id: 'FIND', label: labelFindInPage },
  { id: 'TRANSLATE', label: labelTranslatePage },
  { id: 'AI', label: labelAiPanel, note: 'opens the AI panel' },
];
export const builtinActionsAfterCustom: readonly BuiltinActionInfo[] = [
  { id: 'MUTE', label: 'Mute or unmute audio' },
  { id: 'ADD-TAB', label: labelAddTab },
  { id: 'COPY-URL', label: labelCopyCurrentAddress },
  { id: 'OPEN-IN-BROWSER', label: labelOpenInBrowser },
];

export function createActionBarItems(
  elWebview: Electron.WebviewTag | null,
  widgetApi: WidgetApi,
  homeUrl: string,
  autoReload: number,
  autoReloadStopped: boolean,
  setAutoReloadStopped: (val: boolean) => void,
  audioMuted = false,
  onToggleMute?: () => void,
  onFind?: () => void,
  customActions: CustomActionSettings[] = [],
  translated = false,
  onToggleTranslate?: () => void,
  layout: ActionBarLayout = { hidden: [], order: [] },
  tabUrls: readonly string[] = [],
  onAddTab?: (url: string) => void,
  aiPanel?: { isOpen: boolean; onToggle: () => void }
): ActionBarItems {
  if (!elWebview || !homeUrl) {
    return []
  }

  const { isMac } = widgetApi.process.getProcessInfo();
  const mod = isMac ? 'Cmd' : 'Ctrl';
  const withKeys = (label: string, keys: string) => `${label} (${keys})`;

  const hasPage = !isBlank(elWebview);
  let reloadItems: ActionBarItem[] = [
    {
      enabled: canReload(),
      icon: reloadSvg,
      id: 'RELOAD',
      title: withKeys(labelReload, `F5 · ${mod}+R`),
      doAction: async () => {
        zoomReset(elWebview);
        reload(elWebview);
      }
    }
  ];
  if (autoReload > 0) {
    reloadItems = [{
      enabled: canReload(),
      icon: autoReloadStopped ? reloadStartSvg : reloadStopSvg,
      id: 'AUTO-RELOAD',
      title: autoReloadStopped ? labelAutoReloadStart : labelAutoReloadStop,
      doAction: async () => setAutoReloadStopped(!autoReloadStopped)
    }, ...reloadItems]
  }

  return applyActionBarLayout([
    {
      enabled: canGoHome(elWebview, homeUrl),
      icon: homeSvg,
      id: 'HOME',
      title: withKeys(labelGoHome, 'Alt+Home'),
      doAction: async () => goHome(elWebview, homeUrl)
    },
    {
      enabled: canGoBack(elWebview),
      icon: backSvg,
      id: 'BACK',
      title: withKeys(labelGoBack, 'Alt+←'),
      doAction: async () => goBack(elWebview)
    },
    {
      enabled: canGoForward(elWebview),
      icon: forwardSvg,
      id: 'FORWARD',
      title: withKeys(labelGoForward, 'Alt+→'),
      doAction: async () => goForward(elWebview)
    },
    ...reloadItems,
    {
      enabled: true,
      icon: zoomOutSvg,
      id: 'ZOOM-OUT',
      title: withKeys(labelZoomOut, `${mod}+-`),
      doAction: async () => zoomStepOut(elWebview)
    },
    {
      enabled: true,
      icon: zoomInSvg,
      id: 'ZOOM-IN',
      title: withKeys(labelZoomIn, `${mod}++`),
      doAction: async () => zoomStepIn(elWebview)
    },
    ...(onFind ? [{
      enabled: hasPage,
      icon: searchSvg,
      id: 'FIND',
      title: withKeys(labelFindInPage, `${mod}+F`),
      doAction: async () => onFind()
    }] : []),
    ...(onToggleTranslate ? [{
      enabled: hasPage,
      icon: translateSvg,
      id: 'TRANSLATE',
      title: labelTranslatePage,
      pressed: translated,
      doAction: async () => onToggleTranslate()
    }] : []),
    ...(aiPanel ? [{
      enabled: true,
      icon: aiSvg,
      id: 'AI',
      title: aiPanel.isOpen ? 'Close the AI panel' : 'Open the AI panel',
      pressed: aiPanel.isOpen,
      doAction: async () => aiPanel.onToggle()
    }] : []),
    ...customActionBarItems(customActions, 'js', {
      icon: runScriptSvg,
      skip: js => js.trim() === '',
      run: js => { elWebview.executeJavaScript(js).catch(() => undefined); }
    }),
    ...(onToggleMute ? [{
      enabled: true,
      icon: audioMuted ? volumeOffSvg : volumeOnSvg,
      id: 'MUTE',
      title: audioMuted ? labelUnmuteAudio : labelMuteAudio,
      doAction: async () => onToggleMute()
    }] : []),
    ...(onAddTab ? [{
      enabled: canAddTab(elWebview) && !isTabUrl(tabUrls, elWebview.getURL()),
      icon: addTabSvg,
      id: 'ADD-TAB',
      title: isTabUrl(tabUrls, elWebview.getURL()) ? labelAlreadyTab : labelAddTab,
      doAction: async () => onAddTab(elWebview.getURL())
    }] : []),
    {
      enabled: hasPage,
      icon: copyUrlSvg,
      id: 'COPY-URL',
      title: labelCopyCurrentAddress,
      doAction: async () => copyCurrentAddress(elWebview, widgetApi)
    },
    {
      enabled: hasPage,
      icon: openInBrowserSvg,
      id: 'OPEN-IN-BROWSER',
      title: withKeys(labelOpenInBrowser, `${mod}+T`),
      doAction: async () => openCurrentInBrowser(elWebview, widgetApi)
    }
  ], layout);
}
