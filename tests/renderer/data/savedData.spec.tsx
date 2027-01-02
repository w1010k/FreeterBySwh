/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createGetWidgetApiUseCase } from '@/application/useCases/widget/getWidgetApi';
import { AppState, createAppState, currentAppStateVersion, PersistentAppState } from '@/base/state/app';
import { entityStateActions } from '@/base/state/actions';
import { createSharedState } from '@/base/state/shared';
import { WidgetEnv, WidgetSettings } from '@/base/widget';
import { WidgetApiHandlers } from '@/base/widgetApi';
import { widgetDataScope } from '@/base/widgetDataLocation';
import { createAppStateStorage } from '@/data/appStateStorage';
import { createAppStore } from '@/data/appStore';
import { registry } from '@/registry/registry';
import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { createObjectManager } from '@common/base/objectManager';
import { parseSharedStorageId } from '@common/base/sharedStorageId';
import { createInMemoryDataStorage } from '@common/infra/dataStorage/inMemoryDataStorage';
import { withJson } from '@common/infra/dataStorage/withJson';

jest.mock('@xterm/xterm', () => ({}));
jest.mock('@xterm/addon-webgl', () => ({}));

/**
 * One data folder per saved format, with made-up content. The `app` files were written by the code of the last release
 * that saved that format: v2.4.3-beta (1), v2.8.0-swh.34 (2), v2.8.0-swh.38 (3) and v2.8.0-swh.43 (4). Never rewrite one
 * to fit the current code. All of them hold the same content, as far as the format of the time could.
 */
const savedDataDir = join(__dirname, 'fixtures', 'savedData');
const versions = Array.from({ length: currentAppStateVersion }, (_, i) => i + 1);

function readDataFolder(ver: number): Record<string, string> {
  const dir = join(savedDataDir, `v${ver}`);
  return Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .map(path => [path.slice(dir.length + 1).split(sep).join('/'), readFileSync(path, 'utf-8')]));
}

function openDataFolder(files: Record<string, string>) {
  const storageAt = (path: string) => withJson(createInMemoryDataStorage(Object.fromEntries(
    Object.entries(files).filter(([file]) => file.startsWith(path)).map(([file, text]) => [file.slice(path.length), text])
  )));
  return {
    app: createInMemoryDataStorage({ app: files.app }),
    widgets: createObjectManager(async id => storageAt(`widgets/${id}/`), async () => true),
    shared: createObjectManager(async id => {
      const { widgetType, sharedKeyId } = parseSharedStorageId(id);
      return storageAt(`shared/${widgetType}/${sharedKeyId}/`);
    }, async () => true),
  };
}

async function startApp(appStorage: ReturnType<typeof openDataFolder>['app']) {
  const ready = Promise.withResolvers<void>();
  const firstRunState = entityStateActions.widgetTypes.setAll(createAppState(), registry.getWidgetTypes());
  const [appStore] = createAppStore({ stateStorage: createAppStateStorage(appStorage) }, firstRunState, ready.resolve);
  await ready.promise;
  return appStore;
}

async function setup(ver: number) {
  const files = readDataFolder(ver);
  const saved = JSON.parse(files.app) as { ver: number; obj: PersistentAppState };
  const folder = openDataFolder(files);
  const appStore = await startApp(folder.app);
  return { saved, folder, appStore, state: appStore.get() };
}

function showWidget({ folder, appStore, state }: Awaited<ReturnType<typeof setup>>, widgetId: string, env: WidgetEnv) {
  const widget = state.entities.widgets[widgetId]!;
  const type = state.entities.widgetTypes[widget.type]!;
  const deps = {
    appStore, widgetDataStorageManager: folder.widgets, sharedDataStorageManager: folder.shared
  } as Partial<Parameters<typeof createGetWidgetApiUseCase>[0]> as Parameters<typeof createGetWidgetApiUseCase>[0];
  const handlers: WidgetApiHandlers = {
    updateActionBar: jest.fn(), setHeaderTabs: jest.fn(), setContextMenuFactory: jest.fn(), exposeApi: jest.fn(),
    setDynamicTitle: jest.fn(), setUnread: jest.fn(), logActivity: jest.fn()
  };
  const widgetApi = createGetWidgetApiUseCase(deps)({ widgetId, dataScope: widgetDataScope(env), isPreview: false, handlers }, type.requiresApi ?? []);
  const { Comp } = type.widgetComp as ReactComponent<WidgetReactComponentProps<WidgetSettings>>;
  const sharedState = createSharedState(state, type.requiresState ?? []);
  return render(<Comp id={widgetId} env={env} settings={widget.settings} widgetApi={widgetApi} sharedState={sharedState} />);
}

function layoutOnThe16x8Grid({ entities }: AppState) {
  return Object.fromEntries(Object.values(entities.workflows).flatMap(
    wfl => wfl!.layout.map(({ widgetId, rect: { x, y, w, h } }) => [widgetId, [x, y, w, h]])
  ));
}

it('has a data folder for every saved format, so a new version comes with one', () => {
  expect(readdirSync(savedDataDir).sort()).toEqual(versions.map(ver => `v${ver}`));
});

describe.each(versions)('the data folder saved in format %i', ver => {
  const inWorkflow = (workflowId: string): WidgetEnv => ({ area: 'workflow', projectId: `home-v${ver}`, workflowId });

  it('is what it says', () => {
    expect(JSON.parse(readDataFolder(ver).app)).toMatchObject({ ver });
  });

  it('keeps the projects, workflows, apps, shared keys and app settings', async () => {
    const { saved: { obj }, state } = await setup(ver);
    const workflowsWithoutLayout = Object.fromEntries(Object.values(obj.entities.workflows).map(wfl => [wfl!.id, { id: wfl!.id, settings: wfl!.settings }]));
    expect(Object.keys(state.entities.projects)).toHaveLength(2);
    expect(Object.keys(state.entities.workflows)).toHaveLength(3);
    expect(state.entities.projects).toMatchObject(obj.entities.projects);
    expect(state.entities.workflows).toMatchObject(workflowsWithoutLayout);
    expect(state.entities.apps).toEqual(obj.entities.apps);
    expect(state.entities.sharedDataKeys).toEqual(obj.entities.sharedDataKeys ?? {});
    expect(state.ui).toMatchObject(obj.ui);
  });

  it('gives every project and workflow the Memory Saver settings, which format 1 did not have', async () => {
    const { projects, workflows } = (await setup(ver)).state.entities;
    for (const entity of [...Object.values(projects), ...Object.values(workflows)]) {
      expect(entity!.settings.memSaver).toEqual(expect.any(Object));
    }
  });

  it('keeps every widget with its name and settings', async () => {
    const { saved: { obj }, state } = await setup(ver);
    const { 'query-1': query, ...widgets } = obj.entities.widgets;
    expect(Object.keys(state.entities.widgets).sort()).toEqual(Object.keys(obj.entities.widgets).sort());
    expect(state.entities.widgets).toMatchObject(widgets);
    expect(state.entities.widgets['query-1']).toMatchObject({
      type: 'web-query',
      coreSettings: query!.coreSettings,
      settings: ver === 1 ? { entries: [query!.settings] } : query!.settings
    });
  });

  it('puts every widget where it was', async () => {
    const { state } = await setup(ver);
    expect(layoutOnThe16x8Grid(state)).toEqual({
      'note-1': [0, 0, 4, 4],
      'todo-1': [4, 0, 4, 4],
      'page-1': [8, 0, 8, 8],
      'query-1': [0, 4, 4, 1],
      'timer-1': [4, 4, 2, 2],
      'links-1': [6, 4, 1, 1],
      'files-1': [7, 4, 1, 1],
      'cmd-1': [6, 5, 1, 1],
      ...(ver >= 2 && { 'clock-1': [0, 5, 3, 1], 'dday-1': [0, 6, 3, 1], 'term-1': [3, 6, 3, 2], 'shared-1': [2, 1, 6, 5] }),
      ...((ver === 2 || ver === 3) && { 'explorer-1': [6, 6, 2, 2] }),
    });
  });

  it.each<[widgetId: string, workflowId: string | null, text: string]>([
    ['note-1', 'wfl-1', '사과 세 개와 우유'],
    ['shelf-1', null, '선반에 둔 메모'],
    ...(ver >= 2 ? [['shared-1', 'wfl-2', '둘이 함께 쓰는 메모'] satisfies [string, string, string]] : []),
  ])('shows the text of the note %s', async (widgetId, workflowId, text) => {
    const { container } = showWidget(await setup(ver), widgetId, workflowId ? inWorkflow(workflowId) : { area: 'shelf' });
    await waitFor(() => expect(container.querySelector('textarea')?.value ?? container.textContent).toContain(`${text} (v${ver})`));
  });

  if (ver === 1) {
    /** A limit that was decided on (D32): the list was the widget's own then, and the app reads only the one the project shares. */
    it('does not show the to-do list, and leaves its file alone', async () => {
      const app = await setup(ver);
      const oldFile = readDataFolder(ver)['widgets/todo-1/todo'];
      expect(oldFile).toContain('물 주기');
      Element.prototype.scrollIntoView = jest.fn();

      showWidget(app, 'todo-1', inWorkflow('wfl-1'));
      await userEvent.type(await screen.findByPlaceholderText('Add an item'), '새 일{Enter}');
      const list = await app.folder.shared.getObject(`to-do-list:home-v${ver}`);
      await waitFor(async () => expect(await list.getText('todo')).toContain('새 일'));

      expect(screen.getAllByRole('checkbox')).toHaveLength(1);
      expect(await (await app.folder.widgets.getObject('todo-1')).getText('todo')).toBe(oldFile);
    });
  } else {
    it('shows the to-do list', async () => {
      showWidget(await setup(ver), 'todo-1', inWorkflow('wfl-1'));
      expect(await screen.findByRole('checkbox', { name: `물 주기 (v${ver})` })).not.toBeChecked();
      expect(screen.getByRole('checkbox', { name: /창문 닫기/ })).toBeChecked();
    });
  }

  it('loses nothing when the app saves it in the current format, and keeps a copy of the old file', async () => {
    const { saved, appStore, folder, state } = await setup(ver);
    appStore.set({ ...state, ui: { ...state.ui, menuBar: !state.ui.menuBar } });
    appStore.flush();
    await waitFor(async () => expect(JSON.parse((await folder.app.getText('app'))!)).toMatchObject({ ver: currentAppStateVersion, obj: { ui: { menuBar: !state.ui.menuBar } } }));

    const { entities, ui } = (await startApp(folder.app)).get();
    expect(entities).toEqual(state.entities);
    expect(ui).toEqual({ ...state.ui, menuBar: !state.ui.menuBar });
    expect((await folder.app.getKeys()).sort()).toEqual(ver < currentAppStateVersion ? ['app', `app-old-v${ver}`] : ['app']);
    if (ver < currentAppStateVersion) {
      expect(await folder.app.getText(`app-old-v${ver}`)).toBe(JSON.stringify(saved));
    }
  });
});
