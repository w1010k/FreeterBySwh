/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ContextMenuEvent, ReactComponent, SvgIcon, WidgetReactComponentProps, arrDown14Svg, arrUp14Svg, close14Svg, releaseInertFocus } from '@/widgets/appModules';
import { createSettingsState, getTabDups, getTabTitleMode, renamedTab, Settings, TabTitleMode, tabTitleModeLabels, tabTitleModes, withAddedTab, withMovedTab, withTabChanged } from './settings';
import { moveItemInList } from '@/base/list';
import { maxTempTabs, rememberTempTabs, TempTab, tempTabKey, useTempTabs } from './tempTabs';
import { useStoredValue } from '@/widgets/storedValue';
import styles from './widget.module.scss';
import { CSSProperties, FocusEvent, KeyboardEvent, RefObject, useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from 'react';
import { createActionBarItems } from '@/widgets/webpage/actionBar';
import { describeSitePermissionQuestion, SitePermissionAnswer, SitePermissionQuestion } from '@common/base/sitePermission';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { createContextMenuFactory } from '@/widgets/webpage/contextMenu';
import { ContextMenuEvent as ElectronContextMenuEvent } from 'electron';
import { createPartition } from '@/widgets/webpage/partition';
import {
  blankUrl, canGoBack, canGoForward, canGoHome, goBack, goForward, goHome, hintNewTab,
  isTabUrl, isWebUrl, labelAddTempTab, labelCloseTab, labelMakeTabFixed, labelMuteTab, labelNewTab, labelReloadTab, labelRenameTab,
  labelReopenTab, labelTabTitle, labelUnmuteTab, labelUnreadBadge, newTabUrlOf, reload, setAudioMuted, zoomReset, zoomStepIn, zoomStepOut
} from '@/widgets/webpage/actions';
import { usePageUnread, usePublishedUnread } from './unread';
import { createUnreadBadge, UnreadBadge, UnreadSource } from '@/base/unread';
import { MenuItems } from '@common/base/menu';
import { WebpageExposedApi } from '@/widgets/interfaces';
import { describeBlockedWindow, WebpageWindowBlockedEventDetail } from '@/widgets/webpage/windowBlockedEvents';
import { volumeOffSvg, volumeOnSvg } from '@/widgets/webpage/icons';
import { injectGuestScripts, useGuestPage } from '@/widgets/webpage/guestPage';
import { createPageCss } from '@/widgets/webpage/pageCss';
import { useArmedNotice } from '@/widgets/webpage/armedNotice';
import { PermissionBar } from '@/widgets/webpage/permissionBar';
import { askingBadge, createSitePermissionMenu, guestIdOf, useWebpagePermissions } from '@/widgets/webpage/sitePermissions';
import { usePageTranslation } from '@/widgets/webpage/pageTranslation';
import { clearAiChat, markAiStopping, openAiPanel, openAsk, retryAi, sayToAi, takeAiTabRequests, useAiChat } from '@/widgets/webpage/aiChat';
import { AiSplit } from '@/widgets/webpage/aiSplit';
import { AiPanel } from '@/widgets/webpage/aiPanel';
import { usePastedAddress } from '@/widgets/webpage/pastedAddress';
import clsx from 'clsx';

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
   * closure).
   */
  onSelectTab: (tabIdx: number) => void;
  tabIdx: number;
  /** The URLs of all tabs, and the action that adds the open page to them. */
  tabUrls: readonly string[];
  onAddTab: (url: string) => void;
  /**
   * The address the page loads first. It differs from `settings.url` (the start page) for a temporary tab that was made
   * fixed or came back after some browsing.
   */
  startUrl: string;
  /** Opens a temporary tab from the tab `openerIdx`. Returns false when no more can be opened. */
  onOpenTempTab: (openerIdx: number, url: string, show: boolean) => boolean;
  canOpenTempTab: boolean;
  /** Undefined when there is no closed tab to bring back. */
  onReopenTab?: () => void;
  /** Turns the unread badge of this page on and off. Given only without a tab bar, whose menu does it otherwise. */
  onToggleUnread?: () => void;
  /** Opens this page once more, in a temporary tab. Given only without a tab bar, too. */
  onOpenAgain?: () => void;
  hideUnread: boolean;
  /** Where this page puts what the tab menu can do with it, under `paneId`, while it is ready. */
  paneActions: RefObject<Map<number, PaneActions>>;
  paneId: number;
  /** Not in the settings preview. */
  aiPanel?: { isOpen: boolean; onToggle: () => void };
  /** The AI works on the page: the mouse and the keys of the user do not reach it. */
  isLocked: boolean;
  /** There is no page yet: the tab around it takes the mouse and the keys. */
  isEmpty: boolean;
  startsMuted: boolean;
}

/** The new tab can be out of view when there are many, so a short notice tells it. */
const tabAddedNoticeMs = 2000;

function createExposedApi(ref: { current: Electron.WebviewTag | null }, url: string, showTab: () => void): WebpageExposedApi {
  return {
    openUrl: (nextUrl: string) => {
      const safeUrl = sanitizeUrl(nextUrl);
      if (safeUrl) {
        showTab();
        ref.current?.loadURL(safeUrl).catch(() => undefined);
      }
    },
    getUrl: () => url,
  };
}

function Webview({
  settings, widgetApi, onRequireRestart, onTabInfo, partitionSuffix, onSelectTab, tabIdx, tabUrls, onAddTab, startUrl, onOpenTempTab, canOpenTempTab,
  onReopenTab, onToggleUnread, onOpenAgain, hideUnread, paneActions, paneId, aiPanel, isLocked, isEmpty, startsMuted, env, id
}: WebviewProps) {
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
  /** The title and navigation events repeat: one `page_visit` for each URL. */
  const lastLoggedUrlRef = useRef<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webviewIsReady, setWebviewIsReady] = useState(false);
  const [autoReloadStopped, setAutoReloadStopped] = useState(false);
  const [pageCss] = useState(createPageCss);
  /**
   * The webview keeps this through reloads and navigation, so it is set when it changes and when the webview is first
   * ready.
   */
  const [audioMuted, setAudioMutedState] = useState(startsMuted);
  const [findOpen, setFindOpen] = useState(false);
  const [blockedWindow, setBlockedWindow] = useState<WebpageWindowBlockedEventDetail | null>(null);
  const blockedQuietUntilRef = useRef(0);
  const [guestId, setGuestId] = useState<number | null>(null);
  const { question, entries: permissionEntries } = useWebpagePermissions(guestId);
  const blockedNoticeRef = useRef<HTMLDivElement>(null);
  /** Waits again after a permission question covered the notice. */
  const blockedArmed = useArmedNotice(blockedNoticeRef, question ? null : blockedWindow);
  const { sitePermissions } = widgetApi;
  const sitePermissionItems = useMemo(() => createSitePermissionMenu(permissionEntries, (site, kind, decision) => {
    if (guestId !== null) {
      sitePermissions.change(guestId, site, kind, decision);
    }
  }), [permissionEntries, guestId, sitePermissions]);
  useEffect(() => { onTabInfo?.({ guestId, question, sitePermissionItems }); }, [onTabInfo, guestId, question, sitePermissionItems]);
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<{ active: number; total: number }>({ active: 0, total: 0 });
  const findInputRef = useRef<HTMLInputElement>(null);

  const sanitUrl = useMemo(() => sanitizeUrl(startUrl), [startUrl]);
  const sanitUA = useMemo(() => userAgent.trim(), [userAgent]);

  const showTabRef = useRef(() => undefined as void);
  useEffect(() => { showTabRef.current = () => onSelectTab(tabIdx); }, [onSelectTab, tabIdx]);
  useEffect(() => {
    exposeApi(createExposedApi(webviewRef, url, () => showTabRef.current()));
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

  useEffect(() => {
    const actions = paneActions.current;
    const webviewEl = webviewRef.current;
    if (!webviewIsReady || !webviewEl) {
      return undefined;
    }
    actions.set(paneId, {
      toggleMute,
      reload: () => reload(webviewEl),
      goBack: () => canGoBack(webviewEl) && goBack(webviewEl),
      goForward: () => canGoForward(webviewEl) && goForward(webviewEl)
    });
    return () => { actions.delete(paneId); };
  }, [paneActions, paneId, toggleMute, webviewIsReady]);

  /** Selects the text when the bar is open already, as browsers do. */
  const openFind = useCallback(() => {
    setFindOpen(true);
    findInputRef.current?.focus();
    findInputRef.current?.select();
  }, []);
  const closeFind = useCallback(() => {
    setFindOpen(false);
    setFindQuery('');
    setFindResult({ active: 0, total: 0 });
    (isEmpty ? webviewRef.current?.parentElement : webviewRef.current)?.focus();
  }, [isEmpty]);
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

  const translation = usePageTranslation(webviewRef, widgetApi.translate.translateTexts);
  const { on: translated, status: translateStatus, toggle: toggleTranslate } = translation;

  const [tabAdded, setTabAdded] = useState(0);
  const addTab = useCallback((pageUrl: string) => {
    onAddTab(pageUrl);
    setTabAdded(count => count + 1);
  }, [onAddTab]);
  useEffect(() => {
    if (tabAdded === 0) {
      return undefined;
    }
    const timer = setTimeout(() => setTabAdded(0), tabAddedNoticeMs);
    return () => clearTimeout(timer);
  }, [tabAdded]);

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
        actionBar,
        tabUrls,
        addTab,
        aiPanel
      )
    ),
    [autoReload, autoReloadStopped, updateActionBar, url, webviewIsReady, widgetApi, audioMuted, toggleMute, openFind, customActions,
      translated, toggleTranslate, actionBar, tabUrls, addTab, aiPanel]
  );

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
        toggleTranslate,
        canOpenTempTab ? linkUrl => { onOpenTempTab(tabIdx, linkUrl, false); } : undefined,
        onReopenTab,
        onToggleUnread && { shown: !hideUnread, onToggle: onToggleUnread },
        sitePermissionItems,
        onOpenAgain
      )
    )

    return undefined;
  }, [setContextMenuFactory, webviewIsReady, widgetApi, url, autoReload, autoReloadStopped, translated, toggleTranslate, canOpenTempTab, onOpenTempTab, tabIdx,
    onReopenTab, onToggleUnread, onOpenAgain, hideUnread, sitePermissionItems])

  /** An effect event, so the effect that adds the listeners does not depend on `widgetApi`. */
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

    /** Turns the event of Electron into the `contextmenu` event the menu of the widget waits for. */
    const handleContextMenu = (e: ElectronContextMenuEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const evt = new MouseEvent('contextmenu', {bubbles: true}) as ContextMenuEvent;
      evt.contextData = e.params;
      webviewEl.dispatchEvent(evt);
    }
    /**
     * With the address, which users often want to see. Cleared on unmount, or a restarted webview would show the old
     * title for a moment.
     */
    const publishTitle = () => {
      const curUrl = webviewEl.getURL ? webviewEl.getURL() : '';
      const curTitle = webviewEl.getTitle ? webviewEl.getTitle() : '';
      const parts = [curTitle, curUrl].filter(s => s && s.trim() !== '' && s !== blankUrl);
      const dynTitle = parts.length > 0 ? parts.join(' — ') : null;
      setDynamicTitle(dynTitle);
      onTabInfo?.({pageTitle: curTitle, dynamicTitle: dynTitle, pageUrl: curUrl});
      if (curUrl && curUrl !== blankUrl && curUrl !== lastLoggedUrlRef.current) {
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
    if (webviewIsReady && webviewRef.current) {
      pageCss.set(webviewRef.current, injectedCSS);
    }
  }, [injectedCSS, pageCss, webviewIsReady]);

  useEffect(() => refreshActions(), [refreshActions]);

  const handleDomReady = useEffectEvent((webviewEl: Electron.WebviewTag) => {
    setWebviewIsReady(true);
    setGuestId(guestIdOf(webviewEl));
    refreshActions();
    pageCss.pageReady(webviewEl, injectedCSS);
    if (injectedJS) {
      webviewEl.executeJavaScript(injectedJS).catch(() => undefined);
    }
    injectGuestScripts(webviewEl);
    translation.pageReady();
  });
  /** Back and forward can only be asked for, so the action bar is made again. A notice is about the page that was left. */
  const handlePageMoved = useEffectEvent((e: Event) => {
    refreshActions();
    if (e.type === 'did-navigate') {
      setBlockedWindow(null);
    }
  });
  useEffect(() => {
    const webviewEl = webviewRef.current;
    if (!webviewEl) {
      return undefined;
    }
    const onDomReady = () => handleDomReady(webviewEl);
    const onPageMoved = (e: Event) => handlePageMoved(e);
    const moveEvents = ['did-navigate', 'did-frame-navigate', 'did-navigate-in-page', 'did-finish-load'];
    webviewEl.addEventListener('dom-ready', onDomReady);
    moveEvents.forEach(type => webviewEl.addEventListener(type, onPageMoved));
    return () => {
      webviewEl.removeEventListener('dom-ready', onDomReady);
      moveEvents.forEach(type => webviewEl.removeEventListener(type, onPageMoved));
    };
  }, []);

  useGuestPage(webviewRef, webviewIsReady, {
    onZoom: direction => {
      const webviewEl = webviewRef.current;
      if (webviewEl) {
        (direction === 'in' ? zoomStepIn : direction === 'out' ? zoomStepOut : zoomReset)(webviewEl);
      }
    },
    onGoHome: () => {
      const webviewEl = webviewRef.current;
      if (webviewEl && canGoHome(webviewEl, url)) {
        goHome(webviewEl, url);
      }
    },
    onFind: openFind,
    /** Keeps the first notice: a later request must not change the address under the click of the user. */
    onWindowBlocked: detail => {
      if (Date.now() >= blockedQuietUntilRef.current) {
        setBlockedWindow(prev => prev ?? detail);
      }
    },
    onNotificationClick: () => {
      revealWidget();
      onSelectTab(tabIdx);
    },
    onNewTab: ({ url: linkUrl, background }) => settings.openLinksInTab && onOpenTempTab(tabIdx, linkUrl, !background),
    onTextChange: () => translation.textChanged(),
  });

  const answerQuestion = (answer: SitePermissionAnswer) => {
    if (guestId !== null && question) {
      sitePermissions.answer(guestId, question.id, answer);
    }
  };
  const closeBlockedNotice = useCallback(() => {
    blockedQuietUntilRef.current = Date.now() + 3000;
    setBlockedWindow(null);
  }, []);
  const blockedNotice = blockedWindow ? describeBlockedWindow(blockedWindow) : null;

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
      {...{ inert: isLocked || isEmpty ? true : undefined }}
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
    {question && <PermissionBar question={question} onAnswer={answerQuestion}/>}
    {!question && blockedNotice && <div ref={blockedNoticeRef} className={styles['window-blocked']} role="status" title={blockedWindow?.url}>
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
    {!isLoading && translateStatus === 'idle' && tabAdded > 0 && <div className={styles['loading']} role="status">Added as the last fixed tab</div>}
  </>
}

const noopApiFn = () => undefined;

const aiWorkingBadge: UnreadBadge = { text: 'AI', label: 'The AI works in this tab', urgent: false };

interface TabInfo {
  guestId: number | null;
  pageUrl: string;
  pageTitle: string;
  dynamicTitle: string | null;
  favicon: string | null;
  loading: boolean;
  /** True for a muted tab as well: it goes on playing without sound, so `muted` is looked at first. */
  audible: boolean;
  muted: boolean;
  /** The permission the page waits for. */
  question: SitePermissionQuestion | null;
  sitePermissionItems: MenuItems;
}

/** The tab menu reloads and mutes hidden tabs too, so each page that is ready gives its own functions. */
interface PaneActions {
  reload: () => void;
  toggleMute: () => void;
  goBack: () => void;
  goForward: () => void;
}

interface TabEntry { url: string; name: string; titleMode: TabTitleMode; dup?: number; hideUnread: boolean }

const activeTabDataKey = 'activeTab';
const drawnButUnseen: CSSProperties = { visibility: 'visible', opacity: 0.001, pointerEvents: 'none', zIndex: -1 };

function tabLabel(entry: TabEntry, info: Partial<TabInfo> | undefined): string {
  if (entry.titleMode !== 'page' && entry.name !== '') {
    return entry.name;
  }
  if ((info?.pageUrl || entry.url) === blankUrl) {
    return labelNewTab;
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

interface Pane { id: number; tabKey: string }
interface Panes { list: readonly Pane[]; nextId: number }

/**
 * The panes in the order they are in the DOM, which never changes: a moved <webview> loads its page again. A widget with
 * one tab keeps its pane when the URL changes.
 */
function updatePanes(prev: Panes, tabKeys: readonly string[]): Panes {
  const { list, nextId } = prev;
  if (list.length === 1 && tabKeys.length === 1) {
    return list[0].tabKey === tabKeys[0] ? prev : { list: [{ ...list[0], tabKey: tabKeys[0] }], nextId };
  }
  const kept = list.filter(pane => tabKeys.includes(pane.tabKey));
  const added = tabKeys.filter(tabKey => !kept.some(pane => pane.tabKey === tabKey));
  return kept.length === list.length && added.length === 0 ? prev : {
    list: [...kept, ...added.map((tabKey, i) => ({ id: nextId + i, tabKey }))],
    nextId: nextId + added.length
  };
}

function originOf(url: string): string {
  return URL.canParse(url) ? new URL(url).origin : '';
}

const dupSuffix = (dup: number) => (dup === 0 ? '' : `:dup${dup}`);

/** A tab of the header: a fixed one from the settings, or a temporary one after them. */
interface Tab {
  entry: TabEntry;
  key: string;
  startUrl: string;
  dup: number;
  temp: TempTab | null;
}

export function WidgetComp(props: WidgetReactComponentProps<Settings>) {
  const {settings, widgetApi, id: widgetId} = props;
  const isPreview = !!props.env.isPreview;
  const entries = useMemo(
    () => [
      {url: settings.url, name: settings.urlName, titleMode: settings.urlTitleMode, dup: settings.urlDup, hideUnread: settings.urlHideUnread},
      ...settings.tabs
    ]
      .map((t): TabEntry => ({url: t.url.trim(), name: t.name.trim(), titleMode: getTabTitleMode(t), dup: t.dup, hideUnread: !!t.hideUnread}))
      .filter(e => e.url !== ''),
    [settings.url, settings.urlName, settings.urlTitleMode, settings.urlDup, settings.urlHideUnread, settings.tabs]
  );
  const fixedCount = entries.length;
  const {
    state: tempTabs, open: openTemp, replace: replaceTemp, close: closeTemp, reopen: reopenTemp, select: selectTemp, setHideUnread: setTempHideUnread
  } = useTempTabs(widgetId, isPreview);
  /**
   * Temporary tabs that were made fixed, by URL. They keep the pane key and the start address of the temporary tab, so
   * the `<webview>` and the place the user reads stay. Dropped when the webviews are made again and when the tab leaves
   * the settings: the first address of the temporary tab would open instead of the fixed one.
   */
  const [madeFixed, setMadeFixed] = useState<Record<string, TempTab>>({});
  const tabs = useMemo((): Tab[] => {
    const dups = getTabDups(entries);
    const fixed = entries.map((entry, i): Tab => {
      const dup = dups[i];
      const temp = madeFixed[entry.url];
      return temp && temp.dup === dup
        ? { entry, key: tempTabKey(temp), startUrl: temp.pageUrl ?? temp.url, dup, temp: null }
        : { entry, key: entry.url + dupSuffix(dup), startUrl: entry.url, dup, temp: null };
    });
    return fixed.length === 0 ? [] : [...fixed, ...tempTabs.list.map((temp): Tab => ({
      entry: { url: temp.url, name: '', titleMode: 'page', hideUnread: !!temp.hideUnread }, key: tempTabKey(temp), startUrl: temp.pageUrl ?? temp.url, dup: temp.dup, temp
    }))];
  }, [entries, madeFixed, tempTabs.list]);
  const multiTab = tabs.length > 1;
  const tabUrls = useMemo(() => entries.map(e => e.url), [entries]);
  if (Object.keys(madeFixed).some(url => !tabUrls.includes(url))) {
    setMadeFixed(Object.fromEntries(Object.entries(madeFixed).filter(([url]) => tabUrls.includes(url))));
  }
  const tabKeys = useMemo(() => tabs.map(tab => tab.key), [tabs]);
  const [prevPanes, setPanes] = useState<Panes>({ list: [], nextId: 1 });
  const panes = useMemo(() => updatePanes(prevPanes, tabKeys), [prevPanes, tabKeys]);
  if (panes !== prevPanes) {
    setPanes(panes);
  }
  const paneIds = useMemo(() => tabKeys.map(tabKey => panes.list.find(pane => pane.tabKey === tabKey)?.id ?? 0), [panes, tabKeys]);
  const [requireRestart, setRequireRestart] = useState(1);
  const doRestart = useCallback(() => {
    setMadeFixed({});
    setRequireRestart(n => n + 1);
  }, [])
  const {dataStorage} = widgetApi;
  /** Only a whole number: 1.5 is equal to no tab, so all tabs were hidden. */
  const { value: savedFixed, setValue: selectFixed } = useStoredValue<number>({
    dataStorage,
    storageKey: activeTabDataKey,
    isPreview,
    initial: 0,
    parse: v => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0),
    replaceUnread: true,
  });
  /** Cut to the tabs there are, not reset: after a tab in the middle is removed the choice still makes sense. */
  const activeFixed = Math.min(savedFixed, Math.max(fixedCount - 1, 0));
  const activeTempIdx = tabs.findIndex(({ temp }) => temp !== null && temp.id === tempTabs.activeId);
  const active = activeTempIdx === -1 ? activeFixed : activeTempIdx;
  const activeKey = tabKeys[active];
  /**
   * By pane id. By tab key, an address written another way (with a `/` at the end) would lose its title, because the
   * page does not load again. An id is never used twice, so what is left of a removed tab does no harm.
   */
  const [tabInfos, setTabInfos] = useState<Record<number, Partial<TabInfo>>>({});
  const chat = useAiChat(widgetId);
  const isAiShown = chat.workingGuests.includes(tabInfos[paneIds[active]]?.guestId ?? -1);

  /**
   * While a temporary tab is shown, other widgets (Web Query) get the API of the last fixed tab, and `openUrl` shows
   * that tab: the address of a temporary tab has no place for the search words.
   */
  const tabApis = useMemo(() => {
    const createApi = (isShown: boolean, isExposed: boolean) => ({
      ...widgetApi,
      setDynamicTitle: noopApiFn,
      ...(!isShown && { updateActionBar: noopApiFn, setContextMenuFactory: noopApiFn }),
      ...(!isExposed && { exposeApi: noopApiFn })
    });
    return { shownFixed: createApi(true, true), shownTemp: createApi(true, false), hiddenFixed: createApi(false, true), hidden: createApi(false, false) };
  }, [widgetApi]);
  const apiOfTab = (idx: number) => {
    if (idx === activeFixed) {
      return idx === active ? tabApis.shownFixed : tabApis.hiddenFixed;
    }
    return idx === active ? tabApis.shownTemp : tabApis.hidden;
  };
  const tabInfoHandlers = useMemo(
    () => new Map(panes.list.map(({ id }) => [id, (patch: Partial<TabInfo>) => setTabInfos(prev => ({...prev, [id]: {...prev[id], ...patch}}))])),
    [panes]
  );

  const {setDynamicTitle, setHeaderTabs, setUnread, updateSettings} = widgetApi;
  const dynamicTitle = tabInfos[paneIds[active]]?.dynamicTitle ?? null;
  useEffect(() => {
    setDynamicTitle(dynamicTitle);
  }, [setDynamicTitle, dynamicTitle]);
  useEffect(() => () => setDynamicTitle(null), [setDynamicTitle]);

  const pageUrlOf = useCallback((idx: number) => {
    const pageUrl = tabInfos[paneIds[idx]]?.pageUrl ?? '';
    return isWebUrl(pageUrl) ? pageUrl : tabs[idx].startUrl;
  }, [tabInfos, paneIds, tabs]);
  useEffect(() => {
    if (!isPreview) {
      rememberTempTabs(widgetId, {
        ...tempTabs,
        list: tabs.flatMap(({ temp }, i) => (temp ? [{ ...temp, pageUrl: pageUrlOf(i), muted: undefined }] : []))
      });
    }
  }, [isPreview, widgetId, tempTabs, tabs, pageUrlOf]);

  const selectTab = useCallback((idx: number) => {
    if (idx < fixedCount) {
      selectFixed(idx);
    }
    selectTemp(tabs[idx]?.temp?.id ?? null);
  }, [fixedCount, selectFixed, selectTemp, tabs]);
  /** An empty tab has no site, so it does not take this from another empty tab. */
  const hidesUnread = useCallback((url: string, dup: number) => (
    url !== blankUrl && tabs.some((tab, i) => tab.entry.hideUnread && tab.dup === dup && originOf(pageUrlOf(i)) === originOf(url))
  ), [tabs, pageUrlOf]);
  const openTempTab = useCallback((openerIdx: number, url: string, show: boolean) => {
    const { dup, key } = tabs[openerIdx];
    return openTemp({ url, dup, openerKey: key, hideUnread: hidesUnread(url, dup) }, show);
  }, [openTemp, tabs, hidesUnread]);

  const shownPane = useRef<HTMLDivElement>(null);
  /**
   * The empty tab that had the focus: the pane has lost it when its page comes, which then gets it. Used once, or the
   * page would take the focus from the AI panel when the AI is done.
   */
  const focusedEmptyKey = useRef<string | null>(null);
  const isEmptyTab = useCallback((idx: number) => !!tabs[idx]?.temp && pageUrlOf(idx) === blankUrl, [tabs, pageUrlOf]);
  const isEmptyShown = isEmptyTab(active);
  const takesPaste = isEmptyShown && !isAiShown;
  const [focusAsked, askFocus] = useReducer((count: number) => count + 1, 0);
  const focusShownTab = useEffectEvent(() => {
    const pageEl = shownPane.current?.querySelector<HTMLElement>('webview');
    (isEmptyShown ? shownPane.current : pageEl)?.focus();
  });
  useEffect(() => {
    if (focusAsked > 0) {
      focusShownTab();
    }
  }, [focusAsked]);
  useEffect(() => {
    const focusedEl = document.activeElement;
    releaseInertFocus();
    const isPageFocused = focusedEl?.tagName === 'WEBVIEW' && shownPane.current?.contains(focusedEl);
    const isFocusLost = focusedEl === document.body || focusedEl === shownPane.current;
    if (takesPaste ? isPageFocused : focusedEmptyKey.current === activeKey && isFocusLost && !isAiShown) {
      focusShownTab();
    }
    if (!takesPaste) {
      focusedEmptyKey.current = null;
    }
  }, [activeKey, isAiShown, takesPaste]);
  usePastedAddress(shownPane, takesPaste, url => {
    const { temp, dup } = tabs[active];
    if (temp) {
      const isUnreadOff = temp.hideUnread && temp.aiRequest === undefined;
      const { muted } = tabInfos[paneIds[active]] ?? {};
      replaceTemp(temp.id, { url, dup, openerKey: temp.openerKey, hideUnread: isUnreadOff || hidesUnread(url, dup), muted });
      askFocus();
    }
  });
  /** Only an empty tab takes the focus, for the paste. */
  const selectTabByUser = useCallback((idx: number) => {
    selectTab(idx);
    if (isEmptyTab(idx)) {
      askFocus();
    }
  }, [selectTab, isEmptyTab]);
  const { ai } = widgetApi;
  const aiAsk = openAsk(chat);
  const { isOpen: isAiOpen } = chat;
  const takesAiFocus = useRef(false);
  const aiPanel = useMemo(() => (isPreview ? undefined : {
    isOpen: isAiOpen,
    onToggle: () => {
      takesAiFocus.current = !isAiOpen;
      openAiPanel(widgetId, !isAiOpen);
    }
  }), [isPreview, widgetId, isAiOpen]);
  const canOpenTempTab = !isPreview && tempTabs.list.length < maxTempTabs;
  const { getNewTabUrl } = widgetApi;
  const newTabHint = hintNewTab(widgetApi.process.getProcessInfo().isMac);
  const addNewTab = useCallback(() => {
    const url = newTabUrlOf(getNewTabUrl());
    if (openTempTab(active, url, true) && url === blankUrl) {
      askFocus();
    }
  }, [openTempTab, active, getNewTabUrl]);
  const openAgain = useCallback((idx: number) => { openTempTab(idx, pageUrlOf(idx), true); }, [openTempTab, pageUrlOf]);
  const openOnlyTabAgain = useCallback(() => openAgain(0), [openAgain]);
  /**
   * Goes back to the tab that opened it, or to the one on the left. The AI passes `selectTab`, which leaves the focus
   * alone: the user may be typing in the panel.
   */
  const closeTab = useCallback((idx: number, select = selectTabByUser) => {
    const { temp } = tabs[idx];
    if (temp) {
      const pageUrl = pageUrlOf(idx);
      closeTemp(temp.id, pageUrl === blankUrl ? undefined : pageUrl);
      if (idx === active) {
        const openerIdx = tabKeys.indexOf(temp.openerKey);
        select(openerIdx === -1 ? idx - 1 : openerIdx);
      }
    }
  }, [tabs, tabKeys, active, closeTemp, selectTabByUser, pageUrlOf]);

  const guestIdOf = (idx: number) => tabInfos[paneIds[idx]]?.guestId ?? null;
  const tabOfGuest = (guestId: number) => paneIds.findIndex(id => tabInfos[id]?.guestId === guestId);
  const isAiWorkingIn = (idx: number) => {
    const guestId = guestIdOf(idx);
    return guestId !== null && chat.workingGuests.includes(guestId);
  };
  /** The new tab has the login session of the tab the AI works in, and the user stays where they are. */
  const serveAi = useEffectEvent(() => {
    const { tabRequests, tabsToClose } = takeAiTabRequests(widgetId);
    tabsToClose.map(tabOfGuest).filter(idx => idx !== -1).forEach(idx => closeTab(idx, selectTab));
    for (const { requestId, openerId } of tabRequests) {
      const openerIdx = tabOfGuest(openerId);
      const { dup, key } = tabs[openerIdx === -1 ? active : openerIdx];
      if (!openTemp({ url: blankUrl, dup, openerKey: key, hideUnread: true, aiRequest: requestId }, false)) {
        ai.tabOpened(requestId, null);
      }
    }
  });
  const aiWants = chat.tabRequests.length + chat.tabsToClose.length > 0;
  useEffect(() => {
    if (aiWants && !isPreview) {
      serveAi();
    }
  }, [aiWants, isPreview]);
  const answeredAiRequests = useRef(new Set<number>());
  useEffect(() => {
    tabs.forEach(({ temp }, i) => {
      const guestId = tabInfos[paneIds[i]]?.guestId ?? null;
      if (temp?.aiRequest !== undefined && guestId !== null && !answeredAiRequests.current.has(temp.aiRequest)) {
        answeredAiRequests.current.add(temp.aiRequest);
        ai.tabOpened(temp.aiRequest, guestId);
      }
    });
  }, [ai, tabs, tabInfos, paneIds]);

  /**
   * The user stays in the shown tab, or they would lose their place. Its number is saved again all the same: a high
   * number saved when there were more tabs would make the new tab the active one. The settings and the temporary tab
   * must change in one render: between two, the pane would go and be made again.
   */
  const fixPage = useCallback((idx: number, url: string) => {
    const { temp, dup, entry } = tabs[idx];
    updateSettings(prev => ({ ...withAddedTab(createSettingsState(prev), url, dup, entry.hideUnread) }));
    if (temp) {
      setMadeFixed(prev => ({ ...prev, [url]: temp }));
      closeTemp(temp.id);
    }
    if (temp && idx === active) {
      selectTemp(null);
      selectFixed(fixedCount);
    } else {
      selectFixed(activeFixed);
    }
  }, [updateSettings, tabs, active, activeFixed, fixedCount, selectFixed, closeTemp, selectTemp]);
  const addTab = useCallback((url: string) => fixPage(active, url), [fixPage, active]);
  /** Moves the number of the active tab along, or another page would be shown. */
  const moveTab = useCallback((from: number, to: number) => {
    updateSettings(prev => ({ ...withMovedTab(createSettingsState(prev), from, to) }));
    selectFixed(moveItemInList([...Array(fixedCount).keys()], from, to).indexOf(activeFixed));
  }, [updateSettings, selectFixed, fixedCount, activeFixed]);

  const paneActions = useRef(new Map<number, PaneActions>());
  /**
   * `titleMode`: what the tab shows when the name is saved. Custom Name on a tab without a name and Rename on an Icon
   * Only tab both ask for a name, and the mode of the tab does not tell them apart.
   */
  const [renaming, setRenaming] = useState<{ key: string; titleMode: 'custom' | 'icon' } | null>(null);
  const changeTab = useCallback((idx: number, change: Parameters<typeof withTabChanged>[2]) => {
    updateSettings(prev => ({ ...withTabChanged(createSettingsState(prev), idx, change) }));
  }, [updateSettings]);
  const pageUnread = usePageUnread(paneIds.map(id => ({ id, title: tabInfos[id]?.pageTitle ?? '', loading: tabInfos[id]?.loading === true })));
  const unreadSourceOf = useCallback(
    (idx: number) => [dupSuffix(tabs[idx].dup), originOf(pageUrlOf(idx)), pageUnread[paneIds[idx]]?.account ?? ''].join(' '),
    [tabs, pageUrlOf, pageUnread, paneIds]
  );
  /** For all tabs of the same site and login: with one off, the others would go on telling the same number. */
  const toggleUnread = useCallback((idx: number) => {
    const hideUnread = !tabs[idx].entry.hideUnread;
    const same = tabs.map((_tab, i) => i).filter(i => unreadSourceOf(i) === unreadSourceOf(idx));
    setTempHideUnread(same.flatMap(i => tabs[i].temp?.id ?? []), hideUnread);
    const change = { hideUnread: hideUnread || undefined };
    updateSettings(prev => ({
      ...same.filter(i => i < fixedCount).reduce((newSettings, i) => withTabChanged(newSettings, i, change), createSettingsState(prev))
    }));
  }, [tabs, fixedCount, unreadSourceOf, updateSettings, setTempHideUnread]);
  const toggleOnlyTabUnread = useCallback(() => toggleUnread(0), [toggleUnread]);
  const partition = createPartition(settings.sessionPersist, settings.sessionScope, props.env, widgetId);
  usePublishedUnread(tabs.flatMap(({ entry }, i): UnreadSource[] => {
    const unread = entry.hideUnread ? undefined : pageUnread[paneIds[i]];
    return unread ? [{ source: partition + unreadSourceOf(i), count: unread.count, more: unread.more, forYou: unread.forYou }] : [];
  }), setUnread);

  const canReopenTab = tempTabs.closed.length > 0 && canOpenTempTab;
  /** `pageUrlOf` does not tell if the page can be fixed: for a page that is not on the web it gives the start address. */
  const menuOf = useCallback((idx: number): MenuItems => {
    const { entry, key, temp, startUrl } = tabs[idx];
    const info = tabInfos[paneIds[idx]];
    const pageUrl = info?.pageUrl || startUrl;
    const actions = paneActions.current.get(paneIds[idx]);
    return [
      { label: labelReloadTab, enabled: !!actions, doAction: async () => actions?.reload() },
      { label: info?.muted ? labelUnmuteTab : labelMuteTab, enabled: !!actions, doAction: async () => actions?.toggleMute() },
      { type: 'checkbox', label: labelUnreadBadge, checked: !entry.hideUnread, doAction: async () => toggleUnread(idx) },
      ...(info?.sitePermissionItems ?? []),
      { type: 'separator' },
      { label: labelAddTempTab, enabled: canOpenTempTab && pageUrlOf(idx) !== blankUrl, doAction: async () => openAgain(idx) },
      ...(temp
        ? [
          { label: labelMakeTabFixed, enabled: isWebUrl(pageUrl) && !isTabUrl(tabUrls, pageUrl), doAction: async () => fixPage(idx, pageUrl) },
          { label: labelCloseTab, doAction: async () => closeTab(idx) }
        ]
        : [
          { label: labelRenameTab, doAction: async () => setRenaming({ key, titleMode: entry.titleMode === 'icon' ? 'icon' : 'custom' }) },
          { label: labelTabTitle, submenu: tabTitleModes.map(titleMode => ({
            type: 'radio' as const,
            label: tabTitleModeLabels[titleMode],
            checked: entry.titleMode === titleMode,
            doAction: async () => (titleMode === 'custom' && entry.name === '' ? setRenaming({ key, titleMode }) : changeTab(idx, { titleMode }))
          })) }
        ]),
      { type: 'separator' },
      { label: labelReopenTab, enabled: canReopenTab, doAction: async () => reopenTemp() }
    ];
  }, [tabs, tabInfos, paneIds, tabUrls, fixPage, closeTab, changeTab, toggleUnread, canReopenTab, reopenTemp, canOpenTempTab, pageUrlOf, openAgain]);

  useEffect(() => {
    if (!multiTab) {
      setHeaderTabs(canOpenTempTab && fixedCount > 0
        ? { tabs: [], active: 0, onSelect: noopApiFn, onAdd: addNewTab, addTitle: labelNewTab, addHint: newTabHint }
        : null);
      return () => setHeaderTabs(null);
    }
    setHeaderTabs({
      tabs: tabs.map(({ entry, key, temp }, i) => {
        const info = tabInfos[paneIds[i]];
        const hidesTitle = entry.titleMode === 'icon' || (entry.titleMode === 'custom' && entry.name !== '');
        const unread = hidesTitle && !entry.hideUnread ? pageUnread[paneIds[i]] : undefined;
        const question = i === active ? null : info?.question;
        const isAiHere = chat.workingGuests.includes(info?.guestId ?? -1);
        const aiBadge = !isAiHere ? undefined : aiAsk ? askingBadge : aiWorkingBadge;
        const label = tabLabel(entry, info);
        const pageUrl = temp ? pageUrlOf(i) : entry.url;
        const tabUrl = pageUrl === blankUrl ? label : pageUrl;
        return {
          label,
          title: question ? `${tabUrl}\n${describeSitePermissionQuestion(question)}` : tabUrl,
          icon: info?.favicon ?? undefined,
          iconOnly: entry.titleMode === 'icon',
          loading: info?.loading === true,
          audioIcon: info?.muted ? volumeOffSvg : (info?.audible ? volumeOnSvg : undefined),
          badge: question ? askingBadge : aiBadge ?? (unread && createUnreadBadge(unread)),
          rename: key === renaming?.key ? {
            value: entry.name,
            onDone: name => {
              setRenaming(null);
              if (name !== null) {
                changeTab(i, renamedTab(name, renaming.titleMode, entry.titleMode));
              }
            }
          } : undefined,
          closable: temp !== null,
          movable: temp === null
        };
      }),
      active,
      onSelect: selectTabByUser,
      menuOf,
      onMove: moveTab,
      onClose: idx => closeTab(idx),
      onAdd: canOpenTempTab ? addNewTab : undefined,
      addTitle: labelNewTab,
      addHint: newTabHint
    });
    return () => setHeaderTabs(null);
  }, [multiTab, setHeaderTabs, tabs, fixedCount, paneIds, tabInfos, active, selectTabByUser, moveTab, closeTab, canOpenTempTab, addNewTab, newTabHint,
    pageUrlOf, menuOf, renaming, changeTab, pageUnread, chat.workingGuests, aiAsk]);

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

  const paneStyle = (idx: number) => {
    if (idx === active) {
      return undefined;
    }
    return isAiWorkingIn(idx) ? drawnButUnseen : { visibility: 'hidden' as const };
  };
  const isAiHere = isAiWorkingIn(active);
  const emptyPaneProps = {
    role: 'group',
    'aria-label': labelNewTab,
    tabIndex: 0,
    onFocus: (e: FocusEvent<HTMLDivElement>) => { focusedEmptyKey.current = e.target === e.currentTarget ? activeKey : null; },
    onBlur: () => { focusedEmptyKey.current = null; },
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.shiftKey) {
        return;
      }
      const move = ({ ArrowLeft: 'goBack', ArrowRight: 'goForward' } as const)[e.key];
      if (move && e.altKey) {
        paneActions.current.get(paneIds[active])?.[move]();
      } else if (e.key === 'Delete' && !e.altKey) {
        closeTab(active);
      }
    }
  };
  const stopAi = () => {
    markAiStopping(widgetId);
    ai.stop();
  };

  return <AiSplit
    widgetApi={widgetApi}
    isPreview={isPreview}
    panel={!isPreview && chat.isOpen && <AiPanel
      chat={chat}
      takeFocus={() => {
        const takes = takesAiFocus.current;
        takesAiFocus.current = false;
        return takes;
      }}
      onSend={text => {
        sayToAi(widgetId, text, ai.close);
        ai.send(text, guestIdOf(active));
      }}
      onStop={stopAi}
      onAnswer={(askId, isAllowed) => { ai.answer(askId, isAllowed); }}
      onNewChat={() => {
        ai.close();
        clearAiChat(widgetId);
      }}
      onClose={() => openAiPanel(widgetId, false)}
      onRetry={() => {
        const text = retryAi(widgetId);
        if (text !== null) {
          ai.send(text, guestIdOf(active));
        }
      }}
      onReload={ai.reload}
      onOpenGuide={url => { widgetApi.shell.openExternalUrl(url); }}
    />}
  >
      {panes.list.map(({ id, tabKey }) => ({ id, i: tabKeys.indexOf(tabKey) })).map(({ id, i }) => (
        <div
          key={`${requireRestart}:${id}`}
          className={clsx(styles['tab-pane'], pageUrlOf(i) === blankUrl && styles['tab-pane-blank'])}
          style={paneStyle(i)}
          aria-hidden={i !== active}
          {...{ inert: i !== active ? true : undefined }}
          ref={i === active ? shownPane : undefined}
          {...(i === active && takesPaste && emptyPaneProps)}
        >
          <Webview
            {...props}
            settings={{...settings, url: tabs[i].entry.url, ...((isAiWorkingIn(i) || tabs[i].temp?.aiRequest !== undefined) && {autoReload: 0})}}
            startUrl={tabs[i].startUrl}
            widgetApi={apiOfTab(i)}
            onRequireRestart={doRestart}
            onTabInfo={tabInfoHandlers.get(id)}
            onSelectTab={selectTab}
            tabIdx={i}
            partitionSuffix={dupSuffix(tabs[i].dup)}
            tabUrls={tabUrls}
            onAddTab={addTab}
            onOpenTempTab={openTempTab}
            canOpenTempTab={canOpenTempTab}
            onReopenTab={canReopenTab ? reopenTemp : undefined}
            onToggleUnread={multiTab ? undefined : toggleOnlyTabUnread}
            onOpenAgain={multiTab || !canOpenTempTab ? undefined : openOnlyTabAgain}
            hideUnread={tabs[i].entry.hideUnread}
            paneActions={paneActions}
            paneId={id}
            aiPanel={aiPanel}
            isLocked={i === active && isAiHere}
            isEmpty={i === active && takesPaste}
            startsMuted={!!tabs[i].temp?.muted && tabInfos[id]?.muted !== false}
          ></Webview>
        </div>
      ))}
      {isAiHere && <div className={styles['ai-working']}>
        <div className={styles['ai-working-bar']} role="status">
          <span>The AI is working in this tab</span>
          <button type="button" disabled={chat.isStopping} onClick={stopAi}>{chat.isStopping ? 'Stopping…' : 'Stop and take over'}</button>
        </div>
      </div>}
  </AiSplit>
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
