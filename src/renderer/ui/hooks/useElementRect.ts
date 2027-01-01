/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {RectPx} from '@/ui/types/dimensions';
import {useCallback, useLayoutEffect, useRef, useState} from 'react';

const getElRect = (el: HTMLElement | null, useViewportRect: boolean) => {
  if (el) {
    if (useViewportRect) {
      const rect = el.getBoundingClientRect();
      return {
        xPx: rect.left,
        yPx: rect.top,
        wPx: rect.width,
        hPx: rect.height
      };
    } else {
      return {
        xPx: el.clientLeft,
        yPx: el.clientTop,
        wPx: el.clientWidth,
        hPx: el.clientHeight
      };
    }
  } else {
    return {
      xPx: 0,
      yPx: 0,
      wPx: 0,
      hPx: 0
    }
  }
}

export function useElementRect(opts?: {
  useViewportRect?: boolean;
  defaultVal?: RectPx;
}) {
  const useViewportRect = !!opts?.useViewportRect;
  const ref = useRef<HTMLElement>(null);
  const [rect, setRect] = useState<RectPx>(opts?.defaultVal || getElRect(null, useViewportRect))

  const measure = useCallback(() => {
    if (ref.current) {
      setRect(getElRect(ref.current, useViewportRect));
    }
  }, [useViewportRect]);

  useLayoutEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  /**
   * Compared at each commit, because React can change the element without a changed dependency. Emptied on unmount, so
   * that a mount again (StrictMode) observes anew.
   */
  const observedElRef = useRef<HTMLElement | null>(null);
  /** A new observer calls back once at the start, so the new element needs no extra `measure()`. */
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === observedElRef.current) {
      return;
    }
    observedElRef.current = el;
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      resizeObserverRef.current = new ResizeObserver(measure);
      resizeObserverRef.current.observe(el);
    }
  });
  useLayoutEffect(() => () => {
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = null;
    observedElRef.current = null;
  }, []);

  return [ref, rect, measure] as const;
}
