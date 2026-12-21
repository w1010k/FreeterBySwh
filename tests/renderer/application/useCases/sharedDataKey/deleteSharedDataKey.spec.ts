/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { createDeleteSharedDataKeyUseCase } from '@/application/useCases/sharedDataKey/deleteSharedDataKey';
import { createObjectManager } from '@common/base/objectManager';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureModalScreens, fixtureModalScreensData } from '@tests/base/state/fixtures/modalScreens';
import { fixtureWidgetSettings } from '@tests/base/state/fixtures/widgetSettings';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { fixtureCopyState } from '@tests/base/state/fixtures/copy';
import { fixtureWidgetA, fixtureWidgetB, fixtureWidgetC, fixtureWidgetEnvAreaShelf } from '@tests/base/fixtures/widget';
import { fixtureWorkflowA } from '@tests/base/fixtures/workflow';

const storage = (): jest.MockedObject<DataStorageRenderer> => ({
  clear: jest.fn(),
  getKeys: jest.fn(),
  getText: jest.fn(),
  deleteItem: jest.fn(),
  setText: jest.fn(),
  getJson: jest.fn(),
  setJson: jest.fn()
});

describe('deleteSharedDataKeyUseCase()', () => {
  it('keeps the key and widget references when deleting storage fails', async () => {
    const widget = fixtureWidgetA({ type: 'note', settings: { sharedKeyId: 'KEY' } });
    const [appStore] = await fixtureAppStore(fixtureAppState({ entities: {
      sharedDataKeys: { KEY: { id: 'KEY', widgetType: 'note', name: 'Shared' } },
      widgets: { [widget.id]: widget },
    } }));
    const failedStorage = storage();
    failedStorage.clear.mockRejectedValue(new Error('denied'));
    const dialog: jest.MockedObject<DialogProvider> = {
      showMessageBox: jest.fn().mockResolvedValue({ response: 0, checkboxChecked: false }),
      showOpenDirDialog: jest.fn(), showOpenFileDialog: jest.fn(), showSaveFileDialog: jest.fn(),
    };
    const useCase = createDeleteSharedDataKeyUseCase({ appStore, dialog,
      sharedDataStorageManager: createObjectManager(async () => failedStorage, async () => true),
      widgetDataStorageManager: createObjectManager(async () => storage(), async () => true),
    });
    await useCase('KEY');
    expect(appStore.get().entities.sharedDataKeys.KEY).toBeDefined();
    expect(appStore.get().entities.widgets[widget.id]?.settings.sharedKeyId).toBe('KEY');
    expect(dialog.showMessageBox).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('Could not delete') }));
  });
  it('clears the key on the widget and on the open settings draft, so OK does not restore it', async () => {
    const widget = fixtureWidgetA({ type: 'note', settings: { sharedKeyId: 'KEY' } });
    const [appStore] = await fixtureAppStore(fixtureAppState({
      entities: {
        sharedDataKeys: { KEY: { id: 'KEY', widgetType: 'note', name: 'Shared' } },
        widgets: { [widget.id]: widget },
      },
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            widgetSettings: fixtureWidgetSettings({
              widgetInEnv: { widget, env: fixtureWidgetEnvAreaShelf() }
            })
          })
        })
      }
    }));
    const dialog: jest.MockedObject<DialogProvider> = {
      showMessageBox: jest.fn().mockResolvedValue({ response: 0, checkboxChecked: false }),
      showOpenDirDialog: jest.fn(),
      showOpenFileDialog: jest.fn(),
      showSaveFileDialog: jest.fn(),
    };
    const useCase = createDeleteSharedDataKeyUseCase({
      appStore,
      dialog,
      sharedDataStorageManager: createObjectManager(async () => storage(), async () => true),
      widgetDataStorageManager: createObjectManager(async () => storage(), async () => true),
    });

    await useCase('KEY');

    const state = appStore.get();
    expect(state.entities.sharedDataKeys['KEY']).toBeUndefined();
    expect(state.entities.widgets[widget.id]?.settings.sharedKeyId).toBeNull();
    expect(state.ui.modalScreens.data.widgetSettings.widgetInEnv?.widget.settings.sharedKeyId).toBeNull();
  });
  it('clears the key in copied widgets and workflows, so a later paste does not keep a deleted key', async () => {
    const copiedWidget = fixtureWidgetB({ type: 'note', settings: { sharedKeyId: 'KEY' } });
    const otherWidget = fixtureWidgetC({ type: 'note', settings: { sharedKeyId: 'OTHER' } });
    const workflow = fixtureWorkflowA();
    const [appStore] = await fixtureAppStore(fixtureAppState({
      entities: {
        sharedDataKeys: {
          KEY: { id: 'KEY', widgetType: 'note', name: 'Shared' },
          OTHER: { id: 'OTHER', widgetType: 'note', name: 'Other' },
        },
      },
      ui: {
        copy: fixtureCopyState({
          widgets: { entities: { C1: { id: 'C1', entity: copiedWidget, deps: {} } }, list: ['C1'] },
          workflows: {
            entities: { C2: { id: 'C2', entity: workflow, deps: { widgets: { [copiedWidget.id]: copiedWidget, [otherWidget.id]: otherWidget } } } },
            list: ['C2']
          },
        })
      }
    }));
    const dialog: jest.MockedObject<DialogProvider> = {
      showMessageBox: jest.fn().mockResolvedValue({ response: 0, checkboxChecked: false }),
      showOpenDirDialog: jest.fn(), showOpenFileDialog: jest.fn(), showSaveFileDialog: jest.fn(),
    };
    const useCase = createDeleteSharedDataKeyUseCase({ appStore, dialog,
      sharedDataStorageManager: createObjectManager(async () => storage(), async () => true),
      widgetDataStorageManager: createObjectManager(async () => storage(), async () => true),
    });

    await useCase('KEY');

    const { copy } = appStore.get().ui;
    expect(copy.widgets.entities.C1?.entity.settings.sharedKeyId).toBeNull();
    expect(copy.workflows.entities.C2?.deps.widgets[copiedWidget.id]?.settings.sharedKeyId).toBeNull();
    expect(copy.workflows.entities.C2?.deps.widgets[otherWidget.id]?.settings.sharedKeyId).toBe('OTHER');
    expect(copy.widgets.list).toEqual(['C1']);
  });
});
