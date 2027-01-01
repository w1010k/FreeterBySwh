/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ShelfItemProps, useShelfItemViewModel } from '@/ui/components/topBar/shelf/shelfItemViewModel';
import { WidgetComponent } from '@/ui/components/widget';
import clsx from 'clsx';
import styles from './shelf.module.scss';
import { memo, useCallback, useEffect, useRef, useState } from 'react';

type Deps = {
  Widget: WidgetComponent;
}

export function createShelfItemComponent({
  Widget
}: Deps) {
  function Component(props: ShelfItemProps) {
    const {
      widget,
      widgetName,
      env,
      isEditMode,
      isDropArea,
      widgetBoxWidth,
      widgetBoxHeight,
      itemWidgetElRef,
      itemWidgetElRectStyle,
      measureItemElRect,
      onContextMenuHandler,
      onDragStartHandler,
      onDragEndHandler,
      onDragEnterHandler,
      onDragLeaveHandler,
      onDragOverHandler,
      onDropHandler,
      onResizeHandler,
    } = useShelfItemViewModel(props);

    const [isResizing, setIsResizing] = useState(false);
    const dragRef = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(null);
    /** Removes the window listeners of a drag when the component goes away before the mouseup. */
    const detachResizeRef = useRef<(() => void) | null>(null);
    const onResizerMouseDown = useCallback((e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragRef.current = { startX: e.clientX, startY: e.clientY, startW: widgetBoxWidth, startH: widgetBoxHeight };
      setIsResizing(true);
      const listeners = new AbortController();
      const endDrag = () => {
        dragRef.current = null;
        setIsResizing(false);
        listeners.abort();
        detachResizeRef.current = null;
      };
      const onMove = (ev: MouseEvent) => {
        const drag = dragRef.current;
        if (!drag) {
          return;
        }
        if ((ev.buttons & 1) === 0) {
          endDrag();
          return;
        }
        onResizeHandler(drag.startW + (ev.clientX - drag.startX), drag.startH + (ev.clientY - drag.startY));
      };
      window.addEventListener('mousemove', onMove, {signal: listeners.signal});
      window.addEventListener('mouseup', endDrag, {signal: listeners.signal});
      window.addEventListener('blur', endDrag, {signal: listeners.signal});
      detachResizeRef.current = () => listeners.abort();
    }, [widgetBoxWidth, widgetBoxHeight, onResizeHandler]);

    useEffect(() => () => detachResizeRef.current?.(), []);

    return (
      <li
        className={clsx(
          styles['shelf-item'],
          isDropArea && styles['is-drop-area'],
          isResizing && styles['is-resizing'],
        )}
        onContextMenu={onContextMenuHandler}
        onMouseEnter={measureItemElRect}
        onFocus={measureItemElRect}
        tabIndex={0}
      >
        <div
          className={styles['shelf-item-caption']}
          ref={itemWidgetElRef as React.RefObject<HTMLDivElement | null>}
          draggable={isEditMode}
          onDragStart={onDragStartHandler}
          onDragEnd={onDragEndHandler}
          onDragEnter={onDragEnterHandler}
          onDragLeave={onDragLeaveHandler}
          onDragOver={onDragOverHandler}
          onDrop={onDropHandler}
        >
          {widgetName}
        </div>
        <div
          className={styles['shelf-item-widget-box']}
          style={itemWidgetElRectStyle}
        >
          <div className={styles['shelf-item-widget']}>
            {widget && <Widget widget={widget} env={env} />}
          </div>
          {isEditMode && <div
            className={styles['shelf-item-resizer']}
            onMouseDown={onResizerMouseDown}
            role="separator"
            aria-label="Resize widget"
          />}
        </div>
        {isResizing && <div className={styles['shelf-resize-overlay']} />}
      </li>
    )
  }
  return memo(Component);
}

export type ShelfItemComponent = ReturnType<typeof createShelfItemComponent>;
