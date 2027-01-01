/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, CreateSettingsState, SettingsEditorReactComponentProps, ReactComponent, SettingBlock, SettingRow, SettingActions, arrDown14Svg, arrUp14Svg, delete14Svg } from '@/widgets/appModules';
import { moveItemInList } from '@/base/list';
import { debounce } from '@common/helpers/debounce';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionBarLayout } from '@/widgets/actionLayout';
import { CustomAction, sanitizeActionBarLayoutFor, sanitizeCustomActions } from '@/widgets/customActions';
import { ActionsSetting } from '@/widgets/actionsSetting';
import { builtinActionsAfterCustom, builtinActionsBeforeCustom } from './actionBar';
import { actionPresets } from './actionPresets';

const settingsSessionScopes = ['app', 'prj', 'wfl', 'wgt'] as const;
export type SettingsSessionScope = typeof settingsSessionScopes[number];
function isSettingsSessionScope(val: unknown): val is SettingsSessionScope {
  if (typeof val !== 'string') {
    return false;
  }

  if (settingsSessionScopes.indexOf(val as SettingsSessionScope)>-1) {
    return true;
  }

  return false;
}

const settingsSessionPersist = ['persist', 'temp'] as const;
export type SettingsSessionPersist = typeof settingsSessionPersist[number];
function isSettingsSessionPersist(val: unknown): val is SettingsSessionPersist {
  if (typeof val !== 'string') {
    return false;
  }

  if (settingsSessionPersist.indexOf(val as SettingsSessionPersist)>-1) {
    return true;
  }

  return false;
}

/**
 * `page`: the title of the open page. `custom`: the name the user gave. `icon`: only the favicon, with the name in the
 * tooltip. The name stays saved in `page`, for when the user comes back to it.
 */
export const tabTitleModes = ['page', 'custom', 'icon'] as const;
export type TabTitleMode = typeof tabTitleModes[number];
function sanitizeTabTitleMode(val: unknown): TabTitleMode | undefined {
  return tabTitleModes.find(mode => mode === val);
}

export interface TabSettings {
  url: string;
  name: string;
  /** What the tab shows. Tabs saved before this setting have none: see `getTabTitleMode`. */
  titleMode?: TabTitleMode;
  /**
   * The login session of this tab (`getTabDups`), saved when its place does not tell it. Dropped when the user edits
   * the URL. Or the new page would stay in a session that is not its own.
   */
  dup?: number;
  /**
   * The unread messages of this tab show nowhere: not on the tab, the workflow tab or the taskbar icon. For a site
   * whose title nearly always shows "(9+)" (D98). Dropped with the URL: it may be another site.
   */
  hideUnread?: boolean;
}

/**
 * The saved mode. Without one, a tab with a name shows the name and any other tab shows the page title. So the tabs
 * saved before this setting need no conversion.
 */
export function getTabTitleMode({ name, titleMode }: Pick<TabSettings, 'name' | 'titleMode'>): TabTitleMode {
  return titleMode ?? (name.trim() !== '' ? 'custom' : 'page');
}

function sanitizeDup(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isInteger(val) && val > 0 ? val : undefined;
}

/**
 * The number of each tab's login session: the saved one, else its place among the tabs with the same URL (0 for a URL
 * with one tab). The number is saved when a tab is dragged or a page is added from a tab of another session, so the
 * login goes with the tab. Move Up and Move Down in the settings do not save it: two tabs with the same URL that change
 * places leave their sessions behind.
 */
export function getTabDups(tabs: readonly Pick<TabSettings, 'url' | 'dup'>[]): number[] {
  const urls = tabs.map(tab => tab.url.trim());
  const saved = tabs.map(({ dup }, i) => (
    dup && !tabs.slice(0, i).some((tab, j) => urls[j] === urls[i] && tab.dup === dup) ? dup : undefined
  ));
  const used = new Set(saved.map((dup, i) => `${dup} ${urls[i]}`));
  return saved.map((savedDup, i) => {
    let dup = savedDup;
    for (let n = 0; dup === undefined; n++) {
      if (!used.has(`${n} ${urls[i]}`)) {
        dup = n;
        used.add(`${n} ${urls[i]}`);
      }
    }
    return dup;
  });
}

/** A string is a tab saved before tabs were objects: a URL, or 'url | name'. */
function sanitizeTabSetting(val: unknown): TabSettings | null {
  if (typeof val === 'string') {
    const sep = val.indexOf('|');
    if (sep < 0) {
      return { url: val.trim(), name: '' };
    }
    return { url: val.slice(0, sep).trim(), name: val.slice(sep + 1).trim() };
  }
  if (typeof val === 'object' && val !== null) {
    const { url, name, titleMode: savedMode, dup: savedDup, hideUnread } = val as Partial<Record<keyof TabSettings, unknown>>;
    const dup = sanitizeDup(savedDup);
    const titleMode = sanitizeTabTitleMode(savedMode);
    return {
      url: typeof url === 'string' ? url : '',
      name: typeof name === 'string' ? name : '',
      ...(titleMode && { titleMode }),
      ...(dup && { dup }),
      ...(hideUnread === true && { hideUnread })
    };
  }
  return null;
}

/** `dup`: the login session of the tab the page is open in. `hideUnread`: what that tab does. */
export function withAddedTab(settings: Settings, url: string, dup: number, hideUnread = false): Settings {
  return { ...settings, tabs: [...settings.tabs, { url, name: '', titleMode: 'page', ...(dup > 0 && { dup }), ...(hideUnread && { hideUnread }) }] };
}

/** The first tab has its own settings fields: these two put all tabs in one list and back. */
function allTabs({ url, urlName, urlTitleMode, urlDup, urlHideUnread, tabs }: Settings): TabSettings[] {
  return [{ url, name: urlName, titleMode: urlTitleMode, dup: urlDup, ...(urlHideUnread && { hideUnread: true }) }, ...tabs];
}
function withAllTabs(settings: Settings, [first, ...tabs]: TabSettings[]): Settings {
  return {
    ...settings, url: first.url, urlName: first.name, urlTitleMode: getTabTitleMode(first), urlDup: first.dup, urlHideUnread: first.hideUnread, tabs
  };
}
const isShown = (tab: TabSettings) => tab.url.trim() !== '';

/** `from` and `to` count the tabs the header shows. Rows without a URL are not shown: they go to the end. */
export function withMovedTab(settings: Settings, from: number, to: number): Settings {
  const all = allTabs(settings);
  const shown = all.filter(isShown);
  const dups = getTabDups(shown);
  const numbered = shown.map((tab, i): TabSettings => ({ ...tab, dup: dups[i] || undefined }));
  return withAllTabs(settings, [...moveItemInList(numbered, from, to), ...all.filter(tab => !isShown(tab))]);
}

/** `idx` counts the tabs the header shows. */
export function withTabChanged(settings: Settings, idx: number, change: Partial<Pick<TabSettings, 'name' | 'titleMode' | 'hideUnread'>>): Settings {
  const all = allTabs(settings);
  const target = all.filter(isShown)[idx];
  return target ? withAllTabs(settings, all.map(tab => (tab === target ? { ...tab, ...change } : tab))) : settings;
}

/**
 * The change that gives a tab a name and shows it as `titleMode`. An empty name goes back to the page title, unless the
 * tab showed only its icon (`prevMode`).
 */
export function renamedTab(name: string, titleMode: 'custom' | 'icon', prevMode: TabTitleMode): Pick<TabSettings, 'name' | 'titleMode'> {
  const trimmed = name.trim();
  return { name: trimmed, titleMode: trimmed !== '' ? titleMode : (prevMode === 'icon' ? 'icon' : 'page') };
}

export type CustomActionSettings = CustomAction<'js'>;

export interface Settings {
  autoReload: number;
  sessionPersist: SettingsSessionPersist;
  sessionScope: SettingsSessionScope;
  url: string;
  urlName: string;
  urlTitleMode?: TabTitleMode;
  urlDup?: number;
  urlHideUnread?: boolean;
  tabs: TabSettings[];
  /** Links that open a new tab open in a temporary tab of the widget, not in the web browser. */
  openLinksInTab: boolean;
  customActions: CustomActionSettings[];
  actionBar: ActionBarLayout;
  injectedCSS: string;
  injectedJS: string;
  userAgent: string;
}

const minAutoReloadSecs = 10;
const maxAutoReloadSecs = 24 * 60 * 60;

/**
 * 0 is off. Data edited by hand could reload without a pause: with 0.01 s, or with a value over the limit of
 * `setInterval` (about 24.8 days), which becomes 0.
 */
function sanitizeAutoReload(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= minAutoReloadSecs && val <= maxAutoReloadSecs ? val : 0;
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => {
  /**
   * Settings saved before `urlName` can have 'url | name' in `url`. Later ones are not split, so a URL with a `|` stays
   * whole.
   */
  const legacyUrl = typeof settings.urlName !== 'string' && typeof settings.url === 'string'
    ? sanitizeTabSetting(settings.url)
    : null;
  const customActions = sanitizeCustomActions(settings.customActions, 'js');
  const urlTitleMode = sanitizeTabTitleMode(settings.urlTitleMode);
  const urlDup = sanitizeDup(settings.urlDup);
  return {
    autoReload: sanitizeAutoReload(settings.autoReload),
    sessionPersist: isSettingsSessionPersist(settings.sessionPersist) ? settings.sessionPersist : 'persist',
    sessionScope: isSettingsSessionScope(settings.sessionScope) ? settings.sessionScope : 'prj',
    url: legacyUrl ? legacyUrl.url : (typeof settings.url === 'string' ? settings.url : ''),
    urlName: typeof settings.urlName === 'string' ? settings.urlName : (legacyUrl?.name ?? ''),
    ...(urlTitleMode && { urlTitleMode }),
    ...(urlDup && { urlDup }),
    ...(settings.urlHideUnread === true && { urlHideUnread: true }),
    tabs: Array.isArray(settings.tabs)
      ? settings.tabs.map(sanitizeTabSetting).filter((t): t is TabSettings => t !== null)
      : [],
    openLinksInTab: settings.openLinksInTab === true,
    customActions,
    actionBar: sanitizeActionBarLayoutFor(settings.actionBar, customActions),
    injectedCSS: typeof settings.injectedCSS === 'string' ? settings.injectedCSS : '',
    injectedJS: typeof settings.injectedJS === 'string' ? settings.injectedJS : '',
    userAgent: typeof settings.userAgent === 'string' ? settings.userAgent : '',
  };
}

/**
 * One for all text inputs of the editor: when the user goes to another input, the blur writes what waits. A URL written
 * at each key would load the page again each time. Dropped when the editor closes, or it would write into the settings
 * of the next Webpage widget.
 */
const debounceUpdate3s = debounce((fn: () => void) => fn(), 3000);

type DebouncedTextField = 'url' | 'urlName' | 'injectedJS' | 'userAgent';

function useDebouncedTextSettingUpdater(
  field: DebouncedTextField,
  setLocalValue: (val: string) => void,
  settings: Settings,
  updateSettings: (settings: Settings) => void
) {
  return useCallback((newVal: string, shouldDebounce: boolean) => {
    setLocalValue(newVal);
    const updateValInSettings = () => updateSettings({
      ...settings,
      ...(field === 'url' && newVal !== settings.url && { urlDup: undefined, urlHideUnread: undefined }),
      [field]: newVal
    })
    if (shouldDebounce) {
      debounceUpdate3s(updateValInSettings);
    } else {
      debounceUpdate3s.cancel();
      updateValInSettings();
    }
  }, [field, setLocalValue, settings, updateSettings])
}

type EditedTab = TabSettings & { titleMode: TabTitleMode };

export const tabTitleModeLabels: Record<TabTitleMode, string> = { page: 'Page Title', custom: 'Custom Name', icon: 'Icon Only' };

/**
 * For one tab. All tabs are changed with a button: on Windows an arrow key changes a closed `<select>`, so a select
 * would change all tabs at once.
 */
function TabTitleModeSelect({ label, value, onChange }: { label: string; value: TabTitleMode; onChange: (mode: TabTitleMode) => void }) {
  return <select
    aria-label={label}
    style={{flex: '0 0 auto', width: '120px'}}
    value={value}
    onChange={e => {
      const mode = sanitizeTabTitleMode(e.target.value);
      if (mode) {
        onChange(mode);
      }
    }}
  >
    {tabTitleModes.map(mode => <option key={mode} value={mode}>{tabTitleModeLabels[mode]}</option>)}
  </select>
}

export function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings} = settingsApi;

  useEffect(() => () => debounceUpdate3s.cancel(), []);

  const [url, setUrl] = useState(settings.url);
  const [urlName, setUrlName] = useState(settings.urlName);
  const [urlTitleMode, setUrlTitleMode] = useState(() => getTabTitleMode({ name: settings.urlName, titleMode: settings.urlTitleMode }));
  /**
   * The title mode is worked out once, when the editor opens: worked out from the name being typed, it would turn the
   * input off when the name is emptied.
   */
  const [tabs, setTabs] = useState<EditedTab[]>(() => settings.tabs.map(tab => ({ ...tab, titleMode: getTabTitleMode(tab) })));
  const updateTabs = useCallback((newTabs: EditedTab[], shouldDebounce: boolean) => {
    setTabs(newTabs);
    const updateValInSettings = () => updateSettings({
      ...settings,
      tabs: newTabs
    })
    if (shouldDebounce) {
      debounceUpdate3s(updateValInSettings);
    } else {
      debounceUpdate3s.cancel();
      updateValInSettings();
    }
  }, [settings, updateSettings])
  const updTab = (i: number, patch: Partial<TabSettings>, shouldDebounce: boolean) =>
    updateTabs(tabs.map((tab, _i) => i !== _i ? tab : { ...tab, ...patch }), shouldDebounce);
  /** Writes the text that waits too: written alone 3 seconds later, it would bring the old mode back. */
  const updateTitleModes = (newUrlTitleMode: TabTitleMode, newTabs = tabs) => {
    setUrlTitleMode(newUrlTitleMode);
    setTabs(newTabs);
    debounceUpdate3s.cancel();
    updateSettings({ ...settings, url, urlName, urlTitleMode: newUrlTitleMode, tabs: newTabs });
  };
  const addTab = () => updateTabs([...tabs, { url: '', name: '', titleMode: 'page' }], false);
  const deleteTab = (i: number) => updateTabs(tabs.filter((_tab, _i) => i !== _i), false);
  const moveTab = (i: number, dir: -1 | 1) => {
    const newTabs = [...tabs];
    [newTabs[i], newTabs[i + dir]] = [newTabs[i + dir], newTabs[i]];
    updateTabs(newTabs, false);
  };

  const [customActions, setCustomActions] = useState(settings.customActions);
  const updateActions = useCallback((
    newActions: CustomActionSettings[],
    newLayout: ActionBarLayout,
    shouldDebounce: boolean
  ) => {
    setCustomActions(newActions);
    const updateValInSettings = () => updateSettings({
      ...settings,
      customActions: newActions,
      actionBar: newLayout
    })
    if (shouldDebounce) {
      debounceUpdate3s(updateValInSettings);
    } else {
      debounceUpdate3s.cancel();
      updateValInSettings();
    }
  }, [settings, updateSettings])

  const tabUrlRefs = useRef<Array<HTMLInputElement | null>>([]);
  const shouldFocusLastTabRef = useRef(false);
  useLayoutEffect(() => {
    if (shouldFocusLastTabRef.current) {
      tabUrlRefs.current[tabs.length - 1]?.focus();
      shouldFocusLastTabRef.current = false;
    }
  }, [tabs.length]);
  const [injectedJs, setInjectedJs] = useState(settings.injectedJS);
  const [userAgent, setUserAgent] = useState(settings.userAgent);
  const updateUrl = useDebouncedTextSettingUpdater('url', setUrl, settings, updateSettings);
  const updateUrlName = useDebouncedTextSettingUpdater('urlName', setUrlName, settings, updateSettings);
  const updateInjectedJs = useDebouncedTextSettingUpdater('injectedJS', setInjectedJs, settings, updateSettings);
  const updateUserAgent = useDebouncedTextSettingUpdater('userAgent', setUserAgent, settings, updateSettings);
  return (
    <>
      <SettingBlock
        titleForId='webpage-url'
        title='URL'
        moreInfo='Type a URL of a webpage or a web app to open in the widget. When the widget shows multiple tabs, choose
                  what this tab shows: the current page title, your own name, or only the page icon.'
      >
        <SettingRow>
          <input id="webpage-url" type="text" style={{flex: 2}} value={url} onChange={e => updateUrl(e.target.value, true)} onBlur={e=>updateUrl(e.target.value, false)} placeholder="https://example.com" />
          <TabTitleModeSelect label='Tab Title' value={urlTitleMode} onChange={mode => updateTitleModes(mode)} />
          <input
            type="text"
            style={{flex: 1}}
            aria-label='Tab Name'
            value={urlName}
            disabled={urlTitleMode === 'page'}
            onChange={e => updateUrlName(e.target.value, true)}
            onBlur={e => updateUrlName(e.target.value, false)}
            placeholder="Tab name"
          />
        </SettingRow>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-tab-url0'
        title='Tabs'
        moreInfo='Add more URLs to show multiple webpages as switchable tabs in the widget header. The URL above becomes
                  the first tab. Page Title follows the page that is open, Custom Name shows the name
                  you type, and Icon Only shows the page icon with your name (or the page title) in the tooltip. A page without
                  an icon shows that text instead.'
      >
        {tabs.map((tab, i) => (
          <SettingRow key={i}>
            <input
              ref={el => {tabUrlRefs.current[i] = el}}
              id={'webpage-tab-url' + i}
              type="text"
              style={{flex: 2}}
              aria-label={'Tab URL ' + (i + 1)}
              value={tab.url}
              placeholder='https://example.com'
              onChange={e => updTab(i, { url: e.target.value, dup: undefined, hideUnread: undefined }, true)}
              onBlur={() => updTab(i, {}, false)}
            />
            <TabTitleModeSelect
              label={'Tab Title ' + (i + 1)}
              value={tab.titleMode}
              onChange={titleMode => updTab(i, { titleMode }, false)}
            />
            <input
              type="text"
              style={{flex: 1}}
              aria-label={'Tab Name ' + (i + 1)}
              value={tab.name}
              disabled={tab.titleMode === 'page'}
              placeholder='Tab name'
              onChange={e => updTab(i, { name: e.target.value }, true)}
              onBlur={e => updTab(i, { name: e.target.value }, false)}
            />
            <SettingActions
              actions={[{
                id: 'MOVE-UP',
                icon: arrUp14Svg,
                title: 'Move Up',
                enabled: i > 0,
                doAction: async () => moveTab(i, -1)
              }, {
                id: 'MOVE-DOWN',
                icon: arrDown14Svg,
                title: 'Move Down',
                enabled: i < tabs.length - 1,
                doAction: async () => moveTab(i, 1)
              }, {
                id: 'DELETE',
                icon: delete14Svg,
                title: 'Delete Tab',
                doAction: async () => deleteTab(i)
              }]}
            />
          </SettingRow>
        ))}
        <SettingRow>
          <Button
            onClick={_ => {
              addTab();
              shouldFocusLastTabRef.current = true;
            }}
            caption='Add Tab'
            primary={true}
          ></Button>
          {tabs.length > 0 && <span>Set all tabs to:</span>}
          {tabs.length > 0 && tabTitleModes.map(mode => <Button
            key={mode}
            onClick={_ => updateTitleModes(mode, tabs.map(tab => ({ ...tab, titleMode: mode })))}
            caption={tabTitleModeLabels[mode]}
            aria-label={`Set all tabs to ${tabTitleModeLabels[mode]}`}
          ></Button>)}
        </SettingRow>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-links-in-tab'
        title='New-Tab Links'
        moreInfo='What a link does that opens a new tab. By default it opens in your web browser. A temporary tab is shown
                  after the tabs above, with an x to close it. It is not saved in the settings and is gone when AceDeck quits.
                  To keep it, use the "Add this page as a fixed tab" button.'
      >
        <div>
          <label>
            <input type="checkbox" id="webpage-links-in-tab" checked={settings.openLinksInTab} onChange={_ => updateSettings({
              ...settings,
              openLinksInTab: !settings.openLinksInTab
            })}/>
            Open them in a temporary tab of this widget
          </label>
        </div>
      </SettingBlock>

      <ActionsSetting
        idPrefix='webpage-action'
        moreInfo='The buttons in the widget action bar. Clear a checkbox to hide a button, and use the arrows to change
                  the order. A custom action runs a JavaScript snippet on the current page when clicked, like a browser
                  bookmarklet. Add an empty one, or choose a preset and add it.'
        builtinsBefore={builtinActionsBeforeCustom}
        builtinsAfter={builtinActionsAfterCustom}
        field='js'
        fieldLabel='Action JS'
        fieldPlaceholder='JavaScript code'
        presets={actionPresets}
        customActions={customActions}
        layout={settings.actionBar}
        onChange={updateActions}
      />

      <SettingBlock
        titleForId='webpage-session-scope'
        title='Session Scope'
        moreInfo='When you log in to a website, the widget stores the data in a session to keep you logged in. Session scope
                  specifies how the session data should be shared between webpage widgets. By default, the Application scope
                  is set. This scope shares the session data between all webpage widgets. It enables you to login to a
                  website with one webpage widget and use the same account in all webpage widgets that have the Application
                  scope. However sometimes you may need to access a webpage using different accounts. For example, if your
                  project depends on multiple social media accounts, a narrower scope would be a better fit. Project Scope
                  will share the data between widgets within the same project. Workflow Scope - between widgets within the
                  same workflow tab. Widget Scope will not share the session data with other webpage widgets.'
      >
        <select id="webpage-session-scope" value={settings.sessionScope} onChange={e => updateSettings({
          ...settings,
          sessionScope: isSettingsSessionScope(e.target.value) ? e.target.value : 'prj'
        })}>
          <option value="app">Application</option>
          <option value="prj">Project</option>
          <option value="wfl">Workflow</option>
          <option value="wgt">Widget</option>
        </select>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-session-persistence'
        title='Session Persistence'
        moreInfo='By default, the widget will persist the session data after you exit the application. Set the Temporary mode to clear the session data on exit.'
      >
        <select id="webpage-session-persistence" value={settings.sessionPersist} onChange={e => updateSettings({
          ...settings,
          sessionPersist: isSettingsSessionPersist(e.target.value) ? e.target.value : 'persist'
        })}>
          <option value="persist">Persistent</option>
          <option value="temp">Temporary</option>
        </select>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-auto-reload'
        title='Auto-Reload'
        moreInfo="If you need to automatically refresh the webpage, use this option to set the auto-reload interval."
      >
        <select id="webpage-auto-reload" value={settings.autoReload} onChange={e => updateSettings({
          ...settings,
          autoReload: Number.parseInt(e.target.value) || 0
        })}>
          <option value="0">Disabled</option>
          <option value="10">10 Seconds</option>
          <option value="30">30 Seconds</option>
          <option value="60">1 Minute</option>
          <option value="300">5 Minutes</option>
          <option value="600">10 Minutes</option>
          <option value="3600">60 Minutes</option>
        </select>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-inject-css'
        title='Inject CSS'
        moreInfo='Inject the following CSS style into the webpage.'
      >
        <textarea id="webpage-inject-css" value={settings.injectedCSS} onChange={e => updateSettings({...settings, injectedCSS: e.target.value})} placeholder="e.g. body { font-size: 16px; }"></textarea>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-inject-js'
        title='Inject JS'
        moreInfo='Inject the following JS script into the webpage.'
      >
        <textarea id="webpage-inject-js" value={injectedJs} onChange={e => updateInjectedJs(e.target.value, true)} onBlur={e=>updateInjectedJs(e.target.value, false)} placeholder="e.g. document.querySelector('header')?.remove();"></textarea>
      </SettingBlock>

      <SettingBlock
        titleForId='webpage-user-agent'
        title='User Agent'
        moreInfo='Set the following User Agent string for the webpage.'
      >
        <input id="webpage-user-agent" type="text" value={userAgent} onChange={e => updateUserAgent(e.target.value, true)} onBlur={e=>updateUserAgent(e.target.value, false)} placeholder="e.g. Mozilla/5.0 (Windows NT 10.0; Win64; x64)" />
      </SettingBlock>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
