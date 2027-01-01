/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface ActionBarLayout {
  hidden: string[];
  order: string[];
}

function sanitizeIdList(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((id): id is string => typeof id === 'string') : [];
}

export function sanitizeActionBarLayout(val: unknown): ActionBarLayout {
  const { hidden, order } = (typeof val === 'object' && val !== null ? val : {}) as { hidden?: unknown; order?: unknown };
  return { hidden: sanitizeIdList(hidden), order: sanitizeIdList(order) };
}

/**
 * Items the saved order does not name (a button from an update, a new custom action) keep their default places among
 * themselves, after the named ones.
 */
export function arrangeActions<T extends { id: string }>(items: readonly T[], layout: ActionBarLayout): T[] {
  const rank = new Map(layout.order.map((id, i) => [id, i]));
  const rankOf = (id: string) => rank.get(id) ?? Number.MAX_SAFE_INTEGER;
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rankOf(a.item.id) - rankOf(b.item.id) || a.i - b.i)
    .map(({ item }) => item);
}

export function applyActionBarLayout<T extends { id: string }>(items: readonly T[], layout: ActionBarLayout): T[] {
  return arrangeActions(items, layout).filter(item => !layout.hidden.includes(item.id));
}
