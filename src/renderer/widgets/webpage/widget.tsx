/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ContextMenuEvent, ReactComponent, SvgIcon, WidgetReactComponentProps, arrDown14Svg, arrUp14Svg, close14Svg, releaseInertFocus } from '@/widgets/appModules';
import { Settings } from './settings';
import styles from './widget.module.scss';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { createActionBarItems } from '@/widgets/webpage/actionBar';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { createContextMenuFactory } from '@/widgets/webpage/contextMenu';
import { ContextMenuEvent as ElectronContextMenuEvent } from 'electron';
import { createPartition } from '@/widgets/webpage/partition';
import { canGoHome, goHome, reload, setAudioMuted, zoomReset, zoomStepIn, zoomStepOut } from '@/widgets/webpage/actions';
import { WebpageExposedApi } from '@/widgets/interfaces';
import { WEBPAGE_ZOOM_EVENT, WebpageZoomEventDetail } from '@/widgets/webpage/zoomEvents';
import { describeBlockedWindow, WEBPAGE_WINDOW_BLOCKED_EVENT, WebpageWindowBlockedEventDetail } from '@/widgets/webpage/windowBlockedEvents';
import { WEBPAGE_FIND_EVENT, WebpageFindEventDetail } from '@/widgets/webpage/findEvents';
import { WEBPAGE_GO_HOME_EVENT, WebpageGoHomeEventDetail } from '@/widgets/webpage/homeEvents';
import { volumeOffSvg, volumeOnSvg } from '@/widgets/webpage/icons';
import { TRANSLATE_MUTATION_MARKER, translateApplyJs, translateCollectJs, translateLogCaptureJs, translateRestoreJs } from '@/widgets/webpage/translate';

const translateMaxRounds = 20;

function translateScope(url: string): string {
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? url : origin;
  } catch {
    return url;
  }
}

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

interface WebviewProps extends WidgetReactComponentProps<Settings> {
  /**
   * Should be called when <Webview> tag requires a full restart by
   * replacing it in DOM
   */
  onRequireRestart: () => void;
  /**
   * Multi-tab mode: reports per-tab info (page title, favicon, loading state)
   * as partial patches so the parent can label the tab and own the widget's
   * dynamic title (setDynamicTitle is no-op'ed per tab to avoid cross-tab
   * overwrite races).
   */
  onTabInfo?: (patch: Partial<TabInfo>) => void;
  /**
   * Appended to the session partition. Set only for duplicate-URL tabs, which
   * would otherwise share a SharedWorker/BroadcastChannel with their twin and
   * navigate in lockstep (Notion does exactly this).
   */
  partitionSuffix?: string;
  /**
   * Multi-tab mode: the parent's tab selector and this tab's index, used to
   * make this tab the active one when the user clicks a notification raised
   * by its page. Passed as a stable function plus an index (not a per-tab
   * closure) so the console-message effect doesn't re-run on every render.
   */
  onSelectTab?: (tabIdx: number) => void;
  tabIdx?: number;
}

function createExposedApi(ref: { current: Electron.WebviewTag | null }, url: string): WebpageExposedApi {
  return {
    openUrl: (nextUrl: string) => {
      const safeUrl = sanitizeUrl(nextUrl);
      if (safeUrl) {
        ref.current?.loadURL(safeUrl).catch(() => undefined);
      }
    },
    getUrl: () => url,
  };
}

function Webview({settings, widgetApi, onRequireRestart, onTabInfo, partitionSuffix, onSelectTab, tabIdx, env, id}: WebviewProps) {
  const {url, sessionScope, sessionPersist, autoReload, injectedCSS, injectedJS, userAgent, customActions, actionBar} = settings;

  const partition = useMemo(() => createPartition(sessionPersist, sessionScope, env, id) + (partitionSuffix ?? ''), [
    env, id, sessionScope, sessionPersist, partitionSuffix
  ])

  const initPartition = useRef(partition)

  const reqRestartIfChanged = useMemo(() => ([injectedJS, userAgent]), [injectedJS, userAgent])

  const initReqRestartIfChanged = useRef(reqRestartIfChanged)

  useEffect(() => {
    if(partition !== initPartition.current || reqRestartIfChanged !== initReqRestartIfChanged.current) {
      onRequireRestart();
    }
  }, [onRequireRestart, partition, reqRestartIfChanged])

  const {updateActionBar, setContextMenuFactory, exposeApi, setDynamicTitle, revealWidget} = widgetApi;
  const webviewRef = useRef<Electron.WebviewTag>(null);
  const lastLoggedUrlRef = useRef<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webviewIsReady, setWebviewIsReady] = useState(false);
  const [autoReloadStopped, setAutoReloadStopped] = useState(false);
  const [cssInDom, setCssInDom] = useState<[string, string]|null>(null);
  const [audioMuted, setAudioMutedState] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [blockedWindow, setBlockedWindow] = useState<WebpageWindowBlockedEventDetail | null>(null);
  const [armedNotice, setArmedNotice] = useState<WebpageWindowBlockedEventDetail | null>(null);
  const blockedArmed = blockedWindow !== null && armedNotice === blockedWindow;
  const blockedQuietUntilRef = useRef(0);
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<{ active: number; total: number }>({ active: 0, total: 0 });
  const findInputRef = useRef<HTMLInputElement>(null);

  const sanitUrl = useMemo(() => sanitizeUrl(url), [url]);
  const sanitUA = useMemo(() => userAgent.trim(), [userAgent]);

  useEffect(() => {
    exposeApi(createExposedApi(webviewRef, url));
    return () => exposeApi({});
  }, [exposeApi, url])

  const toggleMute = useCallback(() => setAudioMutedState(muted => !muted), []);
  useEffect(() => {
    if (webviewIsReady) {
      const webviewEl = webviewRef.current;
      if (webviewEl) {
        setAudioMuted(webviewEl, audioMuted);
      }
    }
    onTabInfo?.({muted: audioMuted});
  }, [audioMuted, webviewIsReady, onTabInfo])

  const openFind = useCallback(() => {
    setFindOpen(true);
    findInputRef.current?.focus();
    findInputRef.current?.select();
  }, []);
  const closeFind = useCallback(() => {
    setFindOpen(false);
    setFindQuery('');
    setFindResult({ active: 0, total: 0 });
    webviewRef.current?.focus();
  }, []);
  const findNext = useCallback((forward: boolean) => {
    const webviewEl = webviewRef.current;
    if (webviewEl && findQuery !== '') {
      webviewEl.findInPage(findQuery, { findNext: true, forward });
    }
  }, [findQuery]);
  useEffect(() => {
    if (!webviewIsReady) {
      return;
    }
    const webviewEl = webviewRef.current;
    if (!webviewEl) {
      return;
    }
    if (findOpen && findQuery !== '') {
      webviewEl.findInPage(findQuery);
    } else {
      webviewEl.stopFindInPage('clearSelection');
    }
  }, [findOpen, findQuery, webviewIsReady])
  useEffect(() => {
    if (findOpen) {
      findInputRef.current?.focus();
    }
  }, [findOpen])

  const [translated, setTranslated] = useState(false);
  const translatedRef = useRef(false);
  const translateOriginRef = useRef('');
  const [translateStatus, setTranslateStatus] = useState<'idle' | 'busy' | 'failed'>('idle');
  const translateRunRef = useRef({ busy: false, again: false, showStatus: false });
  const runTranslate = useCallback(async (showStatus: boolean) => {
    const run = translateRunRef.current;
    if (showStatus) {
      run.showStatus = true;
      setTranslateStatus('busy');
    }
    if (run.busy) {
      run.again = true;
      return;
    }
    run.busy = true;
    const rounds = async () => {
      for (let round = 0; round < translateMaxRounds && translatedRef.current; round++) {
        const el = webviewRef.current;
        if (!el) {
          return false;
        }
        const texts: unknown = await el.executeJavaScript(translateCollectJs);
        if (!Array.isArray(texts) || texts.length === 0 || !translatedRef.current
          || translateScope(el.getURL()) !== translateOriginRef.current) {
          return false;
        }
        let out: string[];
        try {
          out = await widgetApi.translate.translateTexts(texts as string[]);
        } catch {
          return translatedRef.current;
        }
        if (!translatedRef.current) {
          return false;
        }
        await el.executeJavaScript(translateApplyJs(out));
      }
      return false;
    };
    let failed = false;
    try {
      do {
        run.again = false;
        try {
          failed = await rounds();
        } catch {
          let loading = false;
          try {
            loading = webviewRef.current?.isLoading() ?? false;
          } catch {
            loading = true;
          }
          failed = !loading && translatedRef.current;
        }
      } while (run.again && !failed && translatedRef.current);
    } finally {
      run.busy = false;
    }
    const shown = run.showStatus;
    run.showStatus = false;
    if (failed) {
      translatedRef.current = false;
      setTranslated(false);
      setTranslateStatus('failed');
      webviewRef.current?.executeJavaScript(translateRestoreJs).catch(() => undefined);
    } else if (shown) {
      setTranslateStatus('idle');
    }
  }, [widgetApi]);
  const toggleTranslate = useCallback(() => {
    const el = webviewRef.current;
    if (!el) {
      return;
    }
    if (translatedRef.current) {
      translatedRef.current = false;
      setTranslated(false);
      setTranslateStatus('idle');
      el.executeJavaScript(translateRestoreJs).catch(() => undefined);
    } else {
      translatedRef.current = true;
      translateOriginRef.current = translateScope(el.getURL());
      setTranslated(true);
      void runTranslate(true);
    }
  }, [runTranslate]);
  useEffect(() => {
    if (translateStatus !== 'failed') {
      return undefined;
    }
    const t = setTimeout(() => setTranslateStatus('idle'), 4000);
    return () => clearTimeout(t);
  }, [translateStatus]);

  const refreshActions = useCallback(
    () => updateActionBar(
      createActionBarItems(
        webviewIsReady ? webviewRef.current : null,
        widgetApi,
        url,
        autoReload,
        autoReloadStopped,
        setAutoReloadStopped,
        audioMuted,
        toggleMute,
        openFind,
        customActions,
        translated,
        toggleTranslate,
        actionBar
      )
    ),
    [autoReload, autoReloadStopped, updateActionBar, url, webviewIsReady, widgetApi, audioMuted, toggleMute, openFind, customActions,
      translated, toggleTranslate, actionBar]
  );

  const injectCSSInDOM = useCallback(
    async (css: string, force: boolean) => {
      if(webviewIsReady) {
        if (!force && cssInDom && cssInDom[1] === css) {
          return;
        }
        const webviewEl = webviewRef.current;
        if (!webviewEl) {
          return;
        }
        const removeCss = cssInDom && cssInDom[0];
        if(css.trim()!=='') {
          const k = await webviewEl.insertCSS(css);
          setCssInDom([k, css]);
        } else {
          setCssInDom(null);
        }
        if(removeCss) {
          webviewEl.removeInsertedCSS(removeCss);
        }
      }
    },
    [cssInDom, webviewIsReady]
  )

  useEffect(() => {
    setContextMenuFactory(
      createContextMenuFactory(
        webviewIsReady ? webviewRef.current : null,
        widgetApi,
        url,
        autoReload,
        autoReloadStopped,
        setAutoReloadStopped,
        translated,
        toggleTranslate
      )
    )

    return undefined;
  }, [setContextMenuFactory, webviewIsReady, widgetApi, url, autoReload, autoReloadStopped, translated, toggleTranslate])

  const logPageVisit = useEffectEvent((text: string, detail: string) => {
    widgetApi.logActivity('page_visit', { text, detail });
  });

  useEffect(() => {
    const webviewEl = webviewRef.current;

    if (!webviewEl) {
      return undefined;
    }

    const handleDidStartLoading = () => {
      setIsLoading(true);
      setLoadError(null);
      onTabInfo?.({loading: true});
    }
    const handleDidStopLoading = () => {
      setIsLoading(false);
      onTabInfo?.({loading: false});
    }

    const handleContextMenu = (e: ElectronContextMenuEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const evt = new MouseEvent('contextmenu', {bubbles: true}) as ContextMenuEvent;
      evt.contextData = e.params;
      webviewEl.dispatchEvent(evt);
    }
    const publishTitle = () => {
      const curUrl = webviewEl.getURL ? webviewEl.getURL() : '';
      const curTitle = webviewEl.getTitle ? webviewEl.getTitle() : '';
      const parts = [curTitle, curUrl].filter(s => s && s.trim() !== '');
      const dynTitle = parts.length > 0 ? parts.join(' — ') : null;
      setDynamicTitle(dynTitle);
      onTabInfo?.({pageTitle: curTitle, dynamicTitle: dynTitle});
      if (curUrl && curUrl !== lastLoggedUrlRef.current) {
        lastLoggedUrlRef.current = curUrl;
        logPageVisit(curTitle || curUrl, curUrl);
      }
    }
    const handlePageTitleUpdated = () => publishTitle();
    const handleDidNavigateForTitle = () => publishTitle();
    const handleFaviconUpdated = (e: Electron.PageFaviconUpdatedEvent) => {
      onTabInfo?.({favicon: e.favicons?.[0] ?? null});
    };
    const handleMediaStartedPlaying = () => onTabInfo?.({audible: true});
    const handleMediaPaused = () => onTabInfo?.({audible: false});
    const handleFoundInPage = (e: Electron.FoundInPageEvent) => {
      setFindResult({ active: e.result.activeMatchOrdinal, total: e.result.matches });
    };
    const handleDidFailLoad = (e: Electron.DidFailLoadEvent) => {
      if (e.isMainFrame && e.errorCode !== -3) {
        setLoadError(e.validatedURL || '');
      }
    };

    webviewEl.addEventListener('did-start-loading', handleDidStartLoading);
    webviewEl.addEventListener('did-stop-loading', handleDidStopLoading);
    webviewEl.addEventListener('did-fail-load', handleDidFailLoad);
    webviewEl.addEventListener('context-menu', handleContextMenu)
    webviewEl.addEventListener('page-title-updated', handlePageTitleUpdated);
    webviewEl.addEventListener('did-navigate', handleDidNavigateForTitle);
    webviewEl.addEventListener('did-navigate-in-page', handleDidNavigateForTitle);
    webviewEl.addEventListener('page-favicon-updated', handleFaviconUpdated);
    webviewEl.addEventListener('media-started-playing', handleMediaStartedPlaying);
    webviewEl.addEventListener('media-paused', handleMediaPaused);
    webviewEl.addEventListener('found-in-page', handleFoundInPage);

    return () => {
      webviewEl.removeEventListener('did-start-loading', handleDidStartLoading);
      webviewEl.removeEventListener('did-stop-loading', handleDidStopLoading);
      webviewEl.removeEventListener('did-fail-load', handleDidFailLoad);
      webviewEl.removeEventListener('context-menu', handleContextMenu)
      webviewEl.removeEventListener('page-title-updated', handlePageTitleUpdated);
      webviewEl.removeEventListener('did-navigate', handleDidNavigateForTitle);
      webviewEl.removeEventListener('did-navigate-in-page', handleDidNavigateForTitle);
      webviewEl.removeEventListener('page-favicon-updated', handleFaviconUpdated);
      webviewEl.removeEventListener('media-started-playing', handleMediaStartedPlaying);
      webviewEl.removeEventListener('media-paused', handleMediaPaused);
      webviewEl.removeEventListener('found-in-page', handleFoundInPage);
      setDynamicTitle(null);
    };
  }, [setDynamicTitle, onTabInfo]);

  useEffect(() => {
    injectCSSInDOM(injectedCSS, false);
  }, [injectedCSS, injectCSSInDOM]);

  useEffect(() => {
    refreshActions();

    const webviewEl = webviewRef.current;

    if (!webviewEl) {
      return undefined;
    }

    const handleDomReady = () => {
      setWebviewIsReady(true);
      refreshActions();
      injectCSSInDOM(injectedCSS, true);
      if (injectedJS) {
        webviewEl.executeJavaScript(injectedJS).catch(() => undefined);
      }
      webviewEl.executeJavaScript(zoomWheelInjectionJs).catch(() => undefined);
      webviewEl.executeJavaScript(notificationClickInjectionJs).catch(() => undefined);
      webviewEl.executeJavaScript(translateLogCaptureJs).catch(() => undefined);
      if (translatedRef.current) {
        if (translateScope(webviewEl.getURL()) === translateOriginRef.current) {
          void runTranslate(true);
        } else {
          translatedRef.current = false;
          setTranslated(false);
          setTranslateStatus('idle');
        }
      }
    }
    const handleDidFinishLoad = () => {
      refreshActions();
    }
    const handleDidNavigate = () => {
      refreshActions();
      setBlockedWindow(null);
    }
    const handleDidFrameNavigate = () => {
      refreshActions();
    }
    const handleDidNavigateInPage = () => {
      refreshActions();
    }
    const handleConsoleMessage = (e: Electron.ConsoleMessageEvent) => {
      if (e.message && e.message.startsWith(TRANSLATE_MUTATION_MARKER)) {
        if (translatedRef.current) {
          void runTranslate(false);
        }
        return;
      }
      if (e.message && e.message.startsWith(NOTIFICATION_CLICK_MARKER)) {
        revealWidget();
        if (onSelectTab && tabIdx !== undefined) {
          onSelectTab(tabIdx);
        }
        return;
      }
      if (!e.message || !e.message.startsWith(ZOOM_WHEEL_MARKER)) {
        return;
      }
      const rest = e.message.slice(ZOOM_WHEEL_MARKER.length).trim();
      const deltaY = Number(rest);
      if (!Number.isFinite(deltaY) || deltaY === 0) {
        return;
      }
      if (deltaY < 0) {
        zoomStepIn(webviewEl);
      } else {
        zoomStepOut(webviewEl);
      }
    }

    webviewEl.addEventListener('dom-ready', handleDomReady);
    webviewEl.addEventListener('did-navigate', handleDidNavigate);
    webviewEl.addEventListener('did-frame-navigate', handleDidFrameNavigate);
    webviewEl.addEventListener('did-navigate-in-page', handleDidNavigateInPage);
    webviewEl.addEventListener('did-finish-load', handleDidFinishLoad);
    webviewEl.addEventListener('console-message', handleConsoleMessage);

    return () => {
      webviewEl.removeEventListener('dom-ready', handleDomReady);
      webviewEl.removeEventListener('did-navigate', handleDidNavigate);
      webviewEl.removeEventListener('did-frame-navigate', handleDidFrameNavigate);
      webviewEl.removeEventListener('did-navigate-in-page', handleDidNavigateInPage);
      webviewEl.removeEventListener('did-finish-load', handleDidFinishLoad);
      webviewEl.removeEventListener('console-message', handleConsoleMessage);
          };
  }, [injectCSSInDOM, injectedCSS, injectedJS, refreshActions, revealWidget, onSelectTab, tabIdx, runTranslate]);

  useEffect(() => {
    if (!webviewIsReady) {
      return undefined;
    }
    const webviewEl = webviewRef.current;
    if (!webviewEl) {
      return undefined;
    }
    let myId: number | null = null;
    try {
      myId = webviewEl.getWebContentsId();
    } catch {
      return undefined;
    }
    const onZoom = (e: Event) => {
      const detail = (e as CustomEvent<WebpageZoomEventDetail>).detail;
      if (!detail || detail.webContentsId !== myId) {
        return;
      }
      if (detail.direction === 'in') {
        zoomStepIn(webviewEl);
      } else if (detail.direction === 'out') {
        zoomStepOut(webviewEl);
      } else {
        zoomReset(webviewEl);
      }
    };
    window.addEventListener(WEBPAGE_ZOOM_EVENT, onZoom);
    return () => window.removeEventListener(WEBPAGE_ZOOM_EVENT, onZoom);
  }, [webviewIsReady]);

  useEffect(() => {
    if (!webviewIsReady) {
      return undefined;
    }
    let myId: number | null = null;
    try {
      myId = webviewRef.current?.getWebContentsId() ?? null;
    } catch {
      return undefined;
    }
    const onBlocked = (e: Event) => {
      const detail = (e as CustomEvent<WebpageWindowBlockedEventDetail>).detail;
      if (detail && detail.webContentsId === myId && Date.now() >= blockedQuietUntilRef.current) {
        setBlockedWindow(prev => prev ?? detail);
      }
    };
    window.addEventListener(WEBPAGE_WINDOW_BLOCKED_EVENT, onBlocked);
    return () => window.removeEventListener(WEBPAGE_WINDOW_BLOCKED_EVENT, onBlocked);
  }, [webviewIsReady]);
  useEffect(() => {
    if (!blockedWindow) {
      return undefined;
    }
    const timer = setTimeout(() => setArmedNotice(blockedWindow), 500);
    return () => clearTimeout(timer);
  }, [blockedWindow]);
  const closeBlockedNotice = useCallback(() => {
    blockedQuietUntilRef.current = Date.now() + 3000;
    setBlockedWindow(null);
  }, []);
  const blockedNotice = blockedWindow ? describeBlockedWindow(blockedWindow) : null;

  useEffect(() => {
    if (!webviewIsReady) {
      return undefined;
    }
    const webviewEl = webviewRef.current;
    if (!webviewEl) {
      return undefined;
    }
    let myId: number | null = null;
    try {
      myId = webviewEl.getWebContentsId();
    } catch {
      return undefined;
    }
    const onGoHome = (e: Event) => {
      const detail = (e as CustomEvent<WebpageGoHomeEventDetail>).detail;
      if (!detail || detail.webContentsId !== myId) {
        return;
      }
      if (canGoHome(webviewEl, url)) {
        goHome(webviewEl, url);
      }
    };
    window.addEventListener(WEBPAGE_GO_HOME_EVENT, onGoHome);
    return () => window.removeEventListener(WEBPAGE_GO_HOME_EVENT, onGoHome);
  }, [webviewIsReady, url]);

  useEffect(() => {
    if (!webviewIsReady) {
      return undefined;
    }
    let myId: number | null = null;
    try {
      myId = webviewRef.current?.getWebContentsId() ?? null;
    } catch {
      return undefined;
    }
    const onFindKey = (e: Event) => {
      const detail = (e as CustomEvent<WebpageFindEventDetail>).detail;
      if (detail && detail.webContentsId === myId) {
        openFind();
      }
    };
    window.addEventListener(WEBPAGE_FIND_EVENT, onFindKey);
    return () => window.removeEventListener(WEBPAGE_FIND_EVENT, onFindKey);
  }, [webviewIsReady, openFind]);

  useEffect(() => {
    const webviewEl = webviewRef.current;
    if (!webviewEl || autoReload <= 0 || autoReloadStopped) {
      return undefined;
    }

    let interval: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (interval !== undefined) {
        clearInterval(interval);
        interval = undefined;
      }
    };
    const start = () => {
      stop();
      interval = setInterval(() => {
        if (webviewRef.current) {
          reload(webviewRef.current);
        }
      }, autoReload * 1000);
    };

    const onFocus = () => stop();
    const onBlur = () => start();
    webviewEl.addEventListener('focus', onFocus);
    webviewEl.addEventListener('blur', onBlur);

    if (document.activeElement !== webviewEl) {
      start();
    }

    return () => {
      stop();
      webviewEl.removeEventListener('focus', onFocus);
      webviewEl.removeEventListener('blur', onBlur);
    };
  }, [autoReload, autoReloadStopped])

  return <>
    <webview
      ref={webviewRef}
      // eslint-disable-next-line react/no-unknown-property
      allowpopups={'' as unknown as boolean}
      // eslint-disable-next-line react/no-unknown-property
      partition={partition}
      className={styles['webview']}
      tabIndex={0}
      src={sanitUrl !== '' ? sanitUrl : undefined}
      // eslint-disable-next-line react/no-unknown-property
      useragent={sanitUA !== '' ? sanitUA : undefined}
    ></webview>
    {findOpen && <div className={styles['find-bar']}>
      <input
        ref={findInputRef}
        type="text"
        className={styles['find-input']}
        value={findQuery}
        placeholder="Find in page"
        aria-label="Find in page"
        onChange={e => setFindQuery(e.target.value)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) {
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            findNext(!e.shiftKey);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            closeFind();
          }
        }}
      />
      <span className={styles['find-count']}>{findQuery !== '' ? `${findResult.active}/${findResult.total}` : ''}</span>
      <button className={styles['find-btn']} title="Previous (Shift+Enter)" aria-label="Previous match" onClick={() => findNext(false)}>
        <SvgIcon svg={arrUp14Svg} className={styles['find-btn-icon']}/>
      </button>
      <button className={styles['find-btn']} title="Next (Enter)" aria-label="Next match" onClick={() => findNext(true)}>
        <SvgIcon svg={arrDown14Svg} className={styles['find-btn-icon']}/>
      </button>
      <button className={styles['find-btn']} title="Close (Esc)" aria-label="Close find" onClick={closeFind}>
        <SvgIcon svg={close14Svg} className={styles['find-btn-icon']}/>
      </button>
    </div>}
    {blockedNotice && <div className={styles['window-blocked']} role="status" title={blockedWindow?.url}>
      <span className={styles['window-blocked-text']}>{blockedNotice.text}</span>
      {blockedNotice.action && <button className={styles['window-blocked-open']} disabled={!blockedArmed} onClick={() => {
        if (blockedNotice.action) {
          widgetApi.shell.openExternalUrl(blockedNotice.action.url);
        }
        closeBlockedNotice();
      }}>{blockedNotice.action.label}</button>}
      <button className={styles['find-btn']} title="Close" aria-label="Close notice" onClick={closeBlockedNotice}>
        <SvgIcon svg={close14Svg} className={styles['find-btn-icon']}/>
      </button>
    </div>}
    {loadError !== null && <div className={styles['load-error']}>
      <div className={styles['load-error-title']}>This page couldn{'’'}t be loaded</div>
      {loadError !== '' && <div className={styles['load-error-url']}>{loadError}</div>}
      <button className={styles['load-error-retry']} onClick={() => {
        const el = webviewRef.current;
        if (!el) {
          return;
        }
        const target = loadError || sanitUrl;
        if (target) {
          el.loadURL(target).catch(() => undefined);
        } else {
          reload(el);
        }
      }}>Retry</button>
    </div>}
    {isLoading && <div className={styles['loading']}>Loading...</div>}
    {!isLoading && translateStatus !== 'idle' && <div className={`${styles['loading']}${translateStatus === 'failed' ? ` ${styles['translate-failed']}` : ''}`} role="status">
      {translateStatus === 'busy' ? 'Translating...' : 'Couldn’t translate this page'}
    </div>}
  </>
}

const noopApiFn = () => undefined;

interface TabInfo {
  pageTitle: string;
  dynamicTitle: string | null;
  favicon: string | null;
  loading: boolean;
  audible: boolean;
  muted: boolean;
}

interface TabEntry { url: string; name: string }

const activeTabDataKey = 'activeTab';

function tabLabel(entry: TabEntry, info: Partial<TabInfo> | undefined): string {
  if (entry.name !== '') {
    return entry.name;
  }
  if (info?.pageTitle && info.pageTitle.trim() !== '') {
    return info.pageTitle;
  }
  try {
    return new URL(sanitizeUrl(entry.url)).hostname || entry.url;
  } catch {
    return entry.url;
  }
}

export function WidgetComp(props: WidgetReactComponentProps<Settings>) {
  const {settings, widgetApi} = props;
  const entries = useMemo(
    () => [{url: settings.url, name: settings.urlName}, ...settings.tabs]
      .map((t): TabEntry => ({url: t.url.trim(), name: t.name.trim()}))
      .filter(e => e.url !== ''),
    [settings.url, settings.urlName, settings.tabs]
  );
  const multiTab = entries.length > 1;
  const dupSuffixes = useMemo(() => {
    const seen = new Map<string, number>();
    return entries.map(e => {
      const n = seen.get(e.url) ?? 0;
      seen.set(e.url, n + 1);
      return n === 0 ? '' : `:dup${n}`;
    });
  }, [entries]);
  const tabKeys = useMemo(() => entries.map((e, i) => e.url + dupSuffixes[i]), [entries, dupSuffixes]);
  const [prevPaneOrder, setPaneOrder] = useState(tabKeys);
  const paneOrder = useMemo(() => {
    const kept = prevPaneOrder.filter(k => tabKeys.includes(k));
    const next = [...kept, ...tabKeys.filter(k => !kept.includes(k))];
    return next.length === prevPaneOrder.length && next.every((k, i) => k === prevPaneOrder[i]) ? prevPaneOrder : next;
  }, [prevPaneOrder, tabKeys]);
  if (paneOrder !== prevPaneOrder) {
    setPaneOrder(paneOrder);
  }
  const [requireRestart, setRequireRestart] = useState(1);
  const doRestart = useCallback(() => setRequireRestart(n => n + 1), [])
  const [activeTab, setActiveTab] = useState(0);
  const active = Math.min(activeTab, Math.max(entries.length - 1, 0));
  useEffect(() => releaseInertFocus(), [active]);
  const [tabInfos, setTabInfos] = useState<Record<string, Partial<TabInfo>>>({});

  const {dataStorage} = widgetApi;
  const userPickedTabRef = useRef(false);
  const restoreTriedRef = useRef(false);
  useEffect(() => {
    if (!multiTab || restoreTriedRef.current) {
      return;
    }
    restoreTriedRef.current = true;
    (async () => {
      const v = await dataStorage.getJson(activeTabDataKey);
      if (typeof v === 'number' && Number.isInteger(v) && v > 0 && !userPickedTabRef.current) {
        setActiveTab(v);
      }
    })().catch(() => undefined);
  }, [multiTab, dataStorage]);
  const selectTab = useCallback((i: number) => {
    userPickedTabRef.current = true;
    setActiveTab(i);
    dataStorage.setJson(activeTabDataKey, i);
  }, [dataStorage]);

  const activeApi = useMemo(() => ({...widgetApi, setDynamicTitle: noopApiFn}), [widgetApi]);
  const inactiveApi = useMemo(() => ({
    ...widgetApi,
    setDynamicTitle: noopApiFn,
    updateActionBar: noopApiFn,
    setContextMenuFactory: noopApiFn,
    exposeApi: noopApiFn
  }), [widgetApi]);
  const tabInfoHandlers = useMemo(
    () => tabKeys.map(k => (patch: Partial<TabInfo>) => setTabInfos(prev => ({...prev, [k]: {...prev[k], ...patch}}))),
    [tabKeys]
  );

  const activeUrl = tabKeys[active] ?? '';
  const {setDynamicTitle, setHeaderTabs} = widgetApi;
  useEffect(() => {
    if (multiTab) {
      setDynamicTitle(tabInfos[activeUrl]?.dynamicTitle ?? null);
    }
  }, [multiTab, setDynamicTitle, tabInfos, activeUrl]);

  useEffect(() => {
    if (!multiTab) {
      setHeaderTabs(null);
      return undefined;
    }
    setHeaderTabs({
      tabs: entries.map((e, i) => {
        const info = tabInfos[tabKeys[i]];
        return {
          label: tabLabel(e, info),
          title: e.url,
          icon: info?.favicon ?? undefined,
          loading: info?.loading === true,
          audioIcon: info?.muted ? volumeOffSvg : (info?.audible ? volumeOnSvg : undefined)
        };
      }),
      active,
      onSelect: selectTab
    });
    return () => setHeaderTabs(null);
  }, [multiTab, setHeaderTabs, entries, tabKeys, tabInfos, active, selectTab]);

  useEffect(()=> {
    if(entries.length === 0) {
      const {updateActionBar, setContextMenuFactory, setDynamicTitle} = widgetApi;
      setContextMenuFactory(createContextMenuFactory(null, widgetApi, '', 0, false, () => undefined));
      updateActionBar(createActionBarItems(null, widgetApi, '', 0, false, () => undefined));
      setDynamicTitle(null);
    }
  }, [widgetApi, entries.length]);

  if (entries.length === 0) {
    return <div className={styles['not-configured']}>
      No URL configured. Enter a URL in the widget settings.
    </div>
  }

  if (!multiTab) {
    return <Webview key={requireRestart} onRequireRestart={doRestart} {...props} settings={{...settings, url: entries[0].url}}></Webview>
  }

  return <div className={styles['tabs-panes']}>
      {paneOrder.map(k => tabKeys.indexOf(k)).map(i => (
        <div
          key={`${requireRestart}:${tabKeys[i]}`}
          className={styles['tab-pane']}
          style={i === active ? undefined : {visibility: 'hidden'}}
          aria-hidden={i !== active}
          {...{ inert: i !== active ? true : undefined }}
        >
          <Webview
            {...props}
            settings={{...settings, url: entries[i].url}}
            widgetApi={i === active ? activeApi : inactiveApi}
            onRequireRestart={doRestart}
            onTabInfo={tabInfoHandlers[i]}
            onSelectTab={selectTab}
            tabIdx={i}
            partitionSuffix={dupSuffixes[i]}
          ></Webview>
        </div>
      ))}
    </div>
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
