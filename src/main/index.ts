/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {BrowserWindow} from '@/application/interfaces/browserWindow';
import {createOsActivityMonitor} from '@/application/osActivity/osActivityMonitor';
import {createSetAppMenuUseCase} from '@/application/useCases/appMenu/setAppMenu';
import {createSetAppMenuAutoHideUseCase} from '@/application/useCases/appMenu/setAppMenuAutoHide';
import {createPopupAppMenuUseCase} from '@/application/useCases/appMenu/popupAppMenu';
import {createSetTitleBarColorsUseCase} from '@/application/useCases/appMenu/setTitleBarColors';
import {createGetWindowStateUseCase} from '@/application/useCases/browserWindow/getWindowState';
import {createSetWindowStateUseCase} from '@/application/useCases/browserWindow/setWindowState';
import {createShowBrowserWindowUseCase} from '@/application/useCases/browserWindow/showBrowserWindow';
import {createWriteBookmarkIntoClipboardUseCase} from '@/application/useCases/clipboard/writeBookmarkIntoClipboard';
import {createWriteTextIntoClipboardUseCase} from '@/application/useCases/clipboard/writeTextIntoClipboard';
import {createCopyImageAtIntoClipboardUseCase} from '@/application/useCases/clipboard/copyImageAtIntoClipboard';
import {createPopupContextMenuUseCase} from '@/application/useCases/contextMenu/popupContextMenu';
import {createShowMessageBoxUseCase} from '@/application/useCases/dialog/showMessageBox';
import {createShowOpenDirDialogUseCase} from '@/application/useCases/dialog/showOpenDirDialog';
import {createShowOpenFileDialogUseCase} from '@/application/useCases/dialog/showOpenFileDialog';
import {createShowSaveFileDialogUseCase} from '@/application/useCases/dialog/showSaveFileDialog';
import {createSetDownloadDirUseCase} from '@/application/useCases/download/setDownloadDir';
import {createGetHomeDirUseCase} from '@/application/useCases/fs/getHomeDir';
import {createGetImageDataUrlUseCase} from '@/application/useCases/fs/getImageDataUrl';
import {createSetMainShortcutUseCase} from '@/application/useCases/globalShortcut/setMainShortcut';
import {createGetFaviconUseCase} from '@/application/useCases/icon/getFavicon';
import {createGetFileIconUseCase} from '@/application/useCases/icon/getFileIcon';
import {createSetOsMonitoringUseCase} from '@/application/useCases/osActivity/setOsMonitoring';
import {createOpenAnalyticsInBrowserUseCase} from '@/application/useCases/analytics/openAnalyticsInBrowser';
import {createGetProcessInfoUseCase} from '@/application/useCases/process/getProcessInfo';
import {createOpenAppUseCase} from '@/application/useCases/shell/openApp';
import {createOpenAppDataDirUseCase} from '@/application/useCases/shell/openAppDataDir';
import {createOpenExternalUrlUseCase} from '@/application/useCases/shell/openExternalUrl';
import {createOpenPathUseCase} from '@/application/useCases/shell/openPath';
import {createGetSystemStatsUseCase} from '@/application/useCases/systemStats/getSystemStats';
import {createExecCmdLinesInTerminalUseCase} from '@/application/useCases/terminal/execCmdLinesInTerminal';
import {createTranslateTextsUseCase} from '@/application/useCases/translate/translateTexts';
import {createInitTrayUseCase} from '@/application/useCases/tray/initTray';
import {createSetTrayMenuUseCase} from '@/application/useCases/tray/setTrayMenu';
import {createAppDataBackupControllers} from '@/controllers/appDataBackup';
import {createAppDataBackup} from '@/infra/appDataBackup/appDataBackup';
import {createBackUpAppDataUseCase} from '@/application/useCases/appDataBackup/backUpAppData';
import {createRestoreAppDataUseCase} from '@/application/useCases/appDataBackup/restoreAppData';
import {createApplyPendingRestoreUseCase} from '@/application/useCases/appDataBackup/applyPendingRestore';
import {createAppMenuControllers} from '@/controllers/appMenu';
import {createBrowserWindowControllers} from '@/controllers/browserWindow';
import {createSetUnreadBadgeUseCase} from '@/application/useCases/browserWindow/setUnreadBadge';
import {createUnreadBadgeProvider} from '@/infra/unreadBadgeProvider/unreadBadgeProvider';
import {createClipboardControllers} from '@/controllers/clipboard';
import {createContextMenuControllers} from '@/controllers/contextMenu';
import {registerControllers} from '@/controllers/controller';
import {createDialogControllers} from '@/controllers/dialog';
import {createDownloadControllers} from '@/controllers/download';
import {createErrorLogControllers} from '@/controllers/errorLog';
import {createErrorLog} from '@/infra/errorLog/errorLog';
import {createLogRendererErrorUseCase} from '@/application/useCases/errorLog/logRendererError';
import {toErrorReport} from '@common/base/errorReport';
import {createFsControllers} from '@/controllers/fs';
import {createGlobalShortcutControllers} from '@/controllers/globalShortcut';
import {createIconControllers} from '@/controllers/icon';
import {createOsActivityControllers} from '@/controllers/osActivity';
import {createAnalyticsControllers} from '@/controllers/analytics';
import {createProcessControllers} from '@/controllers/process';
import {createShellControllers} from '@/controllers/shell';
import {createSystemStatsControllers} from '@/controllers/systemStats';
import {createDataStorageControllers} from '@/controllers/dataStorage';
import {createTerminalControllers} from '@/controllers/terminal';
import {createSitePermissionControllers} from '@/controllers/sitePermissions';
import {createTranslateControllers} from '@/controllers/translate';
import {createTrayMenuControllers} from '@/controllers/trayMenu';
import {createWindowStateStorage} from '@/data/windowStateStorage';
import {createWindowStore} from '@/data/windowStore';
import {stopBeforeQuit} from '@/infra/appQuit/appQuit';
import {createAppMenuProvider} from '@/infra/appMenuProvider/appMenuProvider';
import {createAppsProvider} from '@/infra/appsProvider/appsProvider';
import {createRendererWindow} from '@/infra/browserWindow/browserWindow';
import {createChildProcessProvider} from '@/infra/childProcessProvider/childProcessProvider';
import {createClipboardProvider} from '@/infra/clipboardProvider/clipboardProvider';
import {createContextMenuProvider} from '@/infra/contextMenuProvider/contextMenuProvider';
import {copyFileDataStorage, createFileDataStorage, storagesSettled} from '@/infra/dataStorage/fileDataStorage';
import {sharedDataStoragePath, widgetDataStoragePath} from '@/infra/dataStorage/dataStoragePaths';
import {createDialogProvider} from '@/infra/dialogProvider/dialogProvider';
import {createDownloadManager} from '@/infra/downloads/downloadManager';
import {createFsProvider} from '@/infra/fsProvider/fsProvider';
import {createGlobalShortcutProvider} from '@/infra/globalShortcut/globalShortcutProvider';
import {registerHttpAuthHandler} from '@/infra/httpAuth/httpAuth';
import {createIconProvider} from '@/infra/iconProvider/iconProvider';
import {createIpcMain} from '@/infra/ipcMain/ipcMain';
import {createIpcMainEventValidator} from '@/infra/ipcMain/ipcMainEventValidator';
import {registerPermissionHandler, trackPermissionPage} from '@/infra/permissions/permissionHandler';
import {askInPopupWindow} from '@/infra/permissions/popupPermissionDialog';
import {isAppPage, needsOriginalUserAgent, reportBlockedRequest} from '@/infra/browserWindow/browserWindow';
import {createSiteDecisions} from '@/application/sitePermissions/siteDecisions';
import {createSitePermissions} from '@/application/sitePermissions/sitePermissions';
import {createForegroundWindowReader} from '@/infra/osActivity/foregroundWindow';
import {createAnalyticsServer} from '@/infra/analyticsServer/analyticsServer';
import {createProcessProvider} from '@/infra/processProvider/processProvider';
import {registerAppFileProtocol} from '@/infra/protocolHandler/registerAppFileProtocol';
import {createShellProvider} from '@/infra/shellProvider/shellProvider';
import {createSystemStatsProvider} from '@/infra/systemStatsProvider/systemStatsProvider';
import {createTranslateProvider} from '@/infra/translateProvider/translateProvider';
import {createReleaseProvider, releaseRepo} from '@/infra/releaseProvider/releaseProvider';
import {createCheckForUpdateUseCase} from '@/application/useCases/update/checkForUpdate';
import {createTrayProvider} from '@/infra/trayProvider/trayProvider';
import {createObjectManager} from '@common/base/objectManager';
import {setTextOnlyIfChanged} from '@common/infra/dataStorage/setTextOnlyIfChanged';
import {withJson} from '@common/infra/dataStorage/withJson';
import {hostFreeterApp, schemeFreeterFile} from '@common/infra/network';
import {ipcOsActivityEventChannel, ipcWebpageAiEventChannel, ipcWebpagePermissionsChannel} from '@common/ipc/channels';
import {channelPrefix} from '@common/ipc/ipc';
import {app, BrowserWindow as ElectronBrowserWindow, net, Notification, powerMonitor} from 'electron';
import {join} from 'node:path';
import {createPtyControllers, createPtyInputListener} from '@/controllers/pty';
import {homedir} from 'node:os';
import {existsSync, readFileSync} from 'node:fs';
import {createTerminalRuntime} from '@/infra/terminal/terminalRuntime';
import {queryRegistry} from '@/infra/env/registry';
import {prepareProgramEnv} from '@/infra/env/windowsPath';
import {userDataDirName} from '@/base/userDataDir';
import {createWebpageAi} from '@/infra/webpageAi/webpageAi';
import {createClaudeCode} from '@/infra/webpageAi/claudeCode';
import {createWebpageAiControllers} from '@/controllers/webpageAi';
import aiGuide from '@ego-browser-guide';

/** Null again once the app quits: the window is closed then, and a second instance that starts during the last saves must not call it. */
let appWindow: BrowserWindow | null = null;
/** Held so that it is not garbage collected before the user clicks it. */
let updateNotification: Notification | null = null;

/**
 * Pushes a message to the app page only. Other windows (in-app popups opened by
 * web pages, the HTTP auth prompt) must not receive app data such as other apps'
 * window titles. `appWindow` is typed by the narrow app interface, so the Electron
 * window is found by identity, as 'browser-window-created' below does.
 */
function sendToAppWindow(channel: string, ...args: unknown[]): boolean {
  const win = ElectronBrowserWindow.getAllWindows().find(w => w === appWindow);
  if (!win || win.isDestroyed()) {
    return false;
  }
  try {
    win.webContents.send(channel, ...args);
    return true;
  } catch {
    return false;
  }
}

/**
 * userData is pinned for every run, because Electron derives it from the app name: the installed app keeps the folder
 * it had before it was renamed to AceDeck (no data is moved), and everything run straight from the repo (`yarn dev`,
 * `yarn prod:run`) is kept fully apart from an installed release: its own data folder, its own session and its own
 * single-instance lock. `app.isPackaged` is the right test — a production build launched from the repo is still not
 * the installed app. See userDataDirName.
 *
 * Must run before the lock is requested: the lock lives inside userData, and that is what scopes it per variant (two
 * dev instances still block each other).
 */
const dataDirName = userDataDirName(app.isPackaged);
app.setPath('userData', join(app.getPath('appData'), dataDirName));
if (!app.isPackaged) {
  app.setName('AceDeck (dev)');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, _commandLine, _workingDirectory, _additionalData) => {
    if (appWindow) {
      if (!appWindow.isVisible()) {
        appWindow.show();
      }
      if (appWindow.isMinimized()) {
        appWindow.restore()
      }
      appWindow.focus()
    }
  })

  const globalShortcutProvider = createGlobalShortcutProvider();

  /** The stops below are set when their objects are made, and called before the quit. */
  let flushWindowStore: (() => void) | undefined;

  let stopOsMonitor: (() => void) | undefined;

  let stopAnalyticsServer: (() => void) | undefined;

  let stopTerminals: (() => void) | undefined;

  let stopWebpageAi: (() => void) | undefined;

  /** Its menu calls the window, which is closed while the last saves end. */
  let removeTray: (() => void) | undefined;

  const processProvider = createProcessProvider();
  const processInfo = processProvider.getProcessInfo();
  const {isDevMode} = processInfo;

  registerAppFileProtocol(isDevMode);

  /** Taken before the rewrite: some sites need the real Electron UA (browserWindow.ts). D20. */
  const uaOriginal = app.userAgentFallback;
  const chromeMajor = process.versions.chrome.split('.')[0];
  const platformSlug = process.platform === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : process.platform === 'linux'
      ? 'X11; Linux x86_64'
      : 'Windows NT 10.0; Win64; x64';
  app.userAgentFallback =
    `Mozilla/5.0 (${platformSlug}) AppleWebKit/537.36 (KHTML, like Gecko) `
    + `Chrome/${chromeMajor}.0.0.0 Safari/537.36`;

  stopBeforeQuit({
    stop: () => {
      appWindow = null;
      removeTray?.();
      flushWindowStore?.();
      stopOsMonitor?.();
      stopAnalyticsServer?.();
      stopTerminals?.();
      stopWebpageAi?.();
      globalShortcutProvider.destroy();
    },
    saved: storagesSettled
  });

  app.whenReady().then(async () => {
    const ipcMainEventValidator = createIpcMainEventValidator(channelPrefix, hostFreeterApp, schemeFreeterFile);
    const ipcMain = createIpcMain(ipcMainEventValidator);
    const errorLog = createErrorLog(join(app.getPath('appData'), dataDirName, 'logs', 'error.log'));

    const downloadManager = createDownloadManager();
    const setDownloadDirUseCase = createSetDownloadDirUseCase({downloadManager});

    registerHttpAuthHandler();

    const appDataDir = join(app.getPath('appData'), dataDirName, 'freeter-data');
    const restorePendingFile = join(app.getPath('appData'), dataDirName, 'restore-pending.json');
    const appDataBackup = createAppDataBackup();
    const dialogProvider = createDialogProvider();
    await createApplyPendingRestoreUseCase({
      appDataBackup, dialogProvider, appDataDir, pendingFile: restorePendingFile, now: () => new Date()
    })();
    const appDataStorage = await createFileDataStorage('string', appDataDir);

    const sitePermissions = createSitePermissions({
      decisions: await createSiteDecisions(
        withJson(appDataStorage),
        err => errorLog.write('main', toErrorReport('site permissions', err))
      ),
      publish: (guestId, permissions) => sendToAppWindow(ipcWebpagePermissionsChannel, guestId, permissions),
      askInPopup: askInPopupWindow,
      now: () => Date.now()
    });
    registerPermissionHandler({
      sitePermissions,
      isAppPage,
      onExternalDenied: (webContents, url) => reportBlockedRequest(webContents, url, 'scheme')
    });

    /** Throws on a bad id. The copy function given to the object manager is async, so that it rejects instead of throwing. */
    const getWidgetDataStoragePath = (id: string) => widgetDataStoragePath(appDataDir, id);
    const widgetDataStorageManager = createObjectManager(
      (id) => createFileDataStorage('string', getWidgetDataStoragePath(id)),
      async (fromId, toId) => copyFileDataStorage(getWidgetDataStoragePath(fromId), getWidgetDataStoragePath(toId))
    );

    const getSharedDataStoragePath = (id: string) => sharedDataStoragePath(appDataDir, id);
    const sharedDataStorageManager = createObjectManager(
      (id) => createFileDataStorage('string', getSharedDataStoragePath(id)),
      async (fromId, toId) => copyFileDataStorage(getSharedDataStoragePath(fromId), getSharedDataStoragePath(toId))
    );

    const telemetryDataStorage = await createFileDataStorage('string', join(appDataDir, 'telemetry'));

    const osActivityMonitor = createOsActivityMonitor({
      reader: createForegroundWindowReader(),
      powerMonitor,
      now: () => Date.now(),
      emit: (event) => sendToAppWindow(ipcOsActivityEventChannel, event),
    });
    const setOsMonitoringUseCase = createSetOsMonitoringUseCase({osActivityMonitor});
    stopOsMonitor = () => osActivityMonitor.stop();

    const contextMenuProvider = createContextMenuProvider();
    const popupContextMenuUseCase = createPopupContextMenuUseCase({contextMenuProvider});

    const clipboardProvider = createClipboardProvider();
    const writeBookmarkIntoClipboardUseCase = createWriteBookmarkIntoClipboardUseCase({clipboardProvider});
    const writeTextIntoClipboardUseCase = createWriteTextIntoClipboardUseCase({clipboardProvider});
    const copyImageAtIntoClipboardUseCase = createCopyImageAtIntoClipboardUseCase({clipboardProvider});

    const shellProvider = createShellProvider();
    const openExternalUrlUseCase = createOpenExternalUrlUseCase({shellProvider});
    const openPathUseCase = createOpenPathUseCase({shellProvider})
    const openAppDataDirUseCase = createOpenAppDataDirUseCase({shellProvider, appDataDir})
    const backUpAppDataUseCase = createBackUpAppDataUseCase({
      appDataBackup, dialogProvider, shellProvider, appDataDir, version: app.getVersion(), now: () => new Date()
    });
    const restoreAppDataUseCase = createRestoreAppDataUseCase({
      appDataBackup,
      dialogProvider,
      pendingFile: restorePendingFile,
      restart: () => {
        app.relaunch();
        app.quit();
      }
    });

    const analyticsServer = createAnalyticsServer({pageDir: join(__dirname, 'analytics'), storage: telemetryDataStorage});
    const openAnalyticsInBrowserUseCase = createOpenAnalyticsInBrowserUseCase({analyticsServer, shellProvider});
    stopAnalyticsServer = () => analyticsServer.stop();

    const programEnv = prepareProgramEnv(process.platform, process.env, queryRegistry);
    const {terminalHost, shells} = createTerminalRuntime({
      platform: process.platform,
      env: programEnv,
      homeDir: homedir(),
      exists: existsSync,
      readFile: path => readFileSync(path, 'utf8'),
      queryRegistry,
      loadPty: () => import('node-pty'),
      sendToAppWindow,
    });
    stopTerminals = () => terminalHost.killAll();

    const webpageAi = createWebpageAi({
      agents: createClaudeCode({
        platform: process.platform, env: programEnv, homeDir: homedir(), workDir: join(app.getPath('appData'), dataDirName, 'webpage-ai')
      }),
      files: {worker: join(__dirname, 'egoWorker.js'), sandboxPreload: join(__dirname, 'aiSandbox.js')},
      guide: aiGuide,
      appPage: () => ElectronBrowserWindow.getAllWindows().find(w => w === appWindow)?.webContents ?? null,
      userAgentFor: url => (needsOriginalUserAgent(url) ? uaOriginal : undefined),
      publish: (widgetId, event) => sendToAppWindow(ipcWebpageAiEventChannel, widgetId, event)
    });
    stopWebpageAi = () => webpageAi.closeAll();

    const fsProvider = createFsProvider();
    const getHomeDirUseCase = createGetHomeDirUseCase({fsProvider});
    const getImageDataUrlUseCase = createGetImageDataUrlUseCase({fsProvider});

    const getProcessInfoUseCase = createGetProcessInfoUseCase({processProvider});
    const {isLinux} = await getProcessInfoUseCase();

    const systemStatsProvider = createSystemStatsProvider(() => app.getAppMetrics());
    const getSystemStatsUseCase = createGetSystemStatsUseCase({systemStatsProvider});

    const translateProvider = createTranslateProvider((url, init) => net.fetch(url, init));
    const translateTextsUseCase = createTranslateTextsUseCase({translateProvider});

    if (app.isPackaged) {
      const checkForUpdateUseCase = createCheckForUpdateUseCase({
        releaseProvider: createReleaseProvider((url, init) => net.fetch(url, init)),
        appDataStorage,
        shellProvider,
        currentVersion: app.getVersion(),
        notify: (title, body, onClick) => {
          if (!Notification.isSupported()) {
            return false;
          }
          updateNotification = new Notification({ title, body });
          updateNotification.on('click', onClick);
          updateNotification.show();
          return true;
        },
        releasePageUrl: tag => `https://github.com/${releaseRepo}/releases/tag/${encodeURIComponent(tag)}`
      });
      setTimeout(checkForUpdateUseCase, 10 * 1000);
      setInterval(checkForUpdateUseCase, 24 * 60 * 60 * 1000);
    }

    const dialogShowMessageBoxUseCase = createShowMessageBoxUseCase({dialogProvider});
    const showOpenFileDialogUseCase = createShowOpenFileDialogUseCase({dialogProvider});
    const showSaveFileDialogUseCase = createShowSaveFileDialogUseCase({dialogProvider});
    const showOpenDirDialogUseCase = createShowOpenDirDialogUseCase({dialogProvider});

    const appMenuProvider = createAppMenuProvider();
    const setAppMenuUseCase = createSetAppMenuUseCase({appMenuProvider});
    const setAppMenuAutoHideUseCase = createSetAppMenuAutoHideUseCase({appMenuProvider})
    const popupAppMenuUseCase = createPopupAppMenuUseCase({appMenuProvider})
    const setTitleBarColorsUseCase = createSetTitleBarColorsUseCase({appMenuProvider})

    const setMainShortcutUseCase = createSetMainShortcutUseCase({globalShortcutProvider});

    const trayProvider = createTrayProvider(join(app.getAppPath(), 'assets', 'app-icons', '16.png'));
    removeTray = () => trayProvider.destroy();
    const setTrayMenuUseCase = createSetTrayMenuUseCase({trayProvider});
    const initTrayUseCase = createInitTrayUseCase({trayProvider, setTrayMenuUseCase});

    const showBrowserWindowUseCase = createShowBrowserWindowUseCase();
    const setUnreadBadgeUseCase = createSetUnreadBadgeUseCase({unreadBadgeProvider: createUnreadBadgeProvider(), trayProvider});

    const appsProvider = createAppsProvider();
    const childProcessProvider = createChildProcessProvider();
    const execCmdLinesInTerminalUseCase = createExecCmdLinesInTerminalUseCase({
      appsProvider,
      childProcessProvider,
      processProvider
    })

    const openAppUseCase = createOpenAppUseCase({childProcessProvider, processProvider})

    const iconProvider = createIconProvider((url, init) => net.fetch(url, init));
    const getFileIconUseCase = createGetFileIconUseCase({iconProvider});
    const getFaviconUseCase = createGetFaviconUseCase({iconProvider});

    registerControllers(ipcMain, [
      ...createDataStorageControllers({
        appDataStorage, telemetryDataStorage, widgetDataStorageManager, sharedDataStorageManager, sendToAppWindow
      }),
      ...createAppDataBackupControllers({backUpAppDataUseCase, restoreAppDataUseCase}),
      ...createContextMenuControllers({popupContextMenuUseCase}),
      ...createClipboardControllers({writeBookmarkIntoClipboardUseCase, writeTextIntoClipboardUseCase, copyImageAtIntoClipboardUseCase}),
      ...createShellControllers({openExternalUrlUseCase, openPathUseCase, openAppUseCase, openAppDataDirUseCase}),
      ...createFsControllers({getHomeDirUseCase, getImageDataUrlUseCase}),
      ...createProcessControllers({getProcessInfoUseCase}),
      ...createSystemStatsControllers({getSystemStatsUseCase}),
      ...createTranslateControllers({translateTextsUseCase}),
      ...createDialogControllers({
        showMessageBoxUseCase: dialogShowMessageBoxUseCase,
        showOpenDirDialogUseCase,
        showOpenFileDialogUseCase,
        showSaveFileDialogUseCase
      }),
      ...createAppMenuControllers({setAppMenuUseCase, setAppMenuAutoHideUseCase, popupAppMenuUseCase, setTitleBarColorsUseCase}),
      ...createGlobalShortcutControllers({setMainShortcutUseCase}),
      ...createTrayMenuControllers({setTrayMenuUseCase}),
      ...createBrowserWindowControllers({showBrowserWindowUseCase, setUnreadBadgeUseCase}),
      ...createTerminalControllers({execCmdLinesInTerminalUseCase}),
      ...createIconControllers({getFileIconUseCase, getFaviconUseCase}),
      ...createDownloadControllers({setDownloadDirUseCase}),
      ...createOsActivityControllers({setOsMonitoringUseCase}),
      ...createAnalyticsControllers({openAnalyticsInBrowserUseCase}),
      ...createSitePermissionControllers({sitePermissions}),
      ...createWebpageAiControllers({webpageAi}),
      ...createPtyControllers({terminalHost, shells}),
      ...createErrorLogControllers({logRendererErrorUseCase: createLogRendererErrorUseCase({errorLog})}),
    ], (channel, err) => errorLog.write('main', toErrorReport(`ipc ${channel}`, err)))
    const ptyInput = createPtyInputListener({terminalHost});
    ipcMain.on(ptyInput.channel, ptyInput.listener);

    const [windowStore] = createWindowStore({
      stateStorage: createWindowStateStorage(
        setTextOnlyIfChanged(withJson(appDataStorage))
      )
    }, {
      h: 0,
      w: 0,
      x: 0,
      y: 0,
      isFull: false,
      isMaxi: false,
      isMini: false
    }, () => {
      const getWindowStateUseCase = createGetWindowStateUseCase({windowStore})
      const setWindowStateUseCase = createSetWindowStateUseCase({windowStore})
      appWindow = createRendererWindow(
        `${__dirname}/preload.js`,
        `${schemeFreeterFile}://${hostFreeterApp}/index.html`,
        isLinux ? join(app.getAppPath(), 'assets', 'app-icons', '256.png') : undefined,
        uaOriginal,
        {
          getWindowStateUseCase,
          setWindowStateUseCase,
          onGuestPage: (page, guestId) => trackPermissionPage(sitePermissions, page, guestId),
          webpageAi
        },
        {
          devTools: isDevMode,
        }
      )
      const appWebContents = ElectronBrowserWindow.getAllWindows().find(w => w === appWindow)?.webContents;
      if (appWebContents) {
        appWebContents.on('did-navigate', () => {
          stopTerminals?.();
          webpageAi.closeAll();
        });
      }

      app.on('browser-window-created', (_e, win) => {
        if (win !== appWindow) {
          win.removeMenu();
        }
      });

      initTrayUseCase(appWindow);
    })
    flushWindowStore = () => windowStore.flush();
  });

}
