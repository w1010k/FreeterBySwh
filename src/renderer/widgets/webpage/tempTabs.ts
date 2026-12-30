/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/** A tab that is not in the settings: opened from a link or with +, and gone when it is closed or the app quits. */
export interface TempTab {
  id: number;
  /** The address it was opened with, its start page. */
  url: string;
  /** The page it showed when the widget was unmounted: it comes back there. */
  pageUrl?: string;
  /** The login session of the tab it was opened from (`getTabDups`), so the user is logged in there too. */
  dup: number;
  /** The key of the tab it was opened from: closing this tab goes back there. */
  openerKey: string;
}

export interface TempTabs {
  list: readonly TempTab[];
  /** The temporary tab that is shown. Null: a fixed tab is. */
  activeId: number | null;
  nextId: number;
}

export const maxTempTabs = 20;

const noTempTabs: TempTabs = { list: [], activeId: null, nextId: 1 };

/** Kept outside the widget's view: Memory Saver unmounts unused workflows, and a view that mounts again shows the same tabs. */
const tempTabsByWidget = new Map<string, TempTabs>();

export function rememberTempTabs(widgetId: string, tempTabs: TempTabs): void {
  if (tempTabs.nextId > 1) {
    tempTabsByWidget.set(widgetId, tempTabs);
  }
}

export function forgetTempTabs(widgetId: string): void {
  tempTabsByWidget.delete(widgetId);
}

export function tempTabKey({ id }: Pick<TempTab, 'id'>): string {
  return `temp:${id}`;
}

export function useTempTabs(widgetId: string, isPreview: boolean) {
  const [state, setState] = useState<TempTabs>(() => (isPreview ? noTempTabs : tempTabsByWidget.get(widgetId) ?? noTempTabs));

  const countRef = useRef(0);
  useEffect(() => { countRef.current = state.list.length; }, [state.list]);

  /** Returns false, and opens nothing, when there are `maxTempTabs` already. Counts the tabs opened since the last render too. */
  const open = useCallback((tab: Omit<TempTab, 'id'>, show: boolean): boolean => {
    if (countRef.current >= maxTempTabs) {
      return false;
    }
    countRef.current++;
    setState(({ list, activeId, nextId }) => ({
      list: [...list, { ...tab, id: nextId }],
      activeId: show ? nextId : activeId,
      nextId: nextId + 1
    }));
    return true;
  }, []);
  const close = useCallback((id: number) => setState(prev => ({ ...prev, list: prev.list.filter(tab => tab.id !== id) })), []);
  const select = useCallback((activeId: number | null) => setState(prev => (prev.activeId === activeId ? prev : { ...prev, activeId })), []);

  return { state, open, close, select };
}
