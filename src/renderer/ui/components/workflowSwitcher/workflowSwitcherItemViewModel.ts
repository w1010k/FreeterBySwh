/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EntityId } from '@/base/entity';
import { ActionBarItems } from '@/base/actionBar';
import { UnreadBadge } from '@/base/unread';
import React, { DragEvent, MouseEvent, useCallback, useEffect, useMemo, useRef } from 'react';

export type ItemActionBarItemsFactory = (id: EntityId) => ActionBarItems;

export interface WorkflowSwitcherItemProps {
  id: string;
  name: string;
  /**
   * Drawn in the empty place on the right (the action bar's in Edit Mode), so that it does not change the width of the
   * tab as it comes and goes.
   */
  unread?: UnreadBadge;
  isEditMode: boolean;
  isCurrent: boolean;
  isDropArea: boolean;
  isEditNameMode: boolean;
  actionBarItemsFactory: ItemActionBarItemsFactory;
  onClick: (evt: MouseEvent<HTMLElement>, itemId: EntityId) => void;
  onContextMenu: (evt: MouseEvent<HTMLElement>, itemId: EntityId) => void;
  onDragStart: (evt: DragEvent<HTMLElement>, itemId: EntityId) => void;
  onDragEnd: (evt: DragEvent<HTMLElement>, itemId: EntityId) => void;
  onDragEnter: (evt: DragEvent<HTMLElement>, itemId: EntityId) => void;
  onDragLeave: (evt: DragEvent<HTMLElement>, itemId: EntityId) => void;
  onDragOver: (evt: DragEvent<HTMLElement>, itemId: EntityId) => void;
  onDrop: (evt: DragEvent<HTMLElement>, itemId: EntityId) => void;
  onEditName: (itemId: EntityId, newName: string) => void;
  onFinishEditName: (itemId: EntityId) => void;
}

export function useWorkflowSwitcherItemViewModel(props: WorkflowSwitcherItemProps) {
  const {
    id, name, unread, isEditMode, isCurrent, onClick, onContextMenu,
    isDropArea, onDragStart, onDragEnd, onDragEnter, onDragLeave,
    onDragOver, onDrop, actionBarItemsFactory, isEditNameMode, onEditName, onFinishEditName } = props;

  const onClickHandler = useCallback((evt: MouseEvent<HTMLElement>) => {
    onClick(evt, id);
  }, [id, onClick])

  const onContextMenuHandler = useCallback((evt: MouseEvent<HTMLElement>) => {
    evt.stopPropagation();
    onContextMenu(evt, id);
  }, [id, onContextMenu])

  const onDragStartHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    onDragStart(evt, id);
  }, [id, onDragStart])

  const onDragEndHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    onDragEnd(evt, id);
  }, [id, onDragEnd])

  const onDragEnterHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    evt.stopPropagation();
    onDragEnter(evt, id);
  }, [id, onDragEnter])

  const onDragLeaveHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    evt.stopPropagation();
    onDragLeave(evt, id);
  }, [id, onDragLeave])

  const onDragOverHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    evt.stopPropagation();
    onDragOver(evt, id);
  }, [id, onDragOver])

  const onDropHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    evt.stopPropagation();
    onDrop(evt, id);
  }, [id, onDrop])

  const refNameInput = useRef<HTMLInputElement>(null);

  const onNameBlurHandler = useCallback(() => {
    onFinishEditName(id);
  }, [id, onFinishEditName])

  const onNameKeyDownHandler = useCallback((evt: React.KeyboardEvent<HTMLInputElement>) => {
    if (evt.key === 'Enter' && !evt.nativeEvent.isComposing) {
      onFinishEditName(id);
    }
  }, [id, onFinishEditName])

  const onNameChangeHandler = useCallback((evt: React.ChangeEvent<HTMLInputElement>) => {
    onEditName(id, evt.target.value)
  }, [id, onEditName])

  useEffect(() => {
    if (isEditNameMode && refNameInput && refNameInput.current) {
      refNameInput.current.focus();
      refNameInput.current.select();
    }
  }, [isEditNameMode])


  const actionBarItems = useMemo(() => actionBarItemsFactory(id), [actionBarItemsFactory, id]);

  return {
    id,
    name,
    unread,
    isEditMode,
    isCurrent,
    isDropArea,
    onClickHandler,
    onContextMenuHandler,
    onDragStartHandler,
    onDragEndHandler,
    onDragEnterHandler,
    onDragLeaveHandler,
    onDragOverHandler,
    onDropHandler,
    onNameBlurHandler,
    onNameChangeHandler,
    onNameKeyDownHandler,
    refNameInput,
    isEditNameMode,
    actionBarItems,
  }
}
