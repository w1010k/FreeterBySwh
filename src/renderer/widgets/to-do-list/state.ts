import { List } from '@/base/list';

export const maxTextLength = 1000;

export interface ToDoListItem {
  id: number;
  text: string;
  isDone: boolean;
}

export interface ToDoListState {
  items: List<ToDoListItem>;
  nextItemId: number;
}

export type ItemEditorId = 'add-top' | number | 'add-bottom';
export type ActiveItemEditorState = { id: ItemEditorId } | null;

export type GetToDoListState = () => ToDoListState;
export type SetToDoListState = (newState: ToDoListState) => void;

export type SetActiveItemEditorState = (newState: ActiveItemEditorState) => void;

/**
 * Repeated ids get a new one and no item is dropped: with one id, the React keys clash and an edit or a delete changes
 * both items.
 */
export function sanitizeLoadedToDoListState(raw: unknown): ToDoListState {
  if (typeof raw !== 'object' || raw === null) {
    return { items: [], nextItemId: 1 };
  }
  const r = raw as { items?: unknown; nextItemId?: unknown };
  if (!Array.isArray(r.items) || typeof r.nextItemId !== 'number') {
    return { items: [], nextItemId: 1 };
  }
  const valid = r.items.flatMap((item: unknown): ToDoListItem[] => {
    if (typeof item !== 'object' || item === null) {
      return [];
    }
    const i = item as Partial<ToDoListItem>;
    if (typeof i.id === 'number' && Number.isFinite(i.id) && typeof i.text === 'string' && typeof i.isDone === 'boolean') {
      return [{ id: i.id, text: i.text, isDone: i.isDone }];
    }
    return [];
  });
  let nextItemId = valid.reduce(
    (next, item) => Math.max(next, Math.floor(item.id) + 1),
    Number.isFinite(r.nextItemId) ? Math.max(1, Math.floor(r.nextItemId)) : 1
  );
  const seen = new Set<number>();
  const items = valid.map(item => {
    if (seen.has(item.id)) {
      const renumbered = { ...item, id: nextItemId };
      nextItemId += 1;
      seen.add(renumbered.id);
      return renumbered;
    }
    seen.add(item.id);
    return item;
  });
  return { items, nextItemId };
}
