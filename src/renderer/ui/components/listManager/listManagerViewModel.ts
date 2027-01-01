/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ListDraftUseCases, ListItem } from '@/application/useCases/listDraft/createListDraftUseCases';
import { EntityId } from '@/base/entity';
import { mapIdListToEntityList } from '@/base/entityList';
import { moveItemInList } from '@/base/list';
import { AppState } from '@/base/state/app';
import { ListDraftState } from '@/base/state/ui';
import { UseAppState } from '@/ui/hooks/appState';
import { DragEvent, useCallback, useMemo, useRef, useState } from 'react';

type Deps<T extends ListItem> = {
  useAppState: UseAppState;
  getDraft: (state: AppState) => ListDraftState<T>;
  draftUseCases: ListDraftUseCases<T>;
  saveChangesUseCase: () => unknown;
}

/** The view model of a manager screen: a list to select, add, duplicate, delete and order items in, next to the settings of the selected one. */
export function createListManagerViewModelHook<T extends ListItem>({ useAppState, getDraft, draftUseCases, saveChangesUseCase }: Deps<T>) {
  function useViewModel() {
    const { items, ids, deleteIds, currentId } = useAppState(state => {
      const { items, ids, deleteIds, currentId } = getDraft(state);
      return { items, ids, deleteIds, currentId };
    });
    const [drag, setDrag] = useState<{ id: EntityId; overId: EntityId | null } | null>(null);
    const [addedTrigger, setAddedTrigger] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    /** A second OK while saving is ignored: it would return at once and turn the editing back on. */
    const isSavingRef = useRef(false);

    const itemList = useMemo(() => mapIdListToEntityList(items || {}, ids || []), [ids, items]);
    const currentSettings: T['settings'] | null = (currentId && items?.[currentId]?.settings) || null;

    const moveTo = (id: EntityId, targetIdx: number) => {
      const idx = ids ? ids.indexOf(id) : -1;
      if (ids && idx !== -1 && targetIdx >= 0 && targetIdx < ids.length) {
        draftUseCases.reorder(moveItemInList(ids, idx, targetIdx));
      }
    };
    const setDragOver = (overId: EntityId | null) => {
      if (drag && drag.overId !== overId) {
        setDrag({ ...drag, overId });
      }
    };

    return {
      isOpen: items !== null && ids !== null && deleteIds !== null,
      currentSettings,
      updateSettings: useCallback((settings: T['settings']) => draftUseCases.updateSettings(currentId, settings), [currentId]),
      /** Saving can take a while (copying widget data). The draft must not change meanwhile; Cancel still works and stops it. */
      isSaving,
      onOkClick: useCallback(async () => {
        if (isSavingRef.current) {
          return;
        }
        isSavingRef.current = true;
        setIsSaving(true);
        try {
          await saveChangesUseCase();
        } finally {
          isSavingRef.current = false;
          setIsSaving(false);
        }
      }, []),
      onCancelClick: useCallback(() => draftUseCases.close(), []),
      /** Changes with every added item. */
      addedTrigger,
      list: {
        itemList,
        currentId,
        deleteIds: deleteIds || {},
        dropAreaId: drag?.overId || null,
        onAdd: () => {
          draftUseCases.add();
          setAddedTrigger(!addedTrigger);
        },
        onSelect: draftUseCases.select,
        onDuplicate: draftUseCases.duplicate,
        onToggleDeletion: draftUseCases.toggleDeletion,
        /** One place up (-1) or down (1): the keyboard and button way to do what dragging an item does. */
        onMove: (id: EntityId, offset: -1 | 1) => moveTo(id, (ids ? ids.indexOf(id) : -1) + offset),
        onDragStart: (id: EntityId) => setDrag({ id, overId: null }),
        onDragEnd: () => setDrag(null),
        onDragEnter: setDragOver,
        onDragLeave: () => setDragOver(null),
        onDragOver: (id: EntityId, evt: DragEvent<HTMLElement>) => {
          if (drag) {
            setDragOver(id);
            evt.preventDefault();
            evt.dataTransfer.dropEffect = 'move';
          }
        },
        onDrop: (id: EntityId) => {
          if (drag) {
            moveTo(drag.id, ids ? ids.indexOf(id) : -1);
          }
        },
      }
    };
  }

  return useViewModel;
}

export type ListManagerViewModel<T extends ListItem> = ReturnType<ReturnType<typeof createListManagerViewModelHook<T>>>;
