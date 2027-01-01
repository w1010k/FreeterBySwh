/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { AppStore } from '@/application/interfaces/store';
import { EntityId } from '@/base/entity';
import { entityStateActions, modalScreensStateActions } from '@/base/state/actions';
import { EntityCollection, getEntitiesArrayFromEntityCollection } from '@/base/entityCollection';
import { resolveWidgetSharedKeyId, Widget } from '@/base/widget';
import { AppState } from '@/base/state/app';
import { ObjectManager } from '@common/base/objectManager';
import { sharedStorageId } from '@common/base/sharedStorageId';

type Deps = {
  appStore: AppStore;
  dialog: DialogProvider;
  sharedDataStorageManager: ObjectManager<DataStorageRenderer>;
  widgetDataStorageManager: ObjectManager<DataStorageRenderer>;
  deletingSharedDataKeys?: Set<EntityId>;
}

function clearKeyInWidget(widget: Widget, keyId: EntityId): Widget {
  return resolveWidgetSharedKeyId(widget) === keyId
    ? { ...widget, settings: { ...widget.settings, sharedKeyId: null } }
    : widget;
}

function clearKeyInWidgets(widgets: EntityCollection<Widget>, keyId: EntityId): EntityCollection<Widget> {
  const out: EntityCollection<Widget> = {};
  for (const [id, widget] of Object.entries(widgets)) {
    if (widget) {
      out[id] = clearKeyInWidget(widget, keyId);
    }
  }
  return out;
}

/** Without this, a Note pasted later would be born with the deleted key, and what is typed in it would be dropped. */
function clearSharedKeyInCopies(state: AppState, keyId: EntityId): AppState {
  const { widgets, workflows } = state.ui.copy;
  const copiedWidgets: typeof widgets.entities = {};
  for (const [id, item] of Object.entries(widgets.entities)) {
    if (item) {
      copiedWidgets[id] = { ...item, entity: clearKeyInWidget(item.entity, keyId) };
    }
  }
  const copiedWorkflows: typeof workflows.entities = {};
  for (const [id, item] of Object.entries(workflows.entities)) {
    if (item) {
      copiedWorkflows[id] = { ...item, deps: { ...item.deps, widgets: clearKeyInWidgets(item.deps.widgets, keyId) } };
    }
  }
  return {
    ...state,
    ui: {
      ...state.ui,
      copy: {
        widgets: { ...widgets, entities: copiedWidgets },
        workflows: { ...workflows, entities: copiedWorkflows },
      },
    },
  };
}

export function createDeleteSharedDataKeyUseCase({
  appStore,
  dialog,
  sharedDataStorageManager,
  widgetDataStorageManager,
  deletingSharedDataKeys = new Set<EntityId>(),
}: Deps) {
  /** When any clear fails, the key stays. A second delete of the same key is ignored while the first runs. */
  return async function deleteSharedDataKeyUseCase(keyId: EntityId) {
    const initialState = appStore.get();
    const key = initialState.entities.sharedDataKeys[keyId];
    if (!key || deletingSharedDataKeys.has(keyId)) {
      return;
    }

    const affectedWidgets = getEntitiesArrayFromEntityCollection(initialState.entities.widgets)
      .filter(w => resolveWidgetSharedKeyId(w) === keyId);

    const res = await dialog.showMessageBox({
      message: `Delete the shared key "${key.name}"? This also erases the shared content and clears ${affectedWidgets.length} widget(s) using it.`,
      buttons: ['Delete', 'Cancel'],
      cancelId: 1,
      defaultId: 1,
      type: 'warning',
    });
    if (res.response !== 0 || deletingSharedDataKeys.has(keyId) || !appStore.get().entities.sharedDataKeys[keyId]) {
      return;
    }

    deletingSharedDataKeys.add(keyId);
    try {
      const results = await Promise.allSettled([
        sharedDataStorageManager.getObject(sharedStorageId(key.widgetType, keyId)).then(s => s.clear()),
        ...affectedWidgets.map(w => widgetDataStorageManager.getObject(w.id).then(s => s.clear())),
      ]);
      const failure = results.find(result => result.status === 'rejected');
      if (failure?.status === 'rejected') {
        throw failure.reason;
      }

      /** Read again: the state may have changed while the dialog and the clears ran. */
      let next = appStore.get();
      next = entityStateActions.sharedDataKeys.removeOne(next, keyId);
      for (const w of affectedWidgets) {
        const current = next.entities.widgets[w.id];
        if (!current || resolveWidgetSharedKeyId(current) !== keyId) {
          continue;
        }
        next = entityStateActions.widgets.updateOne(next, {
          id: w.id,
          changes: {
            settings: { ...current.settings, sharedKeyId: null },
          },
        });
      }
      next = clearSharedKeyInCopies(next, keyId);
      /**
       * The settings screen that started the delete holds its own draft: with the key left in it, OK would write the
       * deleted id back.
       */
      const draft = next.ui.modalScreens.data.widgetSettings.widgetInEnv;
      if (draft && resolveWidgetSharedKeyId(draft.widget) === keyId) {
        next = modalScreensStateActions.updateModalScreen(next, 'widgetSettings', {
          widgetInEnv: {
            ...draft,
            widget: {
              ...draft.widget,
              settings: { ...draft.widget.settings, sharedKeyId: null },
            },
          },
        });
      }
      appStore.set(next);
    } catch (error) {
      console.error('Could not delete shared data.', error);
      await dialog.showMessageBox({
        type: 'warning',
        message: 'Could not delete all shared data. The shared key was kept. Check disk access and try again.',
        buttons: ['OK'],
      });
    } finally {
      deletingSharedDataKeys.delete(keyId);
    }
  }
}

export type DeleteSharedDataKeyUseCase = ReturnType<typeof createDeleteSharedDataKeyUseCase>;
