/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {ActionBarItem} from '@/base/actionBar';
import {
  WorktableStateResizingItemEdges,
  WorktableStateResizingItemEdgeX,
  WorktableStateResizingItemEdgeY
} from '@/base/state/ui';
import {WidgetEnvAreaWorkflow} from '@/base/widget';
import {WidgetLayoutItemRect, widgetLayoutVisibleCols, widgetLayoutVisibleRows} from '@/base/widgetLayout';
import {maximize14Svg, unmaximize14Svg} from '@/ui/assets/images/appIcons';
import {
  calcGridColWidth,
  calcGridRowHeight,
  clamp,
  itemHUnitsToPx,
  itemRectUnitsToPx,
  itemWUnitsToPx,
  itemXDeltaPxToUnits,
  itemYDeltaPxToUnits
} from '@/ui/components/worktable/widgetLayout/calcs';
import {resizeEdgesByHandleId, ResizeHandleId} from '@/ui/components/worktable/widgetLayout/resizeHandles';
import {RectPx, WHPx, XYPx} from '@/ui/types/dimensions';
import {DragEvent, MouseEvent as ReactMouseEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';

export interface WidgetLayoutItemProps {
  id: string;
  w: number;
  h: number;
  x: number;
  y: number;
  resizingMinSize?: {
    w: number;
    h: number;
  }
  env: WidgetEnvAreaWorkflow;
  widgetId: string;
  isEditable: boolean;
  isDragging: boolean;
  viewportSize: WHPx;
  viewportElRef: React.RefObject<HTMLElement | null>;
  onDragStart: (evt: DragEvent<HTMLElement>, itemId: string) => void;
  onDragEnd: (evt: DragEvent<HTMLElement>) => void;
  onResizeStart: (itemId: string, edges: WorktableStateResizingItemEdges) => void;
  onResize: (delta: {
    x?: number | undefined;
    y?: number | undefined;
  }) => void;
  onResizeEnd: (delta: {
    x?: number | undefined;
    y?: number | undefined;
  }) => void;
}

export interface ResizingState {
  draggingEdges: WorktableStateResizingItemEdges;
  initialItemRectUnits: WidgetLayoutItemRect;
  rectPx: RectPx;
  fromPointPx: XYPx
}

function calcDeltasForMouseEvent(evt: MouseEvent, fromPointPx: XYPx, colWidth: number, rowHeight: number, xMulti: number, yMulti: number) {
  const deltaPx = {
    x: evt.pageX - fromPointPx.xPx,
    y: evt.pageY - fromPointPx.yPx
  }
  const deltaUnits = {
    x: itemXDeltaPxToUnits(deltaPx.x, colWidth) * xMulti,
    y: itemYDeltaPxToUnits(deltaPx.y, rowHeight) * yMulti
  }
  return {
    deltaPx,
    deltaUnits
  }
}

export function useWidgetLayoutItemViewModel(props: WidgetLayoutItemProps) {
  const {
    id, x, y, w, h, viewportSize, env, widgetId, resizingMinSize, isEditable, isDragging, viewportElRef,
    onDragStart, onDragEnd, onResize, onResizeEnd, onResizeStart
  } = props;

  const [maximized, setMaximized] = useState(false);
  const [resizing, setResizing] = useState<ResizingState | null>(null);
  /**
   * Where a maximized tile sits, so that it covers the visible area. Read once at each change: the Worktable does not
   * scroll while a tile is maximized (`overflow: hidden`). Read in a layout effect, before the paint, so that the tile
   * does not flash at its old place.
   */
  const [scrollTop, setScrollTop] = useState(0);
  const isResizing = !!resizing;

  const colWidth = calcGridColWidth(viewportSize);
  const rowHeight = calcGridRowHeight(viewportSize);

  const isMaximized = maximized && !isEditable;

  useLayoutEffect(() => {
    if (isMaximized && viewportElRef.current) {
      setScrollTop(viewportElRef.current.scrollTop);
    }
  }, [isMaximized, viewportElRef]);

  let rectPx: RectPx;
  if (resizing) {
    rectPx = resizing.rectPx;
  } else if (isMaximized) {
    rectPx = itemRectUnitsToPx({
      x: 0,
      y: 0,
      w: widgetLayoutVisibleCols,
      h: widgetLayoutVisibleRows
    }, colWidth, rowHeight);
    rectPx.yPx = rectPx.yPx + scrollTop;
  } else {
    rectPx = itemRectUnitsToPx({x, y, w, h}, colWidth, rowHeight);
  }

  const onDragStartHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    onDragStart(evt, id);
  }, [id, onDragStart]);

  const onDragEndHandler = useCallback((evt: DragEvent<HTMLElement>) => {
    onDragEnd(evt);
  }, [onDragEnd]);

  const resizingRef = useRef<ResizingState | null>(null);
  const lastDeltaUnitsRef = useRef<{ x: number, y: number }>({x: 0, y: 0});
  /**
   * The drag's window listeners are attached once, on mousedown, and read the latest values from refs: values from a
   * closure would mean attaching them again on each mousemove.
   */
  const latestRef = useRef({colWidth, rowHeight, resizingMinSize, onResize, onResizeEnd});
  useEffect(() => {
    latestRef.current = {colWidth, rowHeight, resizingMinSize, onResize, onResizeEnd};
  });
  /**
   * Ends the drag when the component goes away during it: removes the listeners and commits the last preview. With the
   * listeners gone but `resizingItem` left in the state, every action bar and the shelf widgets in Edit Mode would stay
   * hidden until the next resize.
   */
  const detachResizeRef = useRef<(() => void) | null>(null);
  useEffect(() => () => detachResizeRef.current?.(), []);

  const onResizeMouseMove = useCallback((evt: MouseEvent) => {
    const resizing = resizingRef.current;
    if (!resizing) {
      return;
    }
    const {colWidth, rowHeight, resizingMinSize, onResize} = latestRef.current;

    const minWPx = itemWUnitsToPx(resizingMinSize?.w || 1, colWidth);
    const minHPx = itemHUnitsToPx(resizingMinSize?.h || 1, rowHeight);
    const initialItemRectPx = itemRectUnitsToPx(resizing.initialItemRectUnits, colWidth, rowHeight);

    const {deltaPx, deltaUnits} = calcDeltasForMouseEvent(
      evt,
      resizing.fromPointPx,
      colWidth,
      rowHeight,
      resizing.draggingEdges.x === WorktableStateResizingItemEdgeX.Left ? -1 : 1,
      resizing.draggingEdges.y === WorktableStateResizingItemEdgeY.Top ? -1 : 1
    );

    const newRectPx = {
      ...resizing.rectPx
    }

    if (resizing.draggingEdges.x) {
      if (resizing.draggingEdges.x === WorktableStateResizingItemEdgeX.Left) {
        const initialItemRightPx = initialItemRectPx.xPx + initialItemRectPx.wPx;
        newRectPx.wPx = clamp(initialItemRectPx.wPx - deltaPx.x, minWPx, initialItemRightPx);
        newRectPx.xPx = clamp(initialItemRectPx.xPx + deltaPx.x, 0, initialItemRightPx - minWPx);
      } else {
        const initialUnits = resizing.initialItemRectUnits;
        const capWPx = itemWUnitsToPx(widgetLayoutVisibleCols - initialUnits.x, colWidth);
        const maxWPx = Math.max(capWPx, initialItemRectPx.wPx);
        newRectPx.wPx = clamp(initialItemRectPx.wPx + deltaPx.x, minWPx, maxWPx);
        newRectPx.xPx = newRectPx.wPx > capWPx && initialUnits.x + initialUnits.w <= widgetLayoutVisibleCols
          ? initialItemRectPx.xPx + capWPx - newRectPx.wPx
          : initialItemRectPx.xPx;
      }
    }
    if (resizing.draggingEdges.y) {
      if (resizing.draggingEdges.y === WorktableStateResizingItemEdgeY.Top) {
        const initialItemRightPx = initialItemRectPx.yPx + initialItemRectPx.hPx;
        newRectPx.hPx = clamp(initialItemRectPx.hPx - deltaPx.y, minHPx, initialItemRightPx);
        newRectPx.yPx = clamp(initialItemRectPx.yPx + deltaPx.y, 0, initialItemRightPx - minHPx);
      } else {
        newRectPx.hPx = Math.max(initialItemRectPx.hPx + deltaPx.y, minHPx);
      }
    }

    lastDeltaUnitsRef.current = deltaUnits;
    onResize(deltaUnits);
    const next = {...resizing, rectPx: newRectPx};
    resizingRef.current = next;
    setResizing(next);
  }, [])

  const onResizeMouseDownHandler = useCallback((evt: ReactMouseEvent<HTMLDivElement>, handleId: ResizeHandleId) => {
    if (evt.button !== 0) {
      return;
    }
    evt.preventDefault();
    evt.stopPropagation();

    const start: ResizingState = {
      initialItemRectUnits: {x, y, w, h},
      draggingEdges: resizeEdgesByHandleId[handleId],
      fromPointPx: {
        xPx: evt.pageX,
        yPx: evt.pageY
      },
      rectPx
    };
    onResizeStart(id, start.draggingEdges);
    resizingRef.current = start;
    lastDeltaUnitsRef.current = {x: 0, y: 0};
    setResizing(start);

    const listeners = new AbortController();
    const endDrag = (upEvt?: MouseEvent) => {
      const resizing = resizingRef.current;
      if (!resizing) {
        return;
      }
      const {colWidth, rowHeight, onResizeEnd} = latestRef.current;
      const deltaUnits = upEvt
        ? calcDeltasForMouseEvent(
          upEvt,
          resizing.fromPointPx,
          colWidth,
          rowHeight,
          resizing.draggingEdges.x === WorktableStateResizingItemEdgeX.Left ? -1 : 1,
          resizing.draggingEdges.y === WorktableStateResizingItemEdgeY.Top ? -1 : 1
        ).deltaUnits
        : lastDeltaUnitsRef.current;
      resizingRef.current = null;
      listeners.abort();
      detachResizeRef.current = null;
      onResizeEnd(deltaUnits);
      setResizing(null);
    };
    window.addEventListener('mousemove', (ev: MouseEvent) => {
      if ((ev.buttons & 1) === 0) {
        endDrag();
      } else {
        onResizeMouseMove(ev);
      }
    }, {signal: listeners.signal});
    window.addEventListener('mouseup', (ev: MouseEvent) => endDrag(ev), {signal: listeners.signal});
    window.addEventListener('blur', () => endDrag(), {signal: listeners.signal});
    detachResizeRef.current = () => endDrag();
  }, [rectPx, x, y, w, h, id, onResizeStart, onResizeMouseMove])

  const maximizeAction: ActionBarItem = useMemo(() => ({
    enabled: true,
    icon: maximized ? unmaximize14Svg : maximize14Svg,
    id: 'MAXIMIZE',
    title: maximized ? 'Unmaximize' : 'Maximize',
    doAction: async () => {
      setMaximized(!maximized);
    }
  }), [maximized])

  return {
    env,
    widgetId,
    isEditable,
    isDragging,
    isResizing,
    rectPx,
    onDragStartHandler,
    onDragEndHandler,
    onResizeMouseDownHandler,
    maximizeAction,
    isMaximized,
  }
}
