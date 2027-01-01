/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {Entity, EntityId} from '@/base/entity';
import {
  EntityList,
  findEntityIndexOnList,
  findEntityOnList,
  removeEntityFromListAtIndex,
  updateEntityOnList
} from '@/base/entityList';

export const widgetLayoutVisibleCols = 16;
export const widgetLayoutVisibleRows = 8;

export interface WidgetLayoutItemXY {
  readonly x: number;
  readonly y: number;
}

export interface WidgetLayoutItemWH {
  readonly w: number;
  readonly h: number;
}

export interface WidgetLayoutItemRect extends WidgetLayoutItemXY, WidgetLayoutItemWH {
}

export interface WidgetLayoutItem extends Entity {
  readonly widgetId: string;
  readonly rect: WidgetLayoutItemRect;
}

export type WidgetLayout = EntityList<WidgetLayoutItem>;

interface WidgetLayoutItemMutableRect extends WidgetLayoutItem {
  rect: WidgetLayoutItemRect;
  initiator: boolean;
}

type WidgetLayoutItemsMutableRect = Array<WidgetLayoutItemMutableRect>;

function _itemsCollide(item1: WidgetLayoutItem, item2: WidgetLayoutItem): boolean {
  return (
    (item1.id !== item2.id)
    && (item1.rect.x + item1.rect.w > item2.rect.x) && (item2.rect.x + item2.rect.w > item1.rect.x)
    && (item1.rect.y + item1.rect.h > item2.rect.y) && (item2.rect.y + item2.rect.h > item1.rect.y)
  )
}

function _getCollisions<T extends WidgetLayoutItem[]>(items: T, item: WidgetLayoutItem): T {
  return items.filter(itemI => _itemsCollide(itemI, item)) as T;
}

/**
 * By y, then x, descending. `sort` changes the array, so it sorts a copy (`slice` measured as the fastest copy:
 * https://jsben.ch/lO6C5).
 */
function _sortItems<T extends WidgetLayoutItem[]>(items: T): T {
  return items.slice().sort((a, b) => {
    if (a.rect.y > b.rect.y || (a.rect.y === b.rect.y && a.rect.x > b.rect.x)) {
      return -1;
    } else if (a.rect.y === b.rect.y && a.rect.x === b.rect.x) {
      return 0;
    } else {
      return 1;
    }
  }) as T;
}

function _fixCollisionsIter(
  layout: WidgetLayoutItemsMutableRect,
  item: WidgetLayoutItemMutableRect
): WidgetLayoutItemsMutableRect {
  const sorted = _sortItems(layout);
  const collisions = _getCollisions(sorted, item);

  for (let i = 0, len = collisions.length; i < len; i++) {
    const collision = collisions[i];

    if (collision.initiator) {
      continue;
    }

    Object.assign(collision.rect, {y: item.rect.y + item.rect.h});
    layout = _fixCollisionsIter(layout, collision);
  }

  return layout;
}

function _fixCollisions(
  layout: WidgetLayout,
  itemId: string
): WidgetLayout {
  const layoutMutableRect = layout.map((item): WidgetLayoutItemMutableRect => ({
    ...item,
    rect: {...item.rect},
    initiator: (item.id === itemId)
  }));

  const item = findEntityOnList(layoutMutableRect, itemId);
  if (!item) {
    return layout;
  }

  const newLayout = _fixCollisionsIter(layoutMutableRect, item)
    .map((item): WidgetLayoutItem => {
      const {initiator, ...rest} = item;
      return rest;
    })

  return newLayout;
}

function _fixRect(rect: WidgetLayoutItemRect): WidgetLayoutItemRect {
  const w = Math.min(Math.max(0, rect.w), widgetLayoutVisibleCols);
  const h = Math.max(0, rect.h);
  const x = Math.min(Math.max(0, rect.x), widgetLayoutVisibleCols - w);
  const y = Math.max(0, rect.y);
  return {
    x,
    y,
    w,
    h
  }
}

function _updateLayoutItemRect(
  layout: WidgetLayout,
  itemId: string,
  newRect: WidgetLayoutItemRect
): WidgetLayout {
  let newLayout = updateEntityOnList(layout, {id: itemId, rect: newRect});
  newLayout = _fixCollisions(newLayout, itemId);
  return newLayout;
}

export function createLayout(): WidgetLayout {
  return [];
}

interface LayoutItemProps {
  readonly id: string;
  readonly rect: WidgetLayoutItemRect;
  readonly widgetId: EntityId;
}

export function createLayoutItem(
  layout: WidgetLayout,
  props: LayoutItemProps
): [layout: WidgetLayout, layoutItem: WidgetLayoutItem | null] {
  const {id, rect, widgetId} = props;

  const sameIdItem = findEntityOnList(layout, id);
  if (sameIdItem) {
    return [layout, null];
  }

  const newItem: WidgetLayoutItem = {
    id,
    rect: _fixRect(rect),
    widgetId
  }

  let newLayout: WidgetLayout = [...layout, newItem];
  newLayout = _fixCollisions(newLayout, id);
  return [newLayout, newItem];
}

export function createLayoutItemAtFreeArea(
  layout: WidgetLayout,
  itemProps: {
    readonly id: string;
    readonly size: WidgetLayoutItemWH;
    readonly widgetId: EntityId;
  }
): [layout: WidgetLayout, layoutItem: WidgetLayoutItem | null] {
  const {size, id, widgetId} = itemProps;

  const sameIdItem = findEntityOnList(layout, id);
  if (sameIdItem) {
    return [layout, null];
  }
  if (size.w > widgetLayoutVisibleCols) {
    return [layout, null];
  }
  const sorted = _sortItems([...layout]);
  for (let y = 0; ; y++) {
    for (let x = 0; x <= widgetLayoutVisibleCols - size.w;) {
      const item: WidgetLayoutItem = {id, widgetId, rect: {x, y, ...size}};
      const collisions = _getCollisions(sorted, item);
      if (collisions.length < 1) {
        return [[...layout, item], item];
      } else {
        x = collisions[0].rect.x + collisions[0].rect.w;
      }
    }
  }
}

/**
 * Converts a layout saved on the 32x16 grid to the 16x8 grid. It rounds the edges, not the sizes, so widgets that touched
 * still touch and none overlap. Only a one-unit side can round to nothing; it becomes one unit, and a widget that then
 * collides moves down. The numbers are fixed: they describe stored data, not the current grid.
 */
export function halveLayoutUnits(layout: WidgetLayout): WidgetLayout {
  const cols = 16;
  const halveSide = (start: number, size: number): [start: number, size: number] => {
    const from = Math.round(start / 2);
    return [from, Math.max(1, Math.round((start + size) / 2) - from)];
  };
  const halved = layout.map(item => {
    const [left, width] = halveSide(item.rect.x, item.rect.w);
    const [y, h] = halveSide(item.rect.y, item.rect.h);
    const w = Math.min(width, cols);
    return { ...item, rect: { x: Math.min(left, cols - w), y, w, h } };
  });
  const placed: WidgetLayoutItem[] = [];
  for (let item of [...halved].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)) {
    for (let hits = _getCollisions(placed, item); hits.length > 0; hits = _getCollisions(placed, item)) {
      item = { ...item, rect: { ...item.rect, y: Math.max(...hits.map(({ rect }) => rect.y + rect.h)) } };
    }
    placed.push(item);
  }
  return layout.map(({ id }) => findEntityOnList(placed, id)!);
}

export function moveLayoutItem(
  layout: WidgetLayout,
  itemId: string,
  toXY: WidgetLayoutItemXY
): WidgetLayout {
  const item = findEntityOnList(layout, itemId);
  if (!item) {
    return layout;
  }

  const {rect} = item;
  const newRect = _fixRect({
    ...rect,
    ...toXY
  })

  if (rect.y === newRect.y
    && rect.x === newRect.x
    && rect.w === newRect.w) {
    return layout;
  }

  return _updateLayoutItemRect(layout, itemId, newRect);
}

export function removeLayoutItem(
  layout: WidgetLayout,
  itemId: string
): WidgetLayout {
  const removeIdx = findEntityIndexOnList(layout, itemId);
  if (removeIdx < 0) {
    return layout;
  }
  return removeEntityFromListAtIndex(layout, removeIdx);
}

export function resizeLayoutItemByEdges(
  layout: WidgetLayout,
  itemId: string,
  delta: { left?: number; top?: number; right?: number; bottom?: number },
  minSize: { w: number, h: number }
): WidgetLayout {
  const item = findEntityOnList(layout, itemId);
  if (!item) {
    return layout;
  }

  const {rect} = item;
  let {x, y, w, h} = rect;

  if (delta.left) {
    const deltaLeft = Math.min(x, Math.max(minSize.w - w, delta.left));
    x -= deltaLeft;
    w += deltaLeft;
  }
  if (delta.top) {
    const deltaTop = Math.min(y, Math.max(minSize.h - h, delta.top));
    y -= deltaTop;
    h += deltaTop;
  }
  if (delta.right) {
    const maxRight = Math.max(0, widgetLayoutVisibleCols - x - w);
    const deltaRight = Math.max(minSize.w - w, Math.min(delta.right, maxRight));
    w += deltaRight;
    if (rect.x + rect.w <= widgetLayoutVisibleCols && x + w > widgetLayoutVisibleCols) {
      x = Math.max(0, widgetLayoutVisibleCols - w);
    }
  }
  if (delta.bottom) {
    const deltaBottom = Math.max(minSize.h - h, delta.bottom);
    h += deltaBottom;
  }

  if (item.rect.y === y
    && item.rect.x === x
    && item.rect.w === w
    && item.rect.h === h) {
    return layout;
  }

  return _updateLayoutItemRect(layout, itemId, {x, y, w, h});
}
