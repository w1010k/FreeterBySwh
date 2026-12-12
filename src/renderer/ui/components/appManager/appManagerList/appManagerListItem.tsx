/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionBar } from '@/ui/components/basic/actionBar';
import styles from './appManagerListItem.module.scss';
import { AppManagerListItemProps, useAppManagerListItemViewModel } from '@/ui/components/appManager/appManagerList/appManagerListItemViewModel';
import clsx from 'clsx';

export function AppManagerListItem(props: AppManagerListItemProps) {
  const {
    isCurrent,
    hasDeletionMark,
    onClickHandler,
    isDropArea,
    onDragEndHandler,
    onDragEnterHandler,
    onDragLeaveHandler,
    onDragOverHandler,
    onDragStartHandler,
    onDropHandler,
    name,
    actionBarItems,
  } = useAppManagerListItemViewModel(props);

  return (
    <div
      className={clsx(styles['app-list-item'], isCurrent && styles['is-current'], isDropArea && styles['is-drop-area'])}
      draggable={true}
      onClick={onClickHandler}
      onDragStart={onDragStartHandler}
      onDragEnd={onDragEndHandler}
      onDragEnter={onDragEnterHandler}
      onDragLeave={onDragLeaveHandler}
      onDragOver={onDragOverHandler}
      onDrop={onDropHandler}
    >
      <a
        className={styles['app-list-item-name']}
        role="tab"
        href=""
        aria-selected={isCurrent}
        draggable={false}
      >{name}</a>
      <ActionBar
        actionBarItems={actionBarItems}
        ariaLabel={`${name} actions`}
        className={clsx(styles['app-list-item-action-bar'], hasDeletionMark && styles['always-visible'])}
      ></ActionBar>
    </div>
  )
}
