/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mockDialogProvider } from '@tests/infra/mocks/dialogProvider';
import { ClipboardProvider } from '@/application/interfaces/clipboardProvider';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { TerminalProvider } from '@/application/interfaces/terminalProvider';
import { SystemStatsProvider } from '@/application/interfaces/systemStatsProvider';
import { SitePermissionProvider } from '@/application/interfaces/sitePermissionProvider';
import { WebpageAiProvider } from '@/application/interfaces/webpageAiProvider';
import { TranslateProvider } from '@/application/interfaces/translateProvider';
import { PtyProvider } from '@/application/interfaces/ptyProvider';
import { createGetWidgetApiUseCase } from '@/application/useCases/widget/getWidgetApi';
import { ActionBarItems } from '@/base/actionBar';
import { WidgetContextMenuFactory } from '@/base/widget';
import { WidgetApi, WidgetApiModuleName, WidgetApiTarget } from '@/base/widgetApi';
import { ObjectManager, createObjectManager } from '@common/base/objectManager';
import { ProcessInfo } from '@common/base/process';
import { mockShellProvider } from '@tests/infra/mocks/shellProvider';
import { mockFsProvider } from '@tests/infra/mocks/fsProvider';
import { mockIconProvider } from '@tests/infra/mocks/iconProvider';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';
import { fixtureWorkflowA } from '@tests/base/fixtures/workflow';
import { fixtureProjectA } from '@tests/base/fixtures/project';
import { fixtureWidgetLayoutItemA } from '@tests/base/fixtures/widgetLayout';
import { sharedStorageId } from '@common/base/sharedStorageId';
import { createDeleteSharedDataKeyUseCase } from '@/application/useCases/sharedDataKey/deleteSharedDataKey';

const widgetId = 'WIDGET-ID';

function target(overrides?: Partial<WidgetApiTarget>): WidgetApiTarget {
  return {
    widgetId,
    dataScope: 'app',
    isPreview: false,
    handlers: {
      updateActionBar: jest.fn(),
      setHeaderTabs: jest.fn(),
      setContextMenuFactory: jest.fn(),
      exposeApi: jest.fn(),
      setDynamicTitle: jest.fn(),
      setUnread: jest.fn(),
      logActivity: jest.fn(),
    },
    ...overrides
  };
}

async function setup(deletingSharedDataKeys = new Set<string>()) {
  const clipboardProvider: jest.MockedObject<ClipboardProvider> = {
    writeBookmark: jest.fn(),
    writeText: jest.fn(),
    copyImageAt: jest.fn(),
  }
  const processProvider: jest.MockedObject<ProcessProvider> = {
    getProcessInfo: jest.fn()
  }
  const shellProvider = mockShellProvider({
    openApp: jest.fn(),
    openExternal: jest.fn(),
    openPath: jest.fn()
  });
  const fsProvider = mockFsProvider({
    getHomeDir: jest.fn()
  });
  const iconProvider = mockIconProvider({
    getFileIcon: jest.fn(),
    getFavicon: jest.fn()
  });

  const widgetDataStorage: jest.MockedObject<DataStorageRenderer> = {
    clear: jest.fn(),
    getKeys: jest.fn(),
    getText: jest.fn(),
    deleteItem: jest.fn(),
    setText: jest.fn(),
    getJson: jest.fn(),
    setJson: jest.fn()
  };
  const widgetDataStorageManager: ObjectManager<jest.MockedObject<DataStorageRenderer>> = createObjectManager(
    async () => widgetDataStorage,
    async () => true
  )

  const sharedDataStorage: jest.MockedObject<DataStorageRenderer> = {
    clear: jest.fn(),
    getKeys: jest.fn(),
    getText: jest.fn(),
    deleteItem: jest.fn(),
    setText: jest.fn(),
    getJson: jest.fn(),
    setJson: jest.fn()
  };
  const sharedDataStorageManager: ObjectManager<jest.MockedObject<DataStorageRenderer>> = createObjectManager(
    async () => sharedDataStorage,
    async () => true
  )

  const terminalProvider: jest.MockedObject<TerminalProvider> = {
    execCmdLines: jest.fn()
  }

  const systemStatsProvider: jest.MockedObject<SystemStatsProvider> = {
    getStats: jest.fn()
  }

  const sitePermissionProvider: jest.MockedObject<SitePermissionProvider> = {
    answer: jest.fn(),
    change: jest.fn()
  }
  const webpageAiProvider: jest.MockedObject<WebpageAiProvider> = {
    send: jest.fn(), stop: jest.fn(), answer: jest.fn(), tabOpened: jest.fn(), reload: jest.fn(), close: jest.fn()
  }
  const translateProvider: jest.MockedObject<TranslateProvider> = {
    translateTexts: jest.fn()
  }

  const ptyProvider: jest.MockedObject<PtyProvider> = {
    create: jest.fn(), write: jest.fn(), resize: jest.fn(), kill: jest.fn(), buffer: jest.fn(), onData: jest.fn(),
    onExit: jest.fn(), onTitle: jest.fn(), shells: jest.fn()
  }

  const getWidgetsInCurrentWorkflowUseCase = jest.fn();
  const switchProjectUseCase = jest.fn();
  const switchWorkflowUseCase = jest.fn();
  const showBrowserWindowUseCase = jest.fn();
  const dialogProvider = mockDialogProvider({ showMessageBox: jest.fn() }) as ReturnType<typeof mockDialogProvider> & { showMessageBox: jest.Mock };

  const [appStore] = await fixtureAppStore(fixtureAppState({}));

  const getWidgetApiUseCase = createGetWidgetApiUseCase({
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
  });
  return {
    appStore,
    clipboardProvider,
    processProvider,
    shellProvider,
    fsProvider,
    iconProvider,
    widgetDataStorage,
    widgetDataStorageManager,
    sharedDataStorage,
    sharedDataStorageManager,
    terminalProvider,
    getWidgetsInCurrentWorkflowUseCase,
    switchProjectUseCase,
    switchWorkflowUseCase,
    showBrowserWindowUseCase,
    dialogProvider,

    getWidgetApiUseCase
  }
}

describe('getWidgetApiUseCase()', () => {
  it.each<[WidgetApiModuleName[], Partial<WidgetApi>]>([
    [[], {
      updateActionBar: expect.any(Function),
      setHeaderTabs: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      setDynamicTitle: expect.any(Function),
      setUnread: expect.any(Function),
      logActivity: expect.any(Function),
      confirm: expect.any(Function),
      revealWidget: expect.any(Function),
      updateSettings: expect.any(Function),
      getNewTabUrl: expect.any(Function),
    }],
    [['clipboard'], {
      updateActionBar: expect.any(Function),
      setHeaderTabs: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      setDynamicTitle: expect.any(Function),
      setUnread: expect.any(Function),
      logActivity: expect.any(Function),
      confirm: expect.any(Function),
      revealWidget: expect.any(Function),
      updateSettings: expect.any(Function),
      getNewTabUrl: expect.any(Function),
      clipboard: expect.any(Object)
    }],
    [['dataStorage', 'shell'], {
      updateActionBar: expect.any(Function),
      setHeaderTabs: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      setDynamicTitle: expect.any(Function),
      setUnread: expect.any(Function),
      logActivity: expect.any(Function),
      confirm: expect.any(Function),
      revealWidget: expect.any(Function),
      updateSettings: expect.any(Function),
      getNewTabUrl: expect.any(Function),
      dataStorage: expect.any(Object),
      shell: expect.any(Object)
    }],
    [['icon'], {
      updateActionBar: expect.any(Function),
      setHeaderTabs: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      setDynamicTitle: expect.any(Function),
      setUnread: expect.any(Function),
      logActivity: expect.any(Function),
      confirm: expect.any(Function),
      revealWidget: expect.any(Function),
      updateSettings: expect.any(Function),
      getNewTabUrl: expect.any(Function),
      icon: expect.any(Object)
    }],
  ])('should correctly add common properties and required modules to WidgetApi, when requiredModules = %j', async (requiredModules, expectWidgetApi) => {
    const {
      getWidgetApiUseCase
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), requiredModules);

    expect(widgetApi).toEqual(expectWidgetApi);
  })

  it('should correctly setup common properties, when forPreview is false', async () => {
    const {
      getWidgetApiUseCase,
    } = await setup()
    const testVal = 'TEST-VALUE';
    const updateWidgetActionBarHandler = jest.fn();
    const setContextMenuFactoryHandler = jest.fn();
    const exposeApiHandler = jest.fn();
    const setDynamicTitleHandler = jest.fn();
    const setUnreadHandler = jest.fn();
    const setHeaderTabsHandler = jest.fn();
    const logActivityHandler = jest.fn();

    const widgetApi = getWidgetApiUseCase(target({
      isPreview: false,
      handlers: {
        updateActionBar: updateWidgetActionBarHandler,
        setHeaderTabs: setHeaderTabsHandler,
        setContextMenuFactory: setContextMenuFactoryHandler,
        exposeApi: exposeApiHandler,
        setDynamicTitle: setDynamicTitleHandler,
        setUnread: setUnreadHandler,
        logActivity: logActivityHandler,
      }
    }), []);

    widgetApi.setContextMenuFactory(testVal as unknown as WidgetContextMenuFactory);
    expect(setContextMenuFactoryHandler).toHaveBeenCalledTimes(1);
    expect(setContextMenuFactoryHandler).toHaveBeenCalledWith(testVal);

    widgetApi.updateActionBar(testVal as unknown as ActionBarItems);
    expect(updateWidgetActionBarHandler).toHaveBeenCalledTimes(1);
    expect(updateWidgetActionBarHandler).toHaveBeenCalledWith(testVal);

    widgetApi.exposeApi(testVal as unknown as object);
    expect(exposeApiHandler).toHaveBeenCalledTimes(1);
    expect(exposeApiHandler).toHaveBeenCalledWith(testVal);

    widgetApi.setDynamicTitle(testVal);
    expect(setDynamicTitleHandler).toHaveBeenCalledTimes(1);
    expect(setDynamicTitleHandler).toHaveBeenCalledWith(testVal);

    widgetApi.setUnread([]);
    expect(setUnreadHandler).toHaveBeenCalledTimes(1);
    expect(setUnreadHandler).toHaveBeenCalledWith([]);

    widgetApi.setHeaderTabs(null);
    expect(setHeaderTabsHandler).toHaveBeenCalledTimes(1);
    expect(setHeaderTabsHandler).toHaveBeenCalledWith(null);

    widgetApi.logActivity('web_search', { text: testVal });
    expect(logActivityHandler).toHaveBeenCalledTimes(1);
    expect(logActivityHandler).toHaveBeenCalledWith('web_search', { text: testVal });
  })

  it('should correctly setup common properties, when forPreview is true', async () => {
    const {
      getWidgetApiUseCase,
    } = await setup()
    const testVal = 'TEST-VALUE';
    const updateWidgetActionBarHandler = jest.fn();
    const setContextMenuFactoryHandler = jest.fn();
    const exposeApiHandler = jest.fn();
    const setDynamicTitleHandler = jest.fn();
    const setUnreadHandler = jest.fn();
    const setHeaderTabsHandler = jest.fn();
    const logActivityHandler = jest.fn();

    const widgetApi = getWidgetApiUseCase(target({
      isPreview: true,
      handlers: {
        updateActionBar: updateWidgetActionBarHandler,
        setHeaderTabs: setHeaderTabsHandler,
        setContextMenuFactory: setContextMenuFactoryHandler,
        exposeApi: exposeApiHandler,
        setDynamicTitle: setDynamicTitleHandler,
        setUnread: setUnreadHandler,
        logActivity: logActivityHandler,
      }
    }), []);

    widgetApi.setContextMenuFactory(testVal as unknown as WidgetContextMenuFactory);
    expect(setContextMenuFactoryHandler).not.toHaveBeenCalled();

    widgetApi.updateActionBar(testVal as unknown as ActionBarItems);
    expect(updateWidgetActionBarHandler).not.toHaveBeenCalled();

    widgetApi.exposeApi(testVal as unknown as object);
    expect(exposeApiHandler).not.toHaveBeenCalled();

    widgetApi.setDynamicTitle(testVal);
    expect(setDynamicTitleHandler).not.toHaveBeenCalled();

    widgetApi.setUnread([]);
    expect(setUnreadHandler).not.toHaveBeenCalled();

    widgetApi.setHeaderTabs(null);
    expect(setHeaderTabsHandler).not.toHaveBeenCalled();

    widgetApi.logActivity('web_search', { text: testVal });
    expect(logActivityHandler).not.toHaveBeenCalled();
  })

  it('should correctly setup clipboard module', async () => {
    const {
      getWidgetApiUseCase,
      clipboardProvider
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['clipboard']);

    widgetApi.clipboard.writeBookmark('title', 'url');
    expect(clipboardProvider.writeBookmark).toHaveBeenCalledTimes(1);
    expect(clipboardProvider.writeBookmark).toHaveBeenCalledWith('title', 'url');

    widgetApi.clipboard.writeText('text');
    expect(clipboardProvider.writeText).toHaveBeenCalledTimes(1);
    expect(clipboardProvider.writeText).toHaveBeenCalledWith('text');

    widgetApi.clipboard.copyImageAt(7, 10, 20);
    expect(clipboardProvider.copyImageAt).toHaveBeenCalledWith(7, 10, 20);
  })

  it('should correctly setup dataStorage module', async () => {
    const {
      getWidgetApiUseCase,
      widgetDataStorageManager
    } = await setup()
    const testVal = 'TEST-VALUE';
    const widgetApi = getWidgetApiUseCase(target(), ['dataStorage']);
    const widgetDataStorage = await widgetDataStorageManager.getObject(widgetId);

    await widgetApi.dataStorage.clear();
    expect(widgetDataStorage.clear).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.clear).toHaveBeenCalledWith();

    widgetDataStorage.getText.mockResolvedValue(testVal);
    expect(await widgetApi.dataStorage.getText('key')).toBe(testVal);
    expect(widgetDataStorage.getText).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.getText).toHaveBeenCalledWith('key');

    await widgetApi.dataStorage.remove('key');
    expect(widgetDataStorage.deleteItem).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.deleteItem).toHaveBeenCalledWith('key');

    await widgetApi.dataStorage.setText('key', 'value');
    expect(widgetDataStorage.setText).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.setText).toHaveBeenCalledWith('key', 'value');
  })

  it('captures text writes before a shared-key change while ordinary calls keep using the new scope', async () => {
    const ctx = await setup();
    const widget = fixtureWidgetA({ id: widgetId, type: 'note', settings: { sharedKeyId: null } });
    let state = ctx.appStore.get();
    ctx.appStore.set({ ...state, entities: { ...state.entities, widgets: { [widgetId]: widget } } });
    const api = ctx.getWidgetApiUseCase(target(), ['dataStorage']);
    const writer = api.dataStorage.captureTextWriter!();
    state = ctx.appStore.get();
    ctx.appStore.set({ ...state, entities: { ...state.entities,
      widgets: { [widgetId]: { ...widget, settings: { sharedKeyId: 'KEY' } } },
      sharedDataKeys: { KEY: { id: 'KEY', widgetType: 'note', name: 'Shared' } },
    } });
    await writer('note', 'private pending');
    await api.dataStorage.setText('note', 'shared new');
    expect(ctx.widgetDataStorage.setText).toHaveBeenCalledWith('note', 'private pending');
    expect(ctx.sharedDataStorage.setText).toHaveBeenCalledWith('note', 'shared new');
  });

  it('cancels a captured writer after its shared key is deleted', async () => {
    const ctx = await setup();
    const widget = fixtureWidgetA({ id: widgetId, type: 'note', settings: { sharedKeyId: 'KEY' } });
    let state = ctx.appStore.get();
    ctx.appStore.set({ ...state, entities: { ...state.entities, widgets: { [widgetId]: widget },
      sharedDataKeys: { KEY: { id: 'KEY', widgetType: 'note', name: 'Shared' } },
    } });
    const api = ctx.getWidgetApiUseCase(target(), ['dataStorage']);
    const writer = api.dataStorage.captureTextWriter!();
    await ctx.sharedDataStorage.clear();
    state = ctx.appStore.get();
    ctx.appStore.set({ ...state, entities: { ...state.entities, sharedDataKeys: {} } });
    await writer('note', 'obsolete pending');
    expect(ctx.sharedDataStorage.setText).not.toHaveBeenCalled();
    expect(ctx.widgetDataStorage.setText).not.toHaveBeenCalled();
  });

  it.each([false, true])('blocks saves until all deletions settle and resumes after failure (early failure: %s)', async earlyFailure => {
    const deleting = new Set<string>();
    const ctx = await setup(deleting);
    const widget = fixtureWidgetA({ id: widgetId, type: 'note', settings: { sharedKeyId: 'KEY' } });
    const state = ctx.appStore.get();
    ctx.appStore.set({ ...state, entities: { ...state.entities, widgets: { [widgetId]: widget },
      sharedDataKeys: { KEY: { id: 'KEY', widgetType: 'note', name: 'Shared' } },
    } });
    const api = ctx.getWidgetApiUseCase(target(), ['dataStorage']);
    const writer = api.dataStorage.captureTextWriter!();
    let failClear!: (error: Error) => void;
    ctx.widgetDataStorage.clear.mockImplementation(() => new Promise((_resolve, reject) => { failClear = reject; }));
    if (earlyFailure) {
      ctx.sharedDataStorage.clear.mockRejectedValueOnce(new Error('early failure'));
    }
    const showMessageBox = jest.fn().mockResolvedValue({ response: 0, checkboxChecked: false });
    const remove = createDeleteSharedDataKeyUseCase({
      appStore: ctx.appStore, sharedDataStorageManager: ctx.sharedDataStorageManager,
      widgetDataStorageManager: ctx.widgetDataStorageManager, deletingSharedDataKeys: deleting,
      dialog: { showMessageBox, showOpenDirDialog: jest.fn(), showOpenFileDialog: jest.fn(), showSaveFileDialog: jest.fn() },
    });
    const pendingDelete = remove('KEY');
    for (let i = 0; i < 5; i++) { await Promise.resolve(); }
    expect(ctx.sharedDataStorage.clear).toHaveBeenCalled();
    await writer('note', 'during delete');
    expect(ctx.sharedDataStorage.setText).not.toHaveBeenCalled();
    await remove('KEY');
    expect(showMessageBox).toHaveBeenCalledTimes(1);
    failClear(new Error('denied'));
    await pendingDelete;
    expect(deleting.size).toBe(0);
    await writer('note', 'after failure');
    expect(ctx.sharedDataStorage.setText).toHaveBeenCalledWith('note', 'after failure');
  });

  it('should correctly setup process module', async () => {
    const {
      getWidgetApiUseCase,
      processProvider
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['process']);

    const processInfo = { some: 'info' } as unknown as ProcessInfo;
    processProvider.getProcessInfo.mockReturnValue(processInfo)
    expect(widgetApi.process.getProcessInfo()).toBe(processInfo);
    expect(processProvider.getProcessInfo).toHaveBeenCalledTimes(1);
    expect(processProvider.getProcessInfo).toHaveBeenCalledWith();
  })

  it('should correctly setup shell module', async () => {
    const {
      getWidgetApiUseCase,
      shellProvider
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['shell']);

    widgetApi.shell.openApp('app/path', ['arg1', 'arg2']);
    expect(shellProvider.openApp).toHaveBeenCalledTimes(1);
    expect(shellProvider.openApp).toHaveBeenCalledWith('app/path', ['arg1', 'arg2']);

    widgetApi.shell.openExternalUrl('test://url');
    expect(shellProvider.openExternal).toHaveBeenCalledTimes(1);
    expect(shellProvider.openExternal).toHaveBeenCalledWith('test://url');

    widgetApi.shell.openPath('some/file/path');
    expect(shellProvider.openPath).toHaveBeenCalledTimes(1);
    expect(shellProvider.openPath).toHaveBeenCalledWith('some/file/path');
  })

  it('should correctly setup fs module', async () => {
    const {
      getWidgetApiUseCase,
      fsProvider
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['fs']);

    widgetApi.fs.getHomeDir();
    expect(fsProvider.getHomeDir).toHaveBeenCalledTimes(1);

  })

  it('should correctly setup icon module', async () => {
    const {
      getWidgetApiUseCase,
      iconProvider
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['icon']);

    widgetApi.icon.getFileIcon('/some/path');
    expect(iconProvider.getFileIcon).toHaveBeenLastCalledWith('/some/path', undefined);

    widgetApi.icon.getFileIcon('/some/path', true);
    expect(iconProvider.getFileIcon).toHaveBeenLastCalledWith('/some/path', true);

    widgetApi.icon.getFavicon('https://example.com');
    expect(iconProvider.getFavicon).toHaveBeenLastCalledWith('https://example.com', undefined);

    widgetApi.icon.getFavicon('https://example.com', true);
    expect(iconProvider.getFavicon).toHaveBeenLastCalledWith('https://example.com', true);
  })

  it('should correctly setup terminal module', async () => {
    const {
      getWidgetApiUseCase,
      terminalProvider
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['terminal']);

    widgetApi.terminal.execCmdLines(['cmd1', 'cmd2'], 'cwd');
    expect(terminalProvider.execCmdLines).toHaveBeenCalledTimes(1);
    expect(terminalProvider.execCmdLines).toHaveBeenCalledWith(['cmd1', 'cmd2'], 'cwd');
  })

  it('should correctly setup widgets module', async () => {
    const {
      getWidgetApiUseCase,
      getWidgetsInCurrentWorkflowUseCase
    } = await setup()

    const widgetApi = getWidgetApiUseCase(target(), ['widgets']);

    widgetApi.widgets.getWidgetsInCurrentWorkflow('widget-type');
    expect(getWidgetsInCurrentWorkflowUseCase).toHaveBeenCalledTimes(1);
    expect(getWidgetsInCurrentWorkflowUseCase).toHaveBeenCalledWith('widget-type');
  })

  it('confirm() asks through an OS message box and is true only for the OK button', async () => {
    const { getWidgetApiUseCase, dialogProvider } = await setup();
    const widgetApi = getWidgetApiUseCase(target(), []);

    dialogProvider.showMessageBox.mockResolvedValueOnce({ response: 0 });
    await expect(widgetApi.confirm('Delete 2 items?', 'Delete Items')).resolves.toBe(true);
    expect(dialogProvider.showMessageBox).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Delete 2 items?', buttons: ['Delete Items', 'Cancel'], cancelId: 1,
    }));

    dialogProvider.showMessageBox.mockResolvedValueOnce({ response: 1 });
    await expect(widgetApi.confirm('Delete 2 items?', 'Delete Items')).resolves.toBe(false);
  })

  describe('revealWidget', () => {
    async function setupWidgetInProject() {
      const ctx = await setup();
      const workflow = fixtureWorkflowA({ layout: [fixtureWidgetLayoutItemA({ widgetId })] });
      const project = fixtureProjectA({ workflowIds: [workflow.id] });
      const state = ctx.appStore.get();
      ctx.appStore.set({
        ...state,
        entities: {
          ...state.entities,
          projects: { [project.id]: project },
          workflows: { [workflow.id]: workflow },
          widgets: { [widgetId]: fixtureWidgetA({ id: widgetId }) },
        }
      });
      return { ...ctx, workflow, project };
    }

    it('switches to the project and workflow that hold the widget, then shows the window', async () => {
      const {
        getWidgetApiUseCase, switchProjectUseCase, switchWorkflowUseCase, showBrowserWindowUseCase, workflow, project
      } = await setupWidgetInProject();
      const widgetApi = getWidgetApiUseCase(target(), []);

      widgetApi.revealWidget();

      expect(switchProjectUseCase).toHaveBeenCalledWith(project.id);
      expect(switchWorkflowUseCase).toHaveBeenCalledWith(project.id, workflow.id);
      expect(switchWorkflowUseCase.mock.invocationCallOrder[0]).toBeLessThan(switchProjectUseCase.mock.invocationCallOrder[0]);
      expect(showBrowserWindowUseCase).toHaveBeenCalledTimes(1);
      expect(switchProjectUseCase.mock.invocationCallOrder[0]).toBeLessThan(showBrowserWindowUseCase.mock.invocationCallOrder[0]);
    })

    it('only shows the window for a widget in no workflow (shelf)', async () => {
      const { getWidgetApiUseCase, switchProjectUseCase, switchWorkflowUseCase, showBrowserWindowUseCase } = await setupWidgetInProject();

      getWidgetApiUseCase(target({ widgetId: 'SHELF-WIDGET' }), []).revealWidget();

      expect(switchProjectUseCase).not.toHaveBeenCalled();
      expect(switchWorkflowUseCase).not.toHaveBeenCalled();
      expect(showBrowserWindowUseCase).toHaveBeenCalledTimes(1);
    })

    it('does nothing in a preview', async () => {
      const { getWidgetApiUseCase, switchProjectUseCase, switchWorkflowUseCase, showBrowserWindowUseCase } = await setupWidgetInProject();

      const previewApi = getWidgetApiUseCase(target({ isPreview: true }), []);
      previewApi.revealWidget();

      expect(switchProjectUseCase).not.toHaveBeenCalled();
      expect(switchWorkflowUseCase).not.toHaveBeenCalled();
      expect(showBrowserWindowUseCase).not.toHaveBeenCalled();
    })
  })

  describe('updateSettings', () => {
    async function setupWithWidget() {
      const ctx = await setup();
      const state = ctx.appStore.get();
      const widget = fixtureWidgetA({ id: widgetId, settings: { a: 1 } });
      ctx.appStore.set({ ...state, entities: { ...state.entities, widgets: { [widgetId]: widget } } });
      return ctx;
    }

    it('changes the current settings of the widget', async () => {
      const { getWidgetApiUseCase, appStore } = await setupWithWidget();
      const { updateSettings } = getWidgetApiUseCase(target(), []);

      updateSettings(settings => ({ ...settings, b: 2 }));
      updateSettings(settings => ({ ...settings, c: 3 }));

      expect(appStore.get().entities.widgets[widgetId]?.settings).toEqual({ a: 1, b: 2, c: 3 });
    })

    it('does nothing in a preview or for a widget that is gone', async () => {
      const { getWidgetApiUseCase, appStore } = await setupWithWidget();
      const state = appStore.get();
      const update = jest.fn();

      getWidgetApiUseCase(target({ isPreview: true }), []).updateSettings(update);
      getWidgetApiUseCase(target({ widgetId: 'GONE' }), []).updateSettings(update);

      expect(update).not.toHaveBeenCalled();
      expect(appStore.get()).toBe(state);
    })
  })

  describe('to-do-list dataStorage scope', () => {
    async function setupTodoInProject(readFirst = true) {
      const ctx = await setup();
      const workflow = fixtureWorkflowA({ layout: [fixtureWidgetLayoutItemA({ widgetId })] });
      const project = fixtureProjectA({ workflowIds: [workflow.id] });
      const state = ctx.appStore.get();
      ctx.appStore.set({
        ...state,
        entities: {
          ...state.entities,
          projects: { [project.id]: project },
          workflows: { [workflow.id]: workflow },
          widgets: { [widgetId]: fixtureWidgetA({ id: widgetId, type: 'to-do-list' }) },
        }
      });
      const getObject = jest.spyOn(ctx.sharedDataStorageManager, 'getObject');
      const widgetApi = ctx.getWidgetApiUseCase(target({ dataScope: project.id }), ['dataStorage']);
      if (readFirst) {
        await widgetApi.dataStorage.getJson('todo');
        expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', project.id));
      }
      return { ...ctx, getObject, widgetApi, workflow, project };
    }

    it('keeps writing to the project bucket after the widget is deleted', async () => {
      const { appStore, getObject, widgetApi, widgetDataStorage, workflow, project } = await setupTodoInProject();
      const state = appStore.get();
      appStore.set({
        ...state,
        entities: {
          ...state.entities,
          workflows: { [workflow.id]: { ...workflow, layout: [] } },
          widgets: {},
        }
      });

      await widgetApi.dataStorage.setJson('todo', { items: [] });

      expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', project.id));
      expect(widgetDataStorage.setJson).not.toHaveBeenCalled();
    })

    it('keeps the old instance on the project bucket after the widget moves to the shelf', async () => {
      const { appStore, getObject, getWidgetApiUseCase, widgetApi, workflow, project } = await setupTodoInProject();
      const state = appStore.get();
      appStore.set({
        ...state,
        entities: {
          ...state.entities,
          workflows: { [workflow.id]: { ...workflow, layout: [] } },
        }
      });

      await widgetApi.dataStorage.setJson('todo', { items: [] });
      expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', project.id));

      const shelfApi = getWidgetApiUseCase(target(), ['dataStorage']);
      await shelfApi.dataStorage.setJson('todo', { items: [] });
      expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', 'app'));
    })
    it('pins the project bucket at API creation, even if the first storage call comes after the move', async () => {
      const { appStore, getObject, widgetApi, workflow, project } = await setupTodoInProject(false);
      const state = appStore.get();
      appStore.set({
        ...state,
        entities: {
          ...state.entities,
          workflows: { [workflow.id]: { ...workflow, layout: [] } },
        }
      });

      await widgetApi.dataStorage.setJson('todo', { items: [] });

      expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', project.id));
    })

    it('keeps each instance on its own project when the workflow moves to another project', async () => {
      const { getObject, getWidgetApiUseCase, widgetApi, project } = await setupTodoInProject();
      const movedApi = getWidgetApiUseCase(target({ dataScope: 'PROJECT-B' }), ['dataStorage']);

      await movedApi.dataStorage.setJson('todo', { items: [] });
      expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', 'PROJECT-B'));

      await widgetApi.dataStorage.setJson('todo', { items: [] });
      expect(getObject).toHaveBeenLastCalledWith(sharedStorageId('to-do-list', project.id));
    })
  })

})
