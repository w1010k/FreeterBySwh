/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IdGenerator } from '@/application/interfaces/idGenerator';
import { AppStore } from '@/application/interfaces/store';
import { Entity, EntityId } from '@/base/entity';
import { addOneToEntityCollection, getOneFromEntityCollection, updateOneInEntityCollection } from '@/base/entityCollection';
import { EntityIdList, mapIdListToEntityList } from '@/base/entityList';
import { AppState } from '@/base/state/app';
import { ListDraftState } from '@/base/state/ui';
import { generateCopyName } from '@/base/utils';

export interface ListItem extends Entity {
  readonly settings: { readonly name: string };
}

interface Deps<T extends ListItem, S extends ListDraftState<T>> {
  appStore: AppStore;
  idGenerator: IdGenerator;
  getDraft: (state: AppState) => S;
  updateDraft: (state: AppState, changes: Partial<ListDraftState<T>>) => AppState;
  closeScreen: (state: AppState) => AppState;
  createItem: (id: EntityId, usedNames: string[]) => T;
  copyItem: (item: T, id: EntityId, name: string) => T;
  /** What else the draft has to remember about a copy, for Save. */
  noteCopy?: (state: AppState, fromId: EntityId, copyId: EntityId) => AppState;
}

export interface ListDraftUseCases<T extends ListItem> {
  /** Adds an item with a new name at the end and selects it. */
  add: () => void;
  /** Adds a copy of the item at the end and selects it. */
  duplicate: (id: EntityId) => void;
  select: (id: EntityId) => void;
  /** Marks the item for deletion on Save, or removes the mark. */
  toggleDeletion: (id: EntityId) => void;
  reorder: (ids: EntityIdList) => void;
  updateSettings: (id: EntityId, settings: T['settings']) => void;
  /** Closes the screen and drops the draft. */
  close: () => void;
}

/** Editing the draft of a list in a manager screen. Nothing reaches the saved list before Save. While the screen is closed only `select` changes anything. */
export function createListDraftUseCases<T extends ListItem, S extends ListDraftState<T>>({
  appStore, idGenerator, getDraft, updateDraft, closeScreen, createItem, copyItem, noteCopy = state => state
}: Deps<T, S>): ListDraftUseCases<T> {
  const append = (state: AppState, makeItem: (id: EntityId, usedNames: string[]) => T): { state: AppState; id: EntityId } | null => {
    const { items, ids } = getDraft(state);
    if (items === null || ids === null) {
      return null;
    }
    const id = idGenerator();
    const item = makeItem(id, mapIdListToEntityList(items, ids).map(({ settings }) => settings.name));
    return {
      id,
      state: updateDraft(state, { currentId: id, items: addOneToEntityCollection(items, item), ids: [...ids, id] })
    };
  };

  return {
    add: () => {
      const added = append(appStore.get(), createItem);
      if (added) {
        appStore.set(added.state);
      }
    },
    duplicate: fromId => {
      const state = appStore.get();
      const from = getOneFromEntityCollection(getDraft(state).items ?? {}, fromId);
      const added = from && append(state, (id, usedNames) => copyItem(from, id, generateCopyName(from.settings.name, usedNames)));
      if (added) {
        appStore.set(noteCopy(added.state, fromId, added.id));
      }
    },
    select: id => {
      appStore.set(updateDraft(appStore.get(), { currentId: id }));
    },
    toggleDeletion: id => {
      const state = appStore.get();
      const { deleteIds } = getDraft(state);
      if (deleteIds) {
        appStore.set(updateDraft(state, { deleteIds: { ...deleteIds, [id]: !deleteIds[id] } }));
      }
    },
    reorder: ids => {
      const state = appStore.get();
      if (getDraft(state).ids !== null) {
        appStore.set(updateDraft(state, { ids }));
      }
    },
    updateSettings: (id, settings) => {
      const state = appStore.get();
      const { items } = getDraft(state);
      if (items !== null) {
        appStore.set(updateDraft(state, { items: updateOneInEntityCollection(items, { id, changes: { settings } as Partial<T> }) }));
      }
    },
    close: () => {
      appStore.set(closeScreen(appStore.get()));
    }
  };
}
