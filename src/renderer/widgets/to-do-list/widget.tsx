/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionBar, ActionBarItems, ReactComponent, WidgetReactComponentProps, delete14Svg, moveItemInList, widgetDataScope } from '@/widgets/appModules';
import styles from './widget.module.scss';
import { Settings } from './settings';
import { DragEvent, memo, RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createContextMenuFactory } from '@/widgets/to-do-list/contextMenu';
import { createActionBarItems } from '@/widgets/to-do-list/actionBar';
import clsx from 'clsx';
import { addItem, deleteItem, editItem, markComplete, markIncomplete } from '@/widgets/to-do-list/actions';
import { ActiveItemEditorState, ToDoListItem, ToDoListState, maxTextLength, sanitizeLoadedToDoListState } from '@/widgets/to-do-list/state';
import { focusItemInput, scrollToItemInput, selectAllInItemInput } from '@/widgets/to-do-list/dom';
import { getOrCreateTodoListSaver, getTodoListState, setTodoListState, useTodoListState } from '@/widgets/to-do-list/todoStore';

const dataKey = 'todo';

type ItemDragHandler = (evt: DragEvent<HTMLElement>, itemId: number) => void;

interface ToDoItemProps {
  item: ToDoListItem;
  isEditor: boolean;
  isDropArea: boolean;
  editItemInputRef: RefObject<HTMLInputElement | null>;
  setItemDone: (itemId: number, done: boolean) => void;
  createDoneActionBarItems: (itemId: number) => ActionBarItems;
  onEditBlur: (e: React.FocusEvent<HTMLInputElement, Element>, itemId: number) => void;
  onEditKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, itemId: number) => void;
  onDragStart: ItemDragHandler;
  onDragEnd: ItemDragHandler;
  onDragEnter: ItemDragHandler;
  onDragLeave: ItemDragHandler;
  onDragOver: ItemDragHandler;
  onDrop: ItemDragHandler;
}

/** One row. Memoized so a check, an edit or a drag over one row does not re-render the whole list. */
const ToDoItem = memo(function ToDoItem({
  item, isEditor, isDropArea, editItemInputRef, setItemDone, createDoneActionBarItems, onEditBlur, onEditKeyDown,
  onDragStart, onDragEnd, onDragEnter, onDragLeave, onDragOver, onDrop,
}: ToDoItemProps) {
  const doneActionBarItems = useMemo(
    () => (item.isDone ? createDoneActionBarItems(item.id) : null),
    [item.isDone, item.id, createDoneActionBarItems]
  );
  return (
    <li
      className={clsx(styles['todo-list-item'], item.isDone && styles['is-done'], isEditor && styles['is-editor'], isDropArea && styles['is-drop-area'])}
      data-widget-context={item.id}
      draggable={true}
      onDragStart={e=>onDragStart(e, item.id)}
      onDragEnd={e=>onDragEnd(e, item.id)}
      onDragEnter={e=>onDragEnter(e, item.id)}
      onDragLeave={e=>onDragLeave(e, item.id)}
      onDragOver={e=>onDragOver(e, item.id)}
      onDrop={e=>onDrop(e, item.id)}
    >
      <label title={item.text}>
        <span>
          <input
            type='checkbox'
            checked={item.isDone}
            onChange={_ => setItemDone(item.id, !item.isDone)}/>
        </span>
        {isEditor
          ? <input
              type="text"
              ref={editItemInputRef}
              className={clsx(styles['todo-list-item-editor'], styles['todo-list-edit-item-editor'])}
              aria-label="Edit item"
              onBlur={e => onEditBlur(e, item.id)}
              onKeyDown={e => onEditKeyDown(e, item.id)}
              defaultValue={item.text}
              maxLength={maxTextLength}
            />
          : <span>{item.text}</span>
        }
      </label>
      {doneActionBarItems &&
        <ActionBar
          actionBarItems={doneActionBarItems}
          className={styles['done-item-actionbar']}
          ariaLabel={`${item.text.trim().slice(0, 40) || 'Item'} actions`}
        ></ActionBar>
      }
    </li>
  );
});

function ToDoInner({widgetApi, settings, env}: WidgetReactComponentProps<Settings>) {
  const scope = widgetDataScope(env);
  const addItemTopInputRef = useRef<HTMLInputElement>(null);
  const addItemBottomInputRef = useRef<HTMLInputElement>(null);
  const editItemInputRef = useRef<HTMLInputElement>(null);
  const {updateActionBar, setContextMenuFactory, dataStorage, confirm} = widgetApi;
  const { state: toDoList, setState: setStoreToDoList } = useTodoListState(scope);
  const [activeItemEditorState, setActiveItemEditorState] = useState<ActiveItemEditorState>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dragState, setDragState] = useState<{
    draggingItemId: number | null;
    draggingOverItemId: number | null;
  } | null>(null);


  /**
   * The store's list, not this render's: a sibling may change it before this widget renders again, and an edit made
   * from an old list would undo that. Call it only from handlers mounted while `toDoList` exists, or from effects that
   * stop when it is undefined.
   */
  const getToDoList = useCallback(() => getTodoListState(scope) as ToDoListState, [scope]);

  /** A shorter debounce than for text: a check or a move is done at once, so spreading it matters more than joining keys. */
  const saveData = getOrCreateTodoListSaver(scope);

  useEffect(() => {
    if (toDoList !== undefined) {
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const loaded = await dataStorage.getJson(dataKey);
      if (cancelled || getTodoListState(scope) !== undefined) {
        return;
      }
      setTodoListState(scope, sanitizeLoadedToDoListState(loaded));
    })().catch(() => {
      if (!cancelled) {
        setLoadFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [scope, dataStorage, toDoList]);

  const setToDoListAndSave = useCallback((next: ToDoListState) => {
    setStoreToDoList(next);
    saveData(next, (data) => dataStorage.setJson(dataKey, data));
  }, [dataStorage, saveData, setStoreToDoList])

  const setItemDone = useCallback((itemId: number, done: boolean) => {
    const item = getTodoListState(scope)?.items.find(i => i.id === itemId);
    if (!item || item.isDone === done) {
      return;
    }
    if (done) {
      markComplete(itemId, settings.doneToBottom, getToDoList, setToDoListAndSave);
      if (item.text.trim() !== '') {
        widgetApi.logActivity('todo_done', { text: item.text.trim() });
      }
    } else {
      markIncomplete(itemId, getToDoList, setToDoListAndSave);
    }
  }, [scope, settings.doneToBottom, getToDoList, setToDoListAndSave, widgetApi]);

  useEffect(() => {
    const flush = () => saveData.flush();
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [saveData])

  /** The menus read the list when they are used, so they are registered once, not at each change of the list. */
  const hasToDoList = toDoList !== undefined;
  useEffect(() => {
    if (hasToDoList) {
      updateActionBar(createActionBarItems(getToDoList, setToDoListAndSave, setActiveItemEditorState));
    }
  }, [getToDoList, hasToDoList, setToDoListAndSave, updateActionBar]);

  /**
   * Delete Completed Items saves after a dialog: if the widget went away meanwhile, it would write to a stale storage.
   * Only a real unmount counts, not an effect that runs again for a setting.
   */
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (hasToDoList) {
      const saveWhileMounted = (next: ToDoListState) => {
        if (mountedRef.current) {
          setToDoListAndSave(next);
        }
      };
      setContextMenuFactory(
        createContextMenuFactory(settings, getToDoList, saveWhileMounted, setActiveItemEditorState, confirm)
        );
    }
  }, [getToDoList, hasToDoList, setContextMenuFactory, setToDoListAndSave, settings, confirm]);

  useEffect(() => {
    if (activeItemEditorState!==null) {
      if (activeItemEditorState.id==='add-top' && addItemTopInputRef.current) {
        focusItemInput(addItemTopInputRef.current);
        scrollToItemInput(addItemTopInputRef.current);
      } else if (activeItemEditorState.id==='add-bottom' && addItemBottomInputRef.current) {
        focusItemInput(addItemBottomInputRef.current);
        scrollToItemInput(addItemBottomInputRef.current);
      } else if (editItemInputRef.current) {
        focusItemInput(editItemInputRef.current);
        selectAllInItemInput(editItemInputRef.current);
      }
    }
  }, [activeItemEditorState])

  const addItemInputBlurHandler = useCallback((e: React.FocusEvent<HTMLInputElement, Element>, isTop: boolean) => {
    addItem(e.target.value, isTop, getToDoList, setToDoListAndSave);
    e.target.value='';
    if(isTop) {
      setActiveItemEditorState(null);
    }
  }, [getToDoList, setToDoListAndSave])

  /**
   * The Enter that ends a Korean composition is ignored: after it, the last syllable would land in the emptied input
   * and become an item of its own.
   */
  const addItemInputKeyDownHandler = useCallback((e: React.KeyboardEvent<HTMLInputElement>, isTop: boolean) => {
    if (e.nativeEvent.isComposing) {
      return;
    }
    if (e.key === 'Enter') {
      addItem((e.target as HTMLInputElement).value, isTop, getToDoList, setToDoListAndSave);
      (e.target as HTMLInputElement).value='';
      setActiveItemEditorState(isTop ? {id: 'add-top'} : {id: 'add-bottom'});
    } else if (e.key === 'Escape') {
      (e.target as HTMLInputElement).value='';
      setActiveItemEditorState(null);
    }
  }, [getToDoList, setToDoListAndSave])

  const editItemInputBlurHandler = useCallback((e: React.FocusEvent<HTMLInputElement, Element>, itemId: number) => {
    editItem(itemId, e.target.value, getToDoList, setToDoListAndSave);
    setActiveItemEditorState(null);
  }, [getToDoList, setToDoListAndSave])

  const editItemInputKeyDownHandler = useCallback((e: React.KeyboardEvent<HTMLInputElement>, itemId: number) => {
    if (e.nativeEvent.isComposing) {
      return;
    }
    if (e.key === 'Enter') {
      editItem(itemId, (e.target as HTMLInputElement).value, getToDoList, setToDoListAndSave);
      setActiveItemEditorState(null);
    } else if (e.key === 'Escape') {
      (e.target as HTMLInputElement).value='';
      setActiveItemEditorState(null);
    }
  }, [getToDoList, setToDoListAndSave])

  const createDoneActionBarItems: (itemId: number) => ActionBarItems = useCallback((itemId) => [{
    enabled: true,
    icon: delete14Svg,
    id: 'DELETE-ITEM',
    title: 'Delete Item',
    doAction: async () => {
      deleteItem(itemId, getToDoList, setToDoListAndSave);
    }
  }], [getToDoList, setToDoListAndSave])

  const itemDragStartHandler = useCallback((_evt: DragEvent<HTMLElement>, itemId: number) => {
    setDragState({
      draggingItemId: itemId,
      draggingOverItemId: null
    })
  }, [])

  const itemDragEndHandler = useCallback((_evt: DragEvent<HTMLElement>, _itemId: number) => {
    setDragState(null);
  }, [])

  const dragStateRef = useRef(dragState);
  useEffect(() => {
    dragStateRef.current = dragState;
  }, [dragState]);
  const setDraggingOver = useCallback((itemId: number | null) => {
    setDragState(prev => (prev && prev.draggingOverItemId !== itemId ? { ...prev, draggingOverItemId: itemId } : prev));
  }, [])

  const itemDragEnterHandler = useCallback((_evt: DragEvent<HTMLElement>, itemId: number) => {
    setDraggingOver(itemId);
  }, [setDraggingOver])

  const itemDragLeaveHandler = useCallback((_evt: DragEvent<HTMLElement>, _itemId: number) => {
    setDraggingOver(null);
  }, [setDraggingOver])

  const itemDragOverHandler = useCallback((evt: DragEvent<HTMLElement>, itemId: number) => {
    if (dragStateRef.current !== null) {
      setDraggingOver(itemId);
      evt.preventDefault();
      evt.dataTransfer.dropEffect = 'move';
    }
  }, [setDraggingOver])

  const itemDropHandler = useCallback((_evt: DragEvent<HTMLElement>, itemId: number) => {
    const list = getToDoList();
    const draggingItemId = dragStateRef.current?.draggingItemId;
    if (!list || !draggingItemId) {
      return;
    }
    const sourceIdx = list.items.findIndex(item => item.id === draggingItemId);
    const targetIdx = list.items.findIndex(item => item.id === itemId);
    if (sourceIdx !== -1 && targetIdx !== -1) {
      setToDoListAndSave({
        ...list,
        items: moveItemInList(list.items, sourceIdx, targetIdx)
      })
    }
  }, [getToDoList, setToDoListAndSave])

  const doneCount = useMemo(() => (toDoList ? toDoList.items.filter(item => item.isDone).length : 0), [toDoList]);
  const totalCount = toDoList ? toDoList.items.length : 0;

  return (
    toDoList
    ? <div className={styles['todo-list-widget']}>
      <div className={styles['todo-list-viewport']} data-widget-context="">
        {activeItemEditorState?.id==='add-top' && <input
          type="text"
          placeholder="Add an item"
          aria-label="Add an item"
          ref={addItemTopInputRef}
          className={clsx(styles['todo-list-item-editor'], styles['todo-list-add-item-editor'])}
          onBlur={e=>addItemInputBlurHandler(e, true)}
          onKeyDown={e=>addItemInputKeyDownHandler(e, true)}
          maxLength={maxTextLength}
        />}
        <ul
          className={clsx(styles['todo-list'], dragState && styles['is-drag-state'])}
        >
          {toDoList.items.map(item=>(
            <ToDoItem
              key={item.id}
              item={item}
              isEditor={activeItemEditorState?.id === item.id}
              isDropArea={dragState?.draggingOverItemId === item.id}
              editItemInputRef={editItemInputRef}
              setItemDone={setItemDone}
              createDoneActionBarItems={createDoneActionBarItems}
              onEditBlur={editItemInputBlurHandler}
              onEditKeyDown={editItemInputKeyDownHandler}
              onDragStart={itemDragStartHandler}
              onDragEnd={itemDragEndHandler}
              onDragEnter={itemDragEnterHandler}
              onDragLeave={itemDragLeaveHandler}
              onDragOver={itemDragOverHandler}
              onDrop={itemDropHandler}
            />
          ))}
        </ul>
        <input
          type="text"
          placeholder="Add an item"
          aria-label="Add an item"
          ref={addItemBottomInputRef}
          className={clsx(styles['todo-list-item-editor'], styles['todo-list-add-item-editor'])}
          onBlur={e=>addItemInputBlurHandler(e, false)}
          onKeyDown={e=>addItemInputKeyDownHandler(e, false)}
          maxLength={maxTextLength}
        />
      </div>
      <div className={styles['todo-list-count']}>
        {totalCount === 0 ? 'No items' : `${doneCount} / ${totalCount} done`}
      </div>
    </div>
    : <>{loadFailed ? 'Unable to load to-do list. Restart the app to retry.' : 'Loading To-Do List...'}</>
  )
}

function WidgetComp(props: WidgetReactComponentProps<Settings>) {
  return <ToDoInner key={widgetDataScope(props.env)} {...props} />;
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
