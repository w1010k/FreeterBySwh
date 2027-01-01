/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EntityId } from '@/base/entity';
import { WidgetContextMenuFactory, WidgetSettings } from '@/base/widget';
import { ActionBarItems } from './actionBar';
import { ProcessInfo } from '@common/base/process';
import { PermissionSite, SitePermissionAnswer, SitePermissionDecision, SitePermissionKind } from '@common/base/sitePermission';
import { SystemStats } from '@common/base/systemStats';
import { IpcPtyCreateArgs, IpcPtyCreateRes, ShellOption } from '@common/ipc/channels';
import { MenuItems } from '@common/base/menu';
import { OpenDialogResult, OpenDirDialogConfig, OpenFileDialogConfig } from '@common/base/dialog';
import { TelemetryActivityPayload, TelemetryActivityType } from '@common/base/telemetry';
import { UnreadBadge, UnreadSource } from '@/base/unread';

/**
 * Tabs rendered by the widget shell in the header, replacing the widget name.
 * The action bar stays on the right. Pass `null` to restore the name display.
 */
export interface WidgetHeaderTabs {
  tabs: ReadonlyArray<{
    label: string;
    title?: string;
    /** Favicon URL, shown before the label (replaced by a spinner while loading). */
    icon?: string;
    /** Hide the label while there is an icon or a spinner to show in its place. The label moves to the tooltip. */
    iconOnly?: boolean;
    loading?: boolean;
    /** Status icon (raw SVG string) shown after the label, e.g. audio playing/muted. */
    audioIcon?: string;
    badge?: UnreadBadge;
    /** Given: a text field stands in for the label. `onDone` gets the new name, or null when the user pressed Esc or left it as it was. */
    rename?: { value: string; onDone: (name: string | null) => void };
    /** False: no x on this tab, though the widget gives `onClose`. */
    closable?: boolean;
    /** False: `onMove` does not take this tab. */
    movable?: boolean;
  }>;
  active: number;
  onSelect: (index: number) => void;
  /**
   * Given: a + after the tabs adds one (e.g. a Terminal's new shell); `addTitle` names it. With an empty list of tabs, the
   * header shows the title as usual, and the + after it.
   */
  onAdd?: () => void;
  addTitle?: string;
  /**
   * A second line of the tooltip of +. Not part of its accessible name.
   */
  addHint?: string;
  /** Given: a button next to + shows these choices (e.g. which shell a new tab runs). */
  addMenu?: MenuItems;
  /** Given: each tab has an x that closes it. */
  onClose?: (index: number) => void;
  /** Given: the menu a right-click on a tab opens (not in Edit Mode). */
  menuOf?: (index: number) => MenuItems;
  /** Given: the tabs stay in the header in Edit Mode, where dragging the tab `from` onto the tab `to` puts it in that place. */
  onMove?: (from: number, to: number) => void;
}

interface WidgetApiCommon {
  readonly updateActionBar: (actionBarItems: ActionBarItems) => void;
  readonly setHeaderTabs: (tabs: WidgetHeaderTabs | null) => void;
  readonly setContextMenuFactory: (factory: WidgetContextMenuFactory) => void;
  readonly exposeApi: <T extends object>(api: T) => void;
  /**
   * Publish a runtime title for this widget. Shown in the widget header only
   * when the user hasn't set a name in widget core settings. Pass `null` to
   * clear.
   */
  readonly setDynamicTitle: (title: string | null) => void;
  /**
   * Tell the app what is unread in this widget, for the workflow tab and the taskbar icon. Pass an empty list when
   * nothing is, and on unmount.
   */
  readonly setUnread: (sources: readonly UnreadSource[]) => void;
  /**
   * Record a semantic activity-timeline event (search, page visit, file open,
   * to-do done) for local usage analytics. No-op unless the user opted in.
   * Never pass secrets — text is stored as-is on disk (locally).
   */
  readonly logActivity: (type: TelemetryActivityType, payload?: TelemetryActivityPayload) => void;
  /** Ask before an action that cannot be undone (an OS message box). Resolves true when the user picks `okLabel`. */
  readonly confirm: (message: string, okLabel: string) => Promise<boolean>;
  /**
   * Bring this widget into view: switch to the project and workflow whose
   * layout holds it, then show and focus the app window. A shelf widget (always
   * visible) or a widget placed in no workflow only gets the window shown.
   * Used when the user clicks a notification the widget raised.
   */
  readonly revealWidget: () => void;
  /**
   * Change this widget's own settings from the widget itself, without the settings screen. `update` gets the current
   * settings. Does nothing in the settings preview.
   */
  readonly updateSettings: (update: (settings: WidgetSettings) => WidgetSettings) => void;
  /** The start page of new tabs, from the Application Settings. Empty: a blank page. */
  readonly getNewTabUrl: () => string;
}

export interface WidgetApiWidget<T extends object = object> {
  id: EntityId;
  name: string;
  api: Partial<T>;
}
/** Shells in pseudo-terminals run by the main process (in-app terminals). */
export interface WidgetApiPty {
  create(o: IpcPtyCreateArgs[0]): Promise<IpcPtyCreateRes>;
  write(terminalId: string, data: string): void;
  resize(terminalId: string, cols: number, rows: number): void;
  kill(terminalId: string): void;
  /**
   * Main's copy of the screen (to redraw a view that attaches again) and the number of the last output chunk it
   * covers; undefined once the shell ended.
   */
  buffer(terminalId: string): Promise<{ screen: string; seq: number } | undefined>;
  /** Returns the unsubscribe function. `seq`: the number of the last output chunk in `data`. */
  onData(terminalId: string, fn: (data: string, seq: number) => void): () => void;
  onExit(terminalId: string, fn: (exitCode: number) => void): () => void;
  /** The titles any shell sets (e.g. Claude Code's), shown tab or not. */
  onTitle(fn: (terminalId: string, title: string) => void): () => void;
  /** The shells found on this computer; the first is the default. */
  shells(): Promise<ShellOption[]>;
}

interface WidgetApiModules {
  readonly clipboard: {
    /** Writes only `url`, as text: Electron 44 removed the bookmark format, so `title` is not used. */
    writeBookmark: (title: string, url: string) => Promise<void>;
    writeText: (text: string) => Promise<void>;
    /** Copy the image at (x, y) of a <webview> page (its `getWebContentsId()`), e.g. from its context-menu event. */
    copyImageAt: (webContentsId: number, x: number, y: number) => Promise<void>;
  };
  readonly dataStorage: {
    getText: (key: string) => Promise<string | undefined>;
    setText: (key: string, value: string) => Promise<void>;
    /** Bind a delayed text save to the current storage scope. Deleted shared keys cancel the save. */
    captureTextWriter?: () => (key: string, value: string) => Promise<void>;
    getJson: (key: string) => Promise<unknown | undefined>;
    setJson: (key: string, value: unknown) => Promise<void>;
    remove: (key: string) => Promise<void>;
    clear: () => Promise<void>;
    getKeys: () => Promise<string[]>;
  };
  readonly process: {
    getProcessInfo: () => ProcessInfo;
  };
  readonly icon: {
    /**
     * Resolve the OS-native icon for a file or folder path. Returns a data
     * URI or `null` when the icon can't be resolved. Set `bypassCache=true`
     * on user-initiated actions (e.g. a button click) to force a retry even
     * if a previous attempt was cached as failed.
     */
    getFileIcon: (path: string, bypassCache?: boolean) => Promise<string | null>;
    /**
     * Resolve a site's favicon. First tries `<origin>/favicon.ico`; on miss,
     * parses the origin's HTML `<link rel="icon|apple-touch-icon|shortcut icon">`
     * tags and tries each candidate. Results (positive or null) are cached
     * for the session — pass `bypassCache=true` to force a fresh attempt.
     */
    getFavicon: (url: string, bypassCache?: boolean) => Promise<string | null>;
  };
  readonly shell: {
    openApp: (appPath: string, args?: string[]) => Promise<void>;
    openExternalUrl: (url: string) => Promise<void>;
    openPath: (path: string) => Promise<string>;
  }
  readonly fs: {
    /** Resolve the OS home directory. */
    getHomeDir: () => Promise<string>;
  };
  readonly terminal: {
    execCmdLines: (cmdLines: ReadonlyArray<string>, cwd?: string) => void;
  }
  readonly widgets: {
    getWidgetsInCurrentWorkflow<T extends object>(widgetTypeId: string): ReadonlyArray<WidgetApiWidget<T>>;
  }
  readonly systemStats: {
    /** Current system CPU usage (%) and RAM used/total (bytes). */
    getStats: () => Promise<SystemStats>;
  }
  readonly translate: {
    /** Machine-translates page text (Webpage widget). Same order and length as `texts`; rejects on failure. */
    translateTexts: (texts: string[]) => Promise<string[]>;
  }
  /** What the user lets the web pages of a <webview> do (its `getWebContentsId()` is `guestId`). */
  readonly sitePermissions: {
    /** Answers the question main asks about the page. */
    answer: (guestId: number, questionId: number, answer: SitePermissionAnswer) => Promise<void>;
    /** Changes what was decided for a site on the page. `null`: ask again next time. */
    change: (guestId: number, site: PermissionSite, kind: SitePermissionKind, decision: SitePermissionDecision | null) => Promise<void>;
  };
  /** The AI that works in the Webpage widget. What it says comes to `aiChat.ts`. */
  readonly ai: {
    /** `guestId`: the webContents id of the tab the user looks at. The AI works there. Null: its page is not there yet. */
    send: (text: string, guestId: number | null) => Promise<void>;
    stop: () => Promise<void>;
    /** Answers a question of the gate: what the AI wants to do cannot be undone. */
    answer: (askId: number, isAllowed: boolean) => Promise<void>;
    /** Gives the AI the tab it asked for (its webContents id). Null: there is no room for one. */
    tabOpened: (requestId: number, guestId: number | null) => Promise<void>;
    /** Loads a page again, although something on it is not saved. */
    reload: (guestId: number) => Promise<void>;
    /** Forgets the conversation. */
    close: () => Promise<void>;
  };
  /** In-app terminals: shells in pseudo-terminals run by the main process. */
  readonly pty: WidgetApiPty;
}

export type WidgetApiModuleName = keyof WidgetApiModules;

export interface WidgetApi extends WidgetApiCommon, WidgetApiModules { }

/**
 * What the widget shell does when a widget publishes something through the common part of its API. A new one also needs
 * a no-op for the preview (getWidgetApi.ts) and the view model of the shell; the type check finds a missing one.
 */
export interface WidgetApiHandlers {
  readonly updateActionBar: (actionBarItems: ActionBarItems) => void;
  readonly setHeaderTabs: (tabs: WidgetHeaderTabs | null) => void;
  readonly setContextMenuFactory: (factory: WidgetContextMenuFactory) => void;
  readonly exposeApi: (api: object) => void;
  readonly setDynamicTitle: (title: string | null) => void;
  readonly setUnread: (sources: readonly UnreadSource[]) => void;
  readonly logActivity: (type: TelemetryActivityType, payload?: TelemetryActivityPayload) => void;
}

/** The mounted widget an API object is made for. */
export interface WidgetApiTarget {
  readonly widgetId: EntityId;
  /** The widgets that share project-wide data with it (`widgetDataScope`). */
  readonly dataScope: string;
  readonly isPreview: boolean;
  readonly handlers: WidgetApiHandlers;
}

export type WidgetApiCommonFactory = (target: WidgetApiTarget) => WidgetApiCommon;
type WidgetApiModuleFactory<N extends WidgetApiModuleName> = (target: WidgetApiTarget) => WidgetApiModules[N];
export type WidgetApiModuleFactories = {
  [N in WidgetApiModuleName]: WidgetApiModuleFactory<N>;
};

export type WidgetApiFactory = (target: WidgetApiTarget, availableModules: WidgetApiModuleName[]) => WidgetApi;

export function createWidgetApiFactory(commonFactory: WidgetApiCommonFactory, moduleFactories: WidgetApiModuleFactories): WidgetApiFactory {
  return (target, availableModules) => ({
    ...commonFactory(target),
    ...Object.fromEntries(availableModules.map(featName => ([featName, moduleFactories[featName](target)])))
  } as WidgetApi);
}

export interface WidgetSettingsApi<TSettings> {
  readonly updateSettings: (newSettings: TSettings) => void;
  readonly dialog: {
    showAppManager: () => void;
    showOpenFileDialog: (cfg: OpenFileDialogConfig) => Promise<OpenDialogResult>;
    showOpenDirDialog: (cfg: OpenDirDialogConfig) => Promise<OpenDialogResult>;
  }
  readonly sharedDataKey: {
    /** Register a new shared data key for the given widget type. Returns the
     *  newly created key's id so callers can immediately assign it. */
    create: (widgetType: string, name: string) => EntityId;
    /** Delete a shared data key, wiping its content and clearing any widget
     *  that was using it. Shows a confirmation dialog; no-op if user cancels. */
    delete: (keyId: EntityId) => Promise<void>;
  }
}
