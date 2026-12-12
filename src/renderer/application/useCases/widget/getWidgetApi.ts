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
import { WidgetApiExposeApiHandler, WidgetApiLogActivityHandler, WidgetApiModuleName, WidgetApiSetContextMenuFactoryHandler, WidgetApiSetDynamicTitleHandler, WidgetApiSetHeaderTabsHandler, WidgetApiUpdateActionBarHandler, createWidgetApiFactory } from '@/base/widgetApi';
import { ObjectManager } from '@common/base/objectManager';
import { TerminalProvider } from '@/application/interfaces/terminalProvider';
import { SystemStatsProvider } from '@/application/interfaces/systemStatsProvider';
import { TranslateProvider } from '@/application/interfaces/translateProvider';
import { PtyProvider } from '@/application/interfaces/ptyProvider';
import { GetWidgetsInCurrentWorkflowUseCase } from '@/application/useCases/widget/widgetApiWidgets/getWidgetsInCurrentWorkflow';
import { AppStore } from '@/application/interfaces/store';
import { resolveWidgetSharedKeyId } from '@/base/widget';
import { sharedStorageId } from '@common/base/sharedStorageId';
import { AppState } from '@/base/state/app';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { SwitchWorkflowUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflow';
import { ShowBrowserWindowUseCase } from '@/application/useCases/browserWindow/showBrowserWindow';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { confirmDialog } from '@/helpers/confirmDialog';

const todoListWidgetType = 'to-do-list';
const appScope = 'app';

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
  ptyProvider: PtyProvider;
  getWidgetsInCurrentWorkflowUseCase: GetWidgetsInCurrentWorkflowUseCase;
  switchProjectUseCase: SwitchProjectUseCase;
  switchWorkflowUseCase: SwitchWorkflowUseCase;
  showBrowserWindowUseCase: ShowBrowserWindowUseCase;
  dialogProvider: DialogProvider;
}
function _createWidgetApiFactory({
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
  ptyProvider,
  getWidgetsInCurrentWorkflowUseCase,
  switchProjectUseCase,
  switchWorkflowUseCase,
  showBrowserWindowUseCase,
  dialogProvider,
}: Deps, forPreview: boolean) {
  return createWidgetApiFactory(
    (
      widgetId,
      updateActionBarHandler,
      setWidgetContextMenuFactoryHandler,
      exposeApiHandler,
      setDynamicTitleHandler,
      logActivityHandler,
      setHeaderTabsHandler
    ) => ({
      updateActionBar: !forPreview ? (actionBarItems) => {
        updateActionBarHandler(actionBarItems);
      } : () => undefined,
      setHeaderTabs: !forPreview ? (tabs) => {
        setHeaderTabsHandler(tabs);
      } : () => undefined,
      setContextMenuFactory: !forPreview ? (factory) => {
        setWidgetContextMenuFactoryHandler(factory);
      } : () => undefined,
      exposeApi: !forPreview ? (api) => {
        exposeApiHandler(api)
      } : () => undefined,
      setDynamicTitle: !forPreview ? (title) => {
        setDynamicTitleHandler(title);
      } : () => undefined,
      logActivity: !forPreview ? (type, payload) => {
        logActivityHandler(type, payload);
      } : () => undefined,
      confirm: !forPreview ? (message, okLabel) => confirmDialog(dialogProvider, message, okLabel) : async () => false,
      revealWidget: !forPreview ? () => {
        const state = appStore.get();
        const workflowId = findWidgetWorkflowId(state, widgetId);
        const projectId = workflowId && findWorkflowProjectId(state, workflowId);
        if (workflowId && projectId) {
          switchWorkflowUseCase(projectId, workflowId);
          switchProjectUseCase(projectId);
        }
        showBrowserWindowUseCase();
      } : () => undefined,
    }),
    {
      clipboard: () => ({
        writeBookmark: (title, url) => clipboardProvider.writeBookmark(title, url),
        writeText: (text) => clipboardProvider.writeText(text),
        copyImageAt: (webContentsId, x, y) => clipboardProvider.copyImageAt(webContentsId, x, y)
      }),
      dataStorage: (widgetId) => {
        const initState = appStore.get();
        const todoWorkflowId: EntityId | null | undefined = initState.entities.widgets[widgetId]?.type === todoListWidgetType
          ? findWidgetWorkflowId(initState, widgetId)
          : undefined;
        let todoScope = todoWorkflowId ? findWorkflowProjectId(initState, todoWorkflowId) ?? appScope : appScope;
        const resolveTodoScope = (state: AppState) => {
          if (todoWorkflowId === null || todoWorkflowId === undefined) {
            todoScope = appScope;
          } else if (state.entities.workflows[todoWorkflowId]) {
            todoScope = findWorkflowProjectId(state, todoWorkflowId) ?? appScope;
          }
          return todoScope;
        };
        const getStorage = () => {
          const state = appStore.get();
          const widget = state.entities.widgets[widgetId];
          if (!widget) {
            return todoWorkflowId !== undefined
              ? sharedDataStorageManager.getObject(sharedStorageId(todoListWidgetType, resolveTodoScope(state)))
              : widgetDataStorageManager.getObject(widgetId);
          }
          const sharedKey = resolveWidgetSharedKeyId(widget);
          if (sharedKey) {
            return sharedDataStorageManager.getObject(sharedStorageId(widget.type, sharedKey));
          }
          if (widget.type === todoListWidgetType) {
            return sharedDataStorageManager.getObject(sharedStorageId(todoListWidgetType, resolveTodoScope(state)));
          }
          return widgetDataStorageManager.getObject(widgetId);
        };
        return {
          captureTextWriter: () => {
            const widget = appStore.get().entities.widgets[widgetId];
            const sharedKey = widget && resolveWidgetSharedKeyId(widget);
            const storage = getStorage();
            return async (key, value) => {
              const target = await storage;
              if (sharedKey && (deletingSharedDataKeys?.has(sharedKey) || !appStore.get().entities.sharedDataKeys[sharedKey])) {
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
        readDir: (dirPath, opts) => fsProvider.readDir(dirPath, opts),
        search: (roots, query, opts) => fsProvider.search(roots, query, opts),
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
      pty: () => ptyProvider
    }
  )
}

export function createGetWidgetApiUseCase(deps: Deps) {
  const widgetApiFactory = _createWidgetApiFactory(deps, false);
  const widgetApiPreviewFactory = _createWidgetApiFactory(deps, true);

  function getWidgetApiUseCase(
    widgetId: EntityId,
    forPreview: boolean,
    updateActionBarHandler: WidgetApiUpdateActionBarHandler,
    setContextMenuFactoryHandler: WidgetApiSetContextMenuFactoryHandler,
    exposeApiHandler: WidgetApiExposeApiHandler,
    setDynamicTitleHandler: WidgetApiSetDynamicTitleHandler,
    logActivityHandler: WidgetApiLogActivityHandler,
    setHeaderTabsHandler: WidgetApiSetHeaderTabsHandler,
    requiredModules: WidgetApiModuleName[]
  ) {
    const factory = forPreview ? widgetApiPreviewFactory : widgetApiFactory;
    return factory(
      widgetId,
      updateActionBarHandler,
      setContextMenuFactoryHandler,
      exposeApiHandler,
      setDynamicTitleHandler,
      logActivityHandler,
      setHeaderTabsHandler,
      requiredModules
    );
  }

  return getWidgetApiUseCase;
}

export type GetWidgetApiUseCase = ReturnType<typeof createGetWidgetApiUseCase>;
