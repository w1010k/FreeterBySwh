/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ClipboardProvider } from '@/application/interfaces/clipboardProvider';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { FsProvider } from '@/application/interfaces/fsProvider';
import { IconProvider } from '@/application/interfaces/iconProvider';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { EntityId } from '@/base/entity';
import { WidgetApiHandlers, WidgetApiModuleName, WidgetApiTarget, createWidgetApiFactory } from '@/base/widgetApi';
import { ObjectManager } from '@common/base/objectManager';
import { TerminalProvider } from '@/application/interfaces/terminalProvider';
import { SystemStatsProvider } from '@/application/interfaces/systemStatsProvider';
import { SitePermissionProvider } from '@/application/interfaces/sitePermissionProvider';
import { WebpageAiProvider } from '@/application/interfaces/webpageAiProvider';
import { TranslateProvider } from '@/application/interfaces/translateProvider';
import { PtyProvider } from '@/application/interfaces/ptyProvider';
import { GetWidgetsInCurrentWorkflowUseCase } from '@/application/useCases/widget/widgetApiWidgets/getWidgetsInCurrentWorkflow';
import { AppStore } from '@/application/interfaces/store';
import { locateWidgetData } from '@/base/widgetDataLocation';
import { AppState } from '@/base/state/app';
import { entityStateActions } from '@/base/state/actions';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { SwitchWorkflowUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflow';
import { ShowBrowserWindowUseCase } from '@/application/useCases/browserWindow/showBrowserWindow';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { confirmDialog } from '@/helpers/confirmDialog';

const noop = () => undefined;
const previewHandlers: WidgetApiHandlers = {
  updateActionBar: noop,
  setHeaderTabs: noop,
  setContextMenuFactory: noop,
  exposeApi: noop,
  setDynamicTitle: noop,
  setUnread: noop,
  logActivity: noop,
};

/**
 * Find the workflow whose layout holds the widget. Returns `null` if the
 * widget lives on the shelf (app-wide) or isn't placed in any workflow.
 */
function findWidgetWorkflowId(state: AppState, widgetId: EntityId): EntityId | null {
  for (const workflow of Object.values(state.entities.workflows)) {
    if (workflow && workflow.layout.some(item => item.widgetId === widgetId)) {
      return workflow.id;
    }
  }
  return null;
}

/** Find the project that lists the workflow, or `null` if none does. */
function findWorkflowProjectId(state: AppState, workflowId: EntityId): EntityId | null {
  for (const project of Object.values(state.entities.projects)) {
    if (project && project.workflowIds.includes(workflowId)) {
      return project.id;
    }
  }
  return null;
}

interface Deps {
  appStore: AppStore;
  clipboardProvider: ClipboardProvider;
  widgetDataStorageManager: ObjectManager<DataStorageRenderer>;
  sharedDataStorageManager: ObjectManager<DataStorageRenderer>;
  deletingSharedDataKeys?: ReadonlySet<EntityId>;
  processProvider: ProcessProvider;
  shellProvider: ShellProvider;
  fsProvider: FsProvider;
  iconProvider: IconProvider;
  terminalProvider: TerminalProvider;
  systemStatsProvider: SystemStatsProvider;
  translateProvider: TranslateProvider;
  sitePermissionProvider: SitePermissionProvider;
  webpageAiProvider: WebpageAiProvider;
  ptyProvider: PtyProvider;
  getWidgetsInCurrentWorkflowUseCase: GetWidgetsInCurrentWorkflowUseCase;
  switchProjectUseCase: SwitchProjectUseCase;
  switchWorkflowUseCase: SwitchWorkflowUseCase;
  showBrowserWindowUseCase: ShowBrowserWindowUseCase;
  dialogProvider: DialogProvider;
}

export function createGetWidgetApiUseCase({
  appStore,
  clipboardProvider,
  processProvider,
  shellProvider,
  fsProvider,
  iconProvider,
  widgetDataStorageManager,
  sharedDataStorageManager,
  deletingSharedDataKeys,
  terminalProvider,
  systemStatsProvider,
  translateProvider,
  sitePermissionProvider,
  webpageAiProvider,
  ptyProvider,
  getWidgetsInCurrentWorkflowUseCase,
  switchProjectUseCase,
  switchWorkflowUseCase,
  showBrowserWindowUseCase,
  dialogProvider,
}: Deps) {
  const widgetApiFactory = createWidgetApiFactory(
    ({ widgetId, isPreview, handlers }) => ({
      ...handlers,
      confirm: !isPreview ? (message, okLabel) => confirmDialog(dialogProvider, message, okLabel) : async () => false,
      /**
       * The place of the widget is looked up at each call: its workflow can move while it is mounted. The workflow goes
       * first, so that the project switch activates that one and not the one it had open. The window comes last,
       * already showing the widget.
       */
      revealWidget: !isPreview ? () => {
        const state = appStore.get();
        const workflowId = findWidgetWorkflowId(state, widgetId);
        const projectId = workflowId && findWorkflowProjectId(state, workflowId);
        if (workflowId && projectId) {
          switchWorkflowUseCase(projectId, workflowId);
          switchProjectUseCase(projectId);
        }
        showBrowserWindowUseCase();
      } : noop,
      /**
       * Gives the settings as they are at the call, so that calls in a row lose nothing. Nothing in the preview, where
       * the draft would go another way.
       */
      updateSettings: !isPreview ? update => {
        const state = appStore.get();
        const widget = state.entities.widgets[widgetId];
        if (widget) {
          appStore.set(entityStateActions.widgets.updateOne(state, { id: widgetId, changes: { settings: update(widget.settings) } }));
        }
      } : noop,
      getNewTabUrl: () => (isPreview ? '' : appStore.get().ui.appConfig.newTabUrl),
    }),
    {
      clipboard: () => ({
        writeBookmark: (title, url) => clipboardProvider.writeBookmark(title, url),
        writeText: (text) => clipboardProvider.writeText(text),
        copyImageAt: (webContentsId, x, y) => clipboardProvider.copyImageAt(webContentsId, x, y)
      }),
      dataStorage: ({ widgetId, dataScope }) => {
        const widgetType = appStore.get().entities.widgets[widgetId]?.type;
        const locate = () => locateWidgetData(appStore.get(), { widgetId, widgetType, scope: dataScope });
        /** Chosen at each call, so that a change of the shared key takes effect without a new API object. */
        const getStorage = () => {
          const { store, id } = locate();
          return (store === 'shared' ? sharedDataStorageManager : widgetDataStorageManager).getObject(id);
        };
        return {
          captureTextWriter: () => {
            const location = locate();
            const sharedKeyId = location.store === 'shared' ? location.sharedKeyId : undefined;
            const storage = getStorage();
            return async (key, value) => {
              const target = await storage;
              if (sharedKeyId && (deletingSharedDataKeys?.has(sharedKeyId) || !appStore.get().entities.sharedDataKeys[sharedKeyId])) {
                return;
              }
              await target.setText(key, value);
            };
          },
          clear: async () => (await getStorage()).clear(),
          getJson: async (key) => (await getStorage()).getJson(key),
          getText: async (key) => (await getStorage()).getText(key),
          remove: async (key) => (await getStorage()).deleteItem(key),
          setJson: async (key, value) => (await getStorage()).setJson(key, value),
          setText: async (key, value) => (await getStorage()).setText(key, value),
          getKeys: async () => (await getStorage()).getKeys()
        }
      },
      process: () => ({
        getProcessInfo: () => processProvider.getProcessInfo()
      }),
      icon: () => ({
        getFileIcon: (path, bypassCache) => iconProvider.getFileIcon(path, bypassCache),
        getFavicon: (url, bypassCache) => iconProvider.getFavicon(url, bypassCache)
      }),
      shell: () => ({
        openApp: (appPath, args) => shellProvider.openApp(appPath, args),
        openExternalUrl: (url) => shellProvider.openExternal(url),
        openPath: (path) => shellProvider.openPath(path)
      }),
      fs: () => ({
        getHomeDir: () => fsProvider.getHomeDir(),
      }),
      terminal: () => ({
        execCmdLines: (cmdLines, cwd) => terminalProvider.execCmdLines(cmdLines, cwd)
      }),
      widgets: () => ({
        getWidgetsInCurrentWorkflow: (widgetTypeId) => getWidgetsInCurrentWorkflowUseCase(widgetTypeId)
      }),
      systemStats: () => ({
        getStats: () => systemStatsProvider.getStats()
      }),
      translate: () => ({
        translateTexts: (texts) => translateProvider.translateTexts(texts)
      }),
      sitePermissions: () => ({
        answer: (guestId, questionId, answer) => sitePermissionProvider.answer(guestId, questionId, answer),
        change: (guestId, site, kind, decision) => sitePermissionProvider.change(guestId, site, kind, decision)
      }),
      ai: ({ widgetId }) => ({
        send: (text, guestId) => webpageAiProvider.send(widgetId, text, guestId),
        stop: () => webpageAiProvider.stop(widgetId),
        answer: (askId, isAllowed) => webpageAiProvider.answer(widgetId, askId, isAllowed),
        tabOpened: (requestId, guestId) => webpageAiProvider.tabOpened(widgetId, requestId, guestId),
        reload: guestId => webpageAiProvider.reload(widgetId, guestId),
        close: () => webpageAiProvider.close(widgetId)
      }),
      pty: () => ptyProvider
    }
  )

  return function getWidgetApiUseCase(target: WidgetApiTarget, requiredModules: WidgetApiModuleName[]) {
    return widgetApiFactory(target.isPreview ? { ...target, handlers: previewHandlers } : target, requiredModules);
  }
}

export type GetWidgetApiUseCase = ReturnType<typeof createGetWidgetApiUseCase>;
