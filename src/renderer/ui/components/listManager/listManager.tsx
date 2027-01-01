/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ListItem } from '@/application/useCases/listDraft/createListDraftUseCases';
import { Button } from '@/ui/components/basic/button';
import settingsScreenStyles from '@/ui/components/basic/settingsScreen/settingsScreen.module.scss'
import { SettingsScreen } from '@/ui/components/basic/settingsScreen/settingsScreen';
import { ListManagerItem } from '@/ui/components/listManager/listManagerItem';
import { ListManagerViewModel } from '@/ui/components/listManager/listManagerViewModel';
import clsx from 'clsx';
import { ReactNode, useEffect, useRef, useState } from 'react';
import styles from './listManager.module.scss';

/** What the settings editor of a manager screen gets. */
export interface ItemSettingsProps<TSettings> {
  /** Null when no item is selected. */
  settings: TSettings | null;
  updateSettings: (settings: TSettings) => void;
  addedTrigger: boolean;
}

interface ListManagerProps<T extends ListItem> {
  viewModel: ListManagerViewModel<T>;
  /** One item and all of them, e.g. 'Project' and 'Projects'. */
  itemLabel: string;
  title: string;
  renderSettings: (props: ItemSettingsProps<T['settings']>) => ReactNode;
}

/**
 * The search input stays while it holds a query, also over an empty list, so that the filter can be cleared. Only tabs
 * go in the tablist. A drag with a filter on orders by the items that are shown.
 */
function ItemList({ list, itemLabel, title }: { list: ListManagerViewModel<ListItem>['list']; itemLabel: string; title: string }) {
  const { itemList, currentId } = list;
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  /** The item being edited stays when it does not match: a just added or copied one would be edited unseen. */
  const visibleList = query === ''
    ? itemList
    : itemList.filter(item => item.id === currentId || item.settings.name.toLowerCase().includes(query));
  const items = title.toLowerCase();

  return (<div>
    {(itemList.length > 1 || query !== '') && <input
      type="text"
      className={styles['list-search']}
      placeholder={`Search ${items}`}
      aria-label={`Search ${items}`}
      value={search}
      onChange={e => setSearch(e.target.value)}
    />}
    {itemList.length === 0 && <div className={styles['list-note']}>No {items} yet — use “Add {itemLabel}” below to create one.</div>}
    {itemList.length > 0 && visibleList.length === 0 && <div className={styles['list-note']}>No {items} found</div>}
    <div role="tablist" aria-label={title}>
    {visibleList.map((item, i) => (
      <ListManagerItem
        key={item.id}
        item={item}
        itemLabel={itemLabel}
        list={list}
        canMoveUp={query === '' && i > 0}
        canMoveDown={query === '' && i < itemList.length - 1}
      ></ListManagerItem>
    ))}
    </div>
    <div className={styles['list-actions']}>
      <Button
        caption={`Add ${itemLabel}`}
        onClick={list.onAdd}
        size='L'
        primary={true}
      ></Button>
    </div>
  </div>)
}

/** A manager screen: the list on the left, the settings of the selected item on the right. */
export function ListManager<T extends ListItem>({ viewModel, itemLabel, title, renderSettings }: ListManagerProps<T>) {
  const { isOpen, list, currentSettings, updateSettings, addedTrigger, isSaving, onOkClick, onCancelClick } = viewModel;
  if (!isOpen) {
    return null;
  }
  return (<SettingsScreen title={title} onOkClick={onOkClick} onCancelClick={onCancelClick}>
    <div className={styles['list']} inert={isSaving}>
      <ItemList list={list} itemLabel={itemLabel} title={title} />
    </div>
    <div className={clsx(settingsScreenStyles['settings-screen-panel'], styles['settings-editor'])} inert={isSaving}>
      {renderSettings({ settings: currentSettings, updateSettings, addedTrigger })}
    </div>
  </SettingsScreen>)
}

/** The ref for the Name input of a settings editor: a just added item gets its name selected, ready to type over. */
export function useAddedItemNameInput(addedTrigger: boolean) {
  const isFirstRun = useRef(true);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }
    nameInputRef.current?.focus();
    nameInputRef.current?.select();
  }, [addedTrigger])

  return nameInputRef;
}
