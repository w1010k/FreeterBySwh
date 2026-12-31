/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CSSProperties, KeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { WidgetApi } from '@/widgets/appModules';
import { useStoredValue } from '@/widgets/storedValue';
import styles from './widget.module.scss';

const panelWidthDataKey = 'aiPanelWidth';
const defaultWidth = 340;
const minWidth = 260;
const maxWidth = 900;
const keyStep = 20;

const toWidth = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(Math.round(value), minWidth), maxWidth) : defaultWidth);

interface AiSplitProps {
  widgetApi: Pick<WidgetApi, 'dataStorage'>;
  isPreview: boolean;
  /** Nothing: the pages take the whole widget. */
  panel: ReactNode;
  children: ReactNode;
}

/**
 * The pages, and the AI panel next to them. The pages stay where they are in the DOM when the panel opens: a moved <webview>
 * loads its page again. A narrow widget puts the panel below the pages, a tiny one over them (`widget.module.scss`).
 */
export function AiSplit({ widgetApi: { dataStorage }, isPreview, panel, children }: AiSplitProps) {
  const { value: storedWidth, setValue: storeWidth } = useStoredValue<number>({
    dataStorage, storageKey: panelWidthDataKey, isPreview, initial: defaultWidth, parse: toWidth, replaceUnread: true
  });
  const [draggedWidth, setDraggedWidth] = useState<number | null>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const stopDragRef = useRef<() => void>(() => undefined);
  useEffect(() => () => stopDragRef.current(), []);
  const width = draggedWidth ?? storedWidth;

  const onMouseDown = (e: ReactMouseEvent) => {
    if (e.button !== 0 || !sideRef.current) {
      return;
    }
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sideRef.current.offsetWidth;
    let lastWidth = startWidth;
    const listeners = new AbortController();
    const { signal } = listeners;
    const end = () => {
      listeners.abort();
      stopDragRef.current = () => undefined;
      setDraggedWidth(null);
      storeWidth(lastWidth);
    };
    stopDragRef.current = () => listeners.abort();
    setDraggedWidth(startWidth);
    window.addEventListener('mousemove', ({ buttons, clientX }) => {
      if ((buttons & 1) === 0) {
        end();
        return;
      }
      lastWidth = toWidth(startWidth + startX - clientX);
      setDraggedWidth(lastWidth);
    }, { signal });
    window.addEventListener('mouseup', end, { signal });
    window.addEventListener('blur', end, { signal });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      storeWidth(toWidth(width + (e.key === 'ArrowLeft' ? keyStep : -keyStep)));
    }
  };

  return <div className={styles['split-box']}>
    <div className={styles['split']} style={{ '--ai-panel-width': `${width}px` } as CSSProperties}>
      <div className={styles['tabs-panes']}>{children}</div>
      {panel && <div ref={sideRef} className={styles['ai-side']}>
        <div
          className={styles['ai-resizer']}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the AI panel"
          aria-valuenow={width}
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          tabIndex={0}
          onMouseDown={onMouseDown}
          onKeyDown={onKeyDown}
        />
        {panel}
      </div>}
    </div>
    {draggedWidth !== null && <div className={styles['ai-resize-overlay']}/>}
  </div>;
}
