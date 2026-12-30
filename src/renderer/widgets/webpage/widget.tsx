/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ContextMenuEvent, ReactComponent, SvgIcon, WidgetReactComponentProps, arrDown14Svg, arrUp14Svg, close14Svg, releaseInertFocus } from '@/widgets/appModules';
import { createSettingsState, getTabDups, getTabTitleMode, Settings, TabTitleMode, withAddedTab, withMovedTab } from './settings';
import { moveItemInList } from '@/base/list';
import { maxTempTabs, rememberTempTabs, TempTab, tempTabKey, useTempTabs } from './tempTabs';
import { useStoredValue } from '@/widgets/storedValue';
import styles from './widget.module.scss';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { createActionBarItems } from '@/widgets/webpage/actionBar';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { createContextMenuFactory } from '@/widgets/webpage/contextMenu';
import { ContextMenuEvent as ElectronContextMenuEvent } from 'electron';
import { createPartition } from '@/widgets/webpage/partition';
import { labelAddTempTab, canGoHome, goHome, reload, setAudioMuted, zoomReset, zoomStepIn, zoomStepOut } from '@/widgets/webpage/actions';
import { WebpageExposedApi } from '@/widgets/interfaces';
import { describeBlockedWindow, WebpageWindowBlockedEventDetail } from '@/widgets/webpage/windowBlockedEvents';
import { volumeOffSvg, volumeOnSvg } from '@/widgets/webpage/icons';
import { injectGuestScripts, useGuestPage } from '@/widgets/webpage/guestPage';
import { createPageCss } from '@/widgets/webpage/pageCss';
import { usePageTranslation } from '@/widgets/webpage/pageTranslation';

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
}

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
  settings, widgetApi, onRequireRestart, onTabInfo, partitionSuffix, onSelectTab, tabIdx, tabUrls, onAddTab, startUrl, onOpenTempTab, canOpenTempTab, env, id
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
  const lastLoggedUrlRef = useRef<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webviewIsReady, setWebviewIsReady] = useState(false);
  const [autoReloadStopped, setAutoReloadStopped] = useState(false);
  const [pageCss] = useState(createPageCss);
  const [audioMuted, setAudioMutedState] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [blockedWindow, setBlockedWindow] = useState<WebpageWindowBlockedEventDetail | null>(null);
  const [armedNotice, setArmedNotice] = useState<WebpageWindowBlockedEventDetail | null>(null);
  const blockedArmed = blockedWindow !== null && armedNotice === blockedWindow;
  const blockedQuietUntilRef = useRef(0);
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
        addTab
      )
    ),
    [autoReload, autoReloadStopped, updateActionBar, url, webviewIsReady, widgetApi, audioMuted, toggleMute, openFind, customActions,
      translated, toggleTranslate, actionBar, tabUrls, addTab]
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
        canOpenTempTab ? linkUrl => { onOpenTempTab(tabIdx, linkUrl, false); } : undefined
      )
    )

    return undefined;
  }, [setContextMenuFactory, webviewIsReady, widgetApi, url, autoReload, autoReloadStopped, translated, toggleTranslate, canOpenTempTab, onOpenTempTab, tabIdx])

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
      onTabInfo?.({pageTitle: curTitle, dynamicTitle: dynTitle, pageUrl: curUrl});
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
    if (webviewIsReady && webviewRef.current) {
      pageCss.set(webviewRef.current, injectedCSS);
    }
  }, [injectedCSS, pageCss, webviewIsReady]);

  useEffect(() => refreshActions(), [refreshActions]);

  const handleDomReady = useEffectEvent((webviewEl: Electron.WebviewTag) => {
    setWebviewIsReady(true);
    refreshActions();
    pageCss.pageReady(webviewEl, injectedCSS);
    if (injectedJS) {
      webviewEl.executeJavaScript(injectedJS).catch(() => undefined);
    }
    injectGuestScripts(webviewEl);
    translation.pageReady();
  });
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
    {!isLoading && translateStatus === 'idle' && tabAdded > 0 && <div className={styles['loading']} role="status">Added as the last fixed tab</div>}
  </>
}

const noopApiFn = () => undefined;

interface TabInfo {
  pageUrl: string;
  pageTitle: string;
  dynamicTitle: string | null;
  favicon: string | null;
  loading: boolean;
  audible: boolean;
  muted: boolean;
}

interface TabEntry { url: string; name: string; titleMode: TabTitleMode; dup?: number }

const activeTabDataKey = 'activeTab';

function tabLabel(entry: TabEntry, info: Partial<TabInfo> | undefined): string {
  if (entry.titleMode !== 'page' && entry.name !== '') {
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
    () => [{url: settings.url, name: settings.urlName, titleMode: settings.urlTitleMode, dup: settings.urlDup}, ...settings.tabs]
      .map((t): TabEntry => ({url: t.url.trim(), name: t.name.trim(), titleMode: getTabTitleMode(t), dup: t.dup}))
      .filter(e => e.url !== ''),
    [settings.url, settings.urlName, settings.urlTitleMode, settings.urlDup, settings.tabs]
  );
  const fixedCount = entries.length;
  const { state: tempTabs, open: openTemp, close: closeTemp, select: selectTemp } = useTempTabs(widgetId, isPreview);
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
      entry: { url: temp.url, name: '', titleMode: 'page' }, key: tempTabKey(temp), startUrl: temp.pageUrl ?? temp.url, dup: temp.dup, temp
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
  const { value: savedFixed, setValue: selectFixed } = useStoredValue<number>({
    dataStorage,
    storageKey: activeTabDataKey,
    isPreview,
    initial: 0,
    parse: v => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0),
    replaceUnread: true,
  });
  const activeFixed = Math.min(savedFixed, Math.max(fixedCount - 1, 0));
  const activeTempIdx = tabs.findIndex(({ temp }) => temp !== null && temp.id === tempTabs.activeId);
  const active = activeTempIdx === -1 ? activeFixed : activeTempIdx;
  const activeKey = tabKeys[active];
  useEffect(() => releaseInertFocus(), [activeKey]);
  const [tabInfos, setTabInfos] = useState<Record<number, Partial<TabInfo>>>({});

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

  const {setDynamicTitle, setHeaderTabs, updateSettings} = widgetApi;
  const dynamicTitle = tabInfos[paneIds[active]]?.dynamicTitle ?? null;
  useEffect(() => {
    setDynamicTitle(dynamicTitle);
  }, [setDynamicTitle, dynamicTitle]);
  useEffect(() => () => setDynamicTitle(null), [setDynamicTitle]);

  const pageUrlOf = useCallback((idx: number) => {
    const pageUrl = tabInfos[paneIds[idx]]?.pageUrl ?? '';
    return /^https?:/i.test(pageUrl) ? pageUrl : tabs[idx].startUrl;
  }, [tabInfos, paneIds, tabs]);
  useEffect(() => {
    if (!isPreview) {
      rememberTempTabs(widgetId, {
        ...tempTabs,
        list: tabs.flatMap(({ temp }, i) => (temp ? [{ ...temp, pageUrl: pageUrlOf(i) }] : []))
      });
    }
  }, [isPreview, widgetId, tempTabs, tabs, pageUrlOf]);

  const selectTab = useCallback((idx: number) => {
    if (idx < fixedCount) {
      selectFixed(idx);
    }
    selectTemp(tabs[idx]?.temp?.id ?? null);
  }, [fixedCount, selectFixed, selectTemp, tabs]);
  const openTempTab = useCallback((openerIdx: number, url: string, show: boolean) => {
    const { dup, key } = tabs[openerIdx];
    return openTemp({ url, dup, openerKey: key }, show);
  }, [openTemp, tabs]);
  const canOpenTempTab = !isPreview && tempTabs.list.length < maxTempTabs;
  const closeTab = useCallback((idx: number) => {
    const { temp } = tabs[idx];
    if (temp) {
      closeTemp(temp.id);
      if (idx === active) {
        const openerIdx = tabKeys.indexOf(temp.openerKey);
        selectTab(openerIdx === -1 ? idx - 1 : openerIdx);
      }
    }
  }, [tabs, tabKeys, active, closeTemp, selectTab]);

  const addTab = useCallback((url: string) => {
    const { temp, dup } = tabs[active];
    updateSettings(prev => ({ ...withAddedTab(createSettingsState(prev), url, dup) }));
    if (temp) {
      setMadeFixed(prev => ({ ...prev, [url]: temp }));
      closeTemp(temp.id);
      selectTemp(null);
      selectFixed(fixedCount);
    } else {
      selectFixed(activeFixed);
    }
  }, [updateSettings, tabs, active, activeFixed, fixedCount, selectFixed, closeTemp, selectTemp]);
  const moveTab = useCallback((from: number, to: number) => {
    updateSettings(prev => ({ ...withMovedTab(createSettingsState(prev), from, to) }));
    selectFixed(moveItemInList([...Array(fixedCount).keys()], from, to).indexOf(activeFixed));
  }, [updateSettings, selectFixed, fixedCount, activeFixed]);

  useEffect(() => {
    if (!multiTab) {
      setHeaderTabs(null);
      return undefined;
    }
    setHeaderTabs({
      tabs: tabs.map(({ entry, temp }, i) => {
        const info = tabInfos[paneIds[i]];
        return {
          label: tabLabel(entry, info),
          title: temp ? pageUrlOf(i) : entry.url,
          icon: info?.favicon ?? undefined,
          iconOnly: entry.titleMode === 'icon',
          loading: info?.loading === true,
          audioIcon: info?.muted ? volumeOffSvg : (info?.audible ? volumeOnSvg : undefined),
          closable: temp !== null,
          movable: temp === null
        };
      }),
      active,
      onSelect: selectTab,
      onMove: moveTab,
      onClose: closeTab,
      onAdd: canOpenTempTab ? () => { openTempTab(active, pageUrlOf(active), true); } : undefined,
      addTitle: labelAddTempTab
    });
    return () => setHeaderTabs(null);
  }, [multiTab, setHeaderTabs, tabs, paneIds, tabInfos, active, selectTab, moveTab, closeTab, canOpenTempTab, openTempTab, pageUrlOf]);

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

  return <div className={styles['tabs-panes']}>
      {panes.list.map(({ id, tabKey }) => ({ id, i: tabKeys.indexOf(tabKey) })).map(({ id, i }) => (
        <div
          key={`${requireRestart}:${id}`}
          className={styles['tab-pane']}
          style={i === active ? undefined : {visibility: 'hidden'}}
          aria-hidden={i !== active}
          {...{ inert: i !== active ? true : undefined }}
        >
          <Webview
            {...props}
            settings={{...settings, url: tabs[i].entry.url}}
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
          ></Webview>
        </div>
      ))}
    </div>
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
