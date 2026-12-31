/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MenuItemsIpc } from '@common/base/menu';
import { ProcessInfo } from '@common/base/process';
import { ErrorReport } from '@common/base/errorReport';
import { PermissionSite, SitePermissionAnswer, SitePermissionDecision, SitePermissionKind } from '@common/base/sitePermission';
import { SystemStats } from '@common/base/systemStats';
import { TelemetryEntitiesSnapshot } from '@common/base/telemetry';
import { makeIpcChannelName } from '@common/ipc/ipc';
import { MessageBoxConfig, MessageBoxResult, OpenDialogResult, OpenDirDialogConfig, OpenFileDialogConfig, SaveDialogResult, SaveFileDialogConfig } from '@common/base/dialog';

/** One of the app's data storages. Main keeps each in its own folder. It refuses to delete from or clear `app` (projects, workflows, settings). */
export type DataStorageRef = {
  kind: 'app' | 'telemetry';
} | {
  kind: 'widget';
  widgetId: string;
} | {
  kind: 'shared';
  widgetType: string;
  sharedKeyId: string;
};

export const ipcDataStorageGetTextChannel = makeIpcChannelName('data-storage-get-text');
export type IpcDataStorageGetTextArgs = [storage: DataStorageRef, key: string];
export type IpcDataStorageGetTextRes = string | undefined;

export const ipcDataStorageSetTextChannel = makeIpcChannelName('data-storage-set-text');
export type IpcDataStorageSetTextArgs = [storage: DataStorageRef, key: string, text: string];
export type IpcDataStorageSetTextRes = void;

export const ipcDataStorageDeleteChannel = makeIpcChannelName('data-storage-delete');
export type IpcDataStorageDeleteArgs = [storage: DataStorageRef, key: string];
export type IpcDataStorageDeleteRes = void;

export const ipcDataStorageClearChannel = makeIpcChannelName('data-storage-clear');
export type IpcDataStorageClearArgs = [storage: DataStorageRef];
export type IpcDataStorageClearRes = void;

export const ipcDataStorageGetKeysChannel = makeIpcChannelName('data-storage-get-keys');
export type IpcDataStorageGetKeysArgs = [storage: DataStorageRef];
export type IpcDataStorageGetKeysRes = string[];

export const ipcCopyWidgetDataStorageChannel = makeIpcChannelName('copy-widget-data-storage');
export type IpcCopyWidgetDataStorageArgs = [srcWidgetId: string, toWidgetId: string];
export type IpcCopyWidgetDataStorageRes = boolean;

/** main → renderer notification fired after any successful write to a shared
 *  data bucket, so widgets subscribing to the same key can reload. */
export const ipcSharedDataChangedChannel = makeIpcChannelName('shared-data-changed');
export type IpcSharedDataChangedArgs = [widgetType: string, sharedKeyId: string];

export const ipcPopupOsContextMenuChannel = makeIpcChannelName('popup-os-context-menu');
export type IpcPopupOsContextMenuArgs = [menuItems: MenuItemsIpc];
export type IpcPopupOsContextMenuRes = number | undefined;

export const ipcShellOpenAppChannel = makeIpcChannelName('shell-open-app');
export type IpcShellOpenAppArgs = [appPath: string, args?: string[]];
export type IpcShellOpenAppRes = void;

export const ipcShellOpenExternalUrlChannel = makeIpcChannelName('shell-open-external-url');
export type IpcShellOpenExternalUrlArgs = [url: string];
export type IpcShellOpenExternalUrlRes = void;

export const ipcShellOpenPathChannel = makeIpcChannelName('shell-open-path');
export type IpcShellOpenPathArgs = [path: string];
export type IpcShellOpenPathRes = string;

export const ipcBackUpAppDataChannel = makeIpcChannelName('back-up-app-data');
export type IpcBackUpAppDataArgs = [];
export type IpcBackUpAppDataRes = void;

export const ipcRestoreAppDataChannel = makeIpcChannelName('restore-app-data');
export type IpcRestoreAppDataArgs = [];
export type IpcRestoreAppDataRes = void;

export const ipcShellOpenAppDataDirChannel = makeIpcChannelName('shell-open-app-data-dir');
export type IpcShellOpenAppDataDirArgs = [];
export type IpcShellOpenAppDataDirRes = string;

/** Null: nothing is unread. `icon`: a PNG data URL for the Windows taskbar, or empty when it could not be drawn. `count` 0: unread, but not counted. */
export const ipcSetUnreadBadgeChannel = makeIpcChannelName('set-unread-badge');
export type IpcSetUnreadBadgeArgs = [badge: { count: number; label: string; urgent: boolean; icon: string } | null];
export type IpcSetUnreadBadgeRes = void;

export const ipcSwitchWorkflowByOffsetChannel = makeIpcChannelName('switch-workflow-by-offset');
export type IpcSwitchWorkflowByOffsetArgs = [offset: number];
export type IpcSwitchWorkflowByOffsetRes = void;

export const ipcZoomWebpageDirections = ['in', 'out', 'reset'] as const;
export type IpcZoomWebpageDirection = typeof ipcZoomWebpageDirections[number];
/** main → app page: a guest's new-window request was not opened. Args: guest webContentsId, url, reason. */
export const ipcWebpageWindowBlockedChannel = makeIpcChannelName('webpage-window-blocked');
export const ipcWebpageWindowBlockedReasons = ['popupLimit', 'scheme'] as const;
export type IpcWebpageWindowBlockedReason = typeof ipcWebpageWindowBlockedReasons[number];
/** main → app page: a guest asks for a new tab with a web page. Args: guest webContentsId, url, whether to stay on the page. */
export const ipcWebpageNewTabChannel = makeIpcChannelName('webpage-new-tab');
/** main → app page: the permission question and decisions of a webview. Args: guest webContentsId, WebpagePermissions. */
export const ipcWebpagePermissionsChannel = makeIpcChannelName('webpage-permissions');
export const ipcAnswerSitePermissionChannel = makeIpcChannelName('answer-site-permission');
export type IpcAnswerSitePermissionArgs = [guestId: number, questionId: number, answer: SitePermissionAnswer];
export type IpcAnswerSitePermissionRes = void;
export const ipcChangeSitePermissionChannel = makeIpcChannelName('change-site-permission');
export type IpcChangeSitePermissionArgs = [guestId: number, site: PermissionSite, kind: SitePermissionKind, decision: SitePermissionDecision | null];
export type IpcChangeSitePermissionRes = void;
/** main → app page: news about the AI conversation of a Webpage widget. Args: widget id, AiEvent. */
export const ipcWebpageAiEventChannel = makeIpcChannelName('webpage-ai-event');
export const ipcWebpageAiSendChannel = makeIpcChannelName('webpage-ai-send');
/** `guestId`: the page of the tab the user looks at. Null: it is not there yet. */
export type IpcWebpageAiSendArgs = [widgetId: string, text: string, guestId: number | null];
export type IpcWebpageAiSendRes = void;
export const ipcWebpageAiStopChannel = makeIpcChannelName('webpage-ai-stop');
export type IpcWebpageAiStopArgs = [widgetId: string];
export type IpcWebpageAiStopRes = void;
export const ipcWebpageAiAnswerChannel = makeIpcChannelName('webpage-ai-answer');
export type IpcWebpageAiAnswerArgs = [widgetId: string, askId: number, isAllowed: boolean];
export type IpcWebpageAiAnswerRes = void;
export const ipcWebpageAiTabOpenedChannel = makeIpcChannelName('webpage-ai-tab-opened');
export type IpcWebpageAiTabOpenedArgs = [widgetId: string, requestId: number, guestId: number | null];
export type IpcWebpageAiTabOpenedRes = void;
export const ipcWebpageAiReloadChannel = makeIpcChannelName('webpage-ai-reload');
export type IpcWebpageAiReloadArgs = [widgetId: string, guestId: number];
export type IpcWebpageAiReloadRes = void;
export const ipcWebpageAiCloseChannel = makeIpcChannelName('webpage-ai-close');
export type IpcWebpageAiCloseArgs = [widgetId: string];
export type IpcWebpageAiCloseRes = void;
/** In-app popups open at once under one Webpage widget webview (main enforces it; the notice names it). */
export const maxPopupsPerGuest = 5;

export const ipcZoomWebpageChannel = makeIpcChannelName('zoom-webpage');
export type IpcZoomWebpageArgs = [webContentsId: number, direction: IpcZoomWebpageDirection];
export type IpcZoomWebpageRes = void;

export const ipcGoHomeWebpageChannel = makeIpcChannelName('go-home-webpage');
export type IpcGoHomeWebpageArgs = [webContentsId: number];
export type IpcGoHomeWebpageRes = void;

export const ipcFindInWebpageChannel = makeIpcChannelName('find-in-webpage');
export type IpcFindInWebpageArgs = [webContentsId: number];
export type IpcFindInWebpageRes = void;

export const ipcWriteBookmarkIntoClipboardChannel = makeIpcChannelName('write-bookmark-into-clipboard');
export type IpcWriteBookmarkIntoClipboardArgs = [title: string, url: string];
export type IpcWriteBookmarkIntoClipboardRes = void;

export const ipcWriteTextIntoClipboardChannel = makeIpcChannelName('write-text-into-clipboard');
export type IpcWriteTextIntoClipboardArgs = [text: string];
export type IpcWriteTextIntoClipboardRes = void;

export const ipcCopyImageAtIntoClipboardChannel = makeIpcChannelName('copy-image-at-into-clipboard');
export type IpcCopyImageAtIntoClipboardArgs = [webContentsId: number, x: number, y: number];
export type IpcCopyImageAtIntoClipboardRes = void;

export const ipcGetProcessInfoChannel = makeIpcChannelName('get-process-info');
export type IpcGetProcessInfoArgs = [];
export type IpcGetProcessInfoRes = ProcessInfo;

export const ipcShowOsMessageBoxChannel = makeIpcChannelName('show-os-message-box');
export type IpcShowOsMessageBoxArgs = [config: MessageBoxConfig];
export type IpcShowOsMessageBoxRes = MessageBoxResult;

export const ipcShowOsOpenFileDialogChannel = makeIpcChannelName('show-os-open-file-dialog');
export type IpcShowOsOpenFileDialogArgs = [config: OpenFileDialogConfig];
export type IpcShowOsOpenFileDialogRes = OpenDialogResult;

export const ipcShowOsSaveFileDialogChannel = makeIpcChannelName('show-os-save-file-dialog');
export type IpcShowOsSaveFileDialogArgs = [config: SaveFileDialogConfig];
export type IpcShowOsSaveFileDialogRes = SaveDialogResult;

export const ipcShowOsOpenDirDialogChannel = makeIpcChannelName('show-os-open-dir-dialog');
export type IpcShowOsOpenDirDialogArgs = [config: OpenDirDialogConfig];
export type IpcShowOsOpenDirDialogRes = OpenDialogResult;

export const ipcSetAppMenuChannel = makeIpcChannelName('set-app-menu');
export type IpcSetAppMenuArgs = [menuItems: MenuItemsIpc];
export type IpcSetAppMenuRes = void;


export const ipcSetAppMenuAutoHideChannel = makeIpcChannelName('set-app-menu-auto-hide');
export type IpcSetAppMenuAutoHideArgs = [autoHide: boolean];
export type IpcSetAppMenuAutoHideRes = void;

/** The app's own menu bar (Windows, Linux): opens a top-level menu of the app menu at x, y. Resolves when it closes. */
export const ipcPopupAppMenuChannel = makeIpcChannelName('popup-app-menu');
export type IpcPopupAppMenuArgs = [index: number, x: number, y: number];
export type IpcPopupAppMenuRes = void;

/** The colors of the window buttons (minimize, maximize, close) that the OS draws over the app's title bar. */
export const ipcSetTitleBarColorsChannel = makeIpcChannelName('set-title-bar-colors');
export type IpcSetTitleBarColorsArgs = [color: string, symbolColor: string];
export type IpcSetTitleBarColorsRes = void;

export const ipcClickAppMenuActionChannel = makeIpcChannelName('click-app-menu-action');
export type IpcClickAppMenuActionArgs = [actionId: number];

export const ipcSetMainShortcutChannel = makeIpcChannelName('set-main-shortcut');
export type IpcSetMainShortcutArgs = [accelerator: string];
export type IpcSetMainShortcutRes = boolean;

export const ipcSetDownloadDirChannel = makeIpcChannelName('set-download-dir');
export type IpcSetDownloadDirArgs = [dir: string];
export type IpcSetDownloadDirRes = void;

export const ipcSetTrayMenuChannel = makeIpcChannelName('set-tray-menu');
export type IpcSetTrayMenuArgs = [menuItems: MenuItemsIpc];
export type IpcSetTrayMenuRes = void;

export const ipcClickTrayMenuActionChannel = makeIpcChannelName('click-tray-menu-action');
export type IpcClickTrayMenuActionArgs = [actionId: number];

export const ipcShowBrowserWindowChannel = makeIpcChannelName('show-browser-window');
export type IpcShowBrowserWindowArgs = [];
export type IpcShowBrowserWindowRes = void;

/** main → renderer: the app window gained (true) or lost (false) focus. */
export const ipcAppFocusChangedChannel = makeIpcChannelName('app-focus-changed');
export type IpcAppFocusChangedArgs = [focused: boolean];

/** renderer → main: start/stop OS-wide activity monitoring (gated on consent). */
export const ipcSetOsMonitoringChannel = makeIpcChannelName('set-os-monitoring');
export type IpcSetOsMonitoringArgs = [enabled: boolean];
export type IpcSetOsMonitoringRes = void;

/** main → renderer: an OS-wide activity event (foreground app/window or power event). */
export const ipcOsActivityEventChannel = makeIpcChannelName('os-activity-event');
export type IpcOsActivityEventArgs = [event: { type: 'os_window' | 'system_event'; text: string; detail?: string; durationMs?: number }];

/**
 * renderer → main: open the Analytics page in the default browser. Main starts
 * (or reuses) its local analytics server and serves the given id→name snapshot
 * alongside the raw telemetry files.
 */
export const ipcOpenAnalyticsChannel = makeIpcChannelName('open-analytics');
export type IpcOpenAnalyticsArgs = [entities: TelemetryEntitiesSnapshot];
export type IpcOpenAnalyticsRes = void;


export const ipcExecCmdLinesInTerminalChannel = makeIpcChannelName('exec-cmd-lines-in-terminal');
export type IpcExecCmdLinesInTerminalArgs = [cmdLines: ReadonlyArray<string>, cwd?: string];
export type IpcExecCmdLinesInTerminalRes = void;

export const ipcGetFileIconChannel = makeIpcChannelName('get-file-icon');
export type IpcGetFileIconArgs = [path: string, bypassCache?: boolean];
export type IpcGetFileIconRes = string | null;

export const ipcGetFaviconChannel = makeIpcChannelName('get-favicon');
export type IpcGetFaviconArgs = [url: string, bypassCache?: boolean];
export type IpcGetFaviconRes = string | null;

export const ipcFsGetHomeDirChannel = makeIpcChannelName('fs-get-home-dir');
export type IpcFsGetHomeDirArgs = [];
export type IpcFsGetHomeDirRes = string;

export const ipcFsGetImageDataUrlChannel = makeIpcChannelName('fs-get-image-data-url');
export type IpcFsGetImageDataUrlArgs = [path: string];
export type IpcFsGetImageDataUrlRes = string | null;

export const ipcGetSystemStatsChannel = makeIpcChannelName('get-system-stats');
export type IpcGetSystemStatsArgs = [];
export type IpcGetSystemStatsRes = SystemStats;

/** Machine-translate page text for the Webpage widget's Translate Page. Same order and length as `texts`. */
export const ipcTranslateTextsChannel = makeIpcChannelName('translate-texts');
export type IpcTranslateTextsArgs = [texts: string[]];
export type IpcTranslateTextsRes = string[];

/** Shells in pseudo-terminals for in-app terminal views ('terminal-*' channels run the OS terminal app). */
export const ipcPtyCreateChannel = makeIpcChannelName('pty-create');
export type IpcPtyCreateArgs = [o: { cols: number; rows: number; shell?: string; cwd?: string; command?: string }];
export type IpcPtyCreateRes = { ok: true; terminalId: string } | { ok: false; message: string };

export const ipcPtyWriteChannel = makeIpcChannelName('pty-write');
export type IpcPtyWriteArgs = [terminalId: string, data: string];

export const ipcPtyResizeChannel = makeIpcChannelName('pty-resize');
export type IpcPtyResizeArgs = [terminalId: string, cols: number, rows: number];
export type IpcPtyResizeRes = void;

export const ipcPtyBufferChannel = makeIpcChannelName('pty-buffer');
export type IpcPtyBufferArgs = [terminalId: string];
/** The screen copy and the number of the last output chunk it covers. */
export type IpcPtyBufferRes = { screen: string; seq: number } | undefined;

/** A shell a new terminal tab can run (found on this computer). */
export interface ShellOption { label: string; shell: string }
export const ipcPtyShellsChannel = makeIpcChannelName('pty-shells');
export type IpcPtyShellsArgs = [];
export type IpcPtyShellsRes = ShellOption[];

export const ipcPtyKillChannel = makeIpcChannelName('pty-kill');
export type IpcPtyKillArgs = [terminalId: string];
export type IpcPtyKillRes = void;

/** main → renderer: output of a terminal (batched) and its exit. */
export const ipcPtyDataChannel = makeIpcChannelName('pty-data');
export type IpcPtyDataArgs = [terminalId: string, data: string, seq: number];
/** main → renderer: the title a terminal's shell set. */
export const ipcPtyTitleChannel = makeIpcChannelName('pty-title');
export type IpcPtyTitleArgs = [terminalId: string, title: string];
export const ipcPtyExitChannel = makeIpcChannelName('pty-exit');
export type IpcPtyExitArgs = [terminalId: string, exitCode: number];


/** Renderer errors for the main error log (`<appData>/<data dir>/logs/error.log`). */
export const ipcLogErrorChannel = makeIpcChannelName('log-error');
export type IpcLogErrorArgs = [report: ErrorReport];
export type IpcLogErrorRes = void;
