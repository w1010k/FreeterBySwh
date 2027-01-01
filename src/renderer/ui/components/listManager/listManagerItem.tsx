/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ListItem } from '@/application/useCases/listDraft/createListDraftUseCases';
import { ActionBarItems } from '@/base/actionBar';
import { EntityId } from '@/base/entity';
import { arrDown14Svg, arrUp14Svg, delete14Svg, duplicate14Svg } from '@/ui/assets/images/appIcons';
import { ActionBar } from '@/ui/components/basic/actionBar';
import { ListManagerViewModel } from '@/ui/components/listManager/listManagerViewModel';
import clsx from 'clsx';
import { DragEvent } from 'react';
import styles from './listManagerItem.module.scss';

interface ListManagerItemProps {
  item: ListItem;
  /** What an item is called in the buttons, e.g. 'Project'. */
  itemLabel: string;
  list: ListManagerViewModel<ListItem>['list'];
  /** Off while searching: a move could step over a hidden item and change nothing that is seen. */
  canMoveUp: boolean;
  canMoveDown: boolean;
}

/** The tab holds the name only, with the buttons next to it: ARIA takes the content of a tab as presentational. */
export function ListManagerItem({ item: { id, settings: { name } }, itemLabel, list, canMoveUp, canMoveDown }: ListManagerItemProps) {
  const isCurrent = list.currentId === id;
  const hasDeletionMark = list.deleteIds[id];

  /**
   * The keyboard focus stays on the pressed button, the same DOM node after the move. Where the end of the list
   * disables it, the focus goes to the tab of the item.
   */
  const moveKeepingFocus = (offset: -1 | 1) => {
    const pressed = document.activeElement;
    list.onMove(id, offset);
    setTimeout(() => {
      if (pressed instanceof HTMLButtonElement && pressed.isConnected) {
        (pressed.disabled ? pressed.closest('[draggable]')?.querySelector<HTMLElement>('[role="tab"]') : pressed)?.focus();
      }
    });
  };

  const actionBarItems: ActionBarItems = [{
    enabled: canMoveUp,
    icon: arrUp14Svg,
    id: 'MOVE-UP',
    title: 'Move Up',
    doAction: async () => moveKeepingFocus(-1)
  }, {
    enabled: canMoveDown,
    icon: arrDown14Svg,
    id: 'MOVE-DOWN',
    title: 'Move Down',
    doAction: async () => moveKeepingFocus(1)
  }, {
    enabled: true,
    icon: duplicate14Svg,
    id: 'DUPLICATE',
    title: `Duplicate ${itemLabel}`,
    doAction: async () => list.onDuplicate(id)
  }, {
    enabled: true,
    pressed: hasDeletionMark,
    icon: delete14Svg,
    id: 'DELETE',
    title: `Delete ${itemLabel}`,
    doAction: async () => list.onToggleDeletion(id)
  }];

  const handleHere = (handle: (id: EntityId, evt: DragEvent<HTMLElement>) => void) => (evt: DragEvent<HTMLElement>) => {
    evt.stopPropagation();
    handle(id, evt);
  };

  return (
    <div
      className={clsx(styles['list-item'], isCurrent && styles['is-current'], list.dropAreaId === id && styles['is-drop-area'])}
      draggable={true}
      onClick={() => list.onSelect(id)}
      onDragStart={() => list.onDragStart(id)}
      onDragEnd={list.onDragEnd}
      onDragEnter={handleHere(list.onDragEnter)}
      onDragLeave={handleHere(list.onDragLeave)}
      onDragOver={handleHere(list.onDragOver)}
      onDrop={handleHere(list.onDrop)}
    >
      <a
        className={styles['list-item-name']}
        role="tab"
        href=""
        aria-selected={isCurrent}
        draggable={false}
      >{name}</a>
      <ActionBar
        actionBarItems={actionBarItems}
        ariaLabel={`${name} actions`}
        className={clsx(styles['list-item-action-bar'], hasDeletionMark && styles['always-visible'])}
      ></ActionBar>
    </div>
  )
}
