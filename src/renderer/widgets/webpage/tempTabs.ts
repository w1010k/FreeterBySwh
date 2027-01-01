/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/** A tab that is not in the settings: opened from a link or with +, and gone when it is closed or the app quits. */
export interface TempTab {
  id: number;
  /**
   * The address it was opened with, its start page. Apart from `pageUrl`, or a tab that came back could not go to its
   * start page.
   */
  url: string;
  /** The page it showed when the widget was unmounted: it comes back there. */
  pageUrl?: string;
  /** The login session of the tab it was opened from (`getTabDups`), so the user is logged in there too. */
  dup: number;
  hideUnread?: boolean;
  /**
   * Its page starts without sound: the empty tab whose place it took was muted. Not kept when the tab is closed or the
   * widget is unmounted.
   */
  muted?: boolean;
  /** The AI works in this tab. Its request, answered once the page has an id. */
  aiRequest?: number;
  /** The key of the tab it was opened from: closing this tab goes back there. */
  openerKey: string;
}

export interface TempTabs {
  list: readonly TempTab[];
  /**
   * The temporary tab that is shown. Null: a fixed tab is. An id, so the same tab is shown when tabs before it go.
   * Apart from the number of the fixed tab, so the app starts with the last fixed tab.
   */
  activeId: number | null;
  nextId: number;
  /** The tabs the user closed, the last one at the end, each with the page it showed. */
  closed: readonly TempTab[];
}

/** So a page that keeps opening tabs cannot use memory without end. A link over the limit goes to the web browser. */
export const maxTempTabs = 20;
const maxClosedTabs = 10;

const noTempTabs: TempTabs = { list: [], activeId: null, nextId: 1, closed: [] };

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

/** The key of a fixed tab is its URL, so the two never meet. */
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
    setState(prev => ({
      ...prev,
      list: [...prev.list, { ...tab, id: prev.nextId }],
      activeId: show ? prev.nextId : prev.activeId,
      nextId: prev.nextId + 1
    }));
    return true;
  }, []);
  /**
   * Puts a new tab in the place of an open one and shows it. It gets a new `<webview>`: a blank one that is not ready
   * yet loses a navigation, and would keep `about:blank` as its start page and in its history.
   */
  const replace = useCallback((id: number, tab: Omit<TempTab, 'id'>) => setState(prev => {
    const fromNewTab = (item: TempTab) => (
      item.openerKey === tempTabKey({ id }) ? { ...item, openerKey: tempTabKey({ id: prev.nextId }) } : item
    );
    return prev.list.some(item => item.id === id) ? {
      ...prev,
      list: prev.list.map(item => (item.id === id ? { ...tab, id: prev.nextId } : fromNewTab(item))),
      closed: prev.closed.map(fromNewTab),
      activeId: prev.nextId,
      nextId: prev.nextId + 1
    } : prev;
  }), []);
  /** `pageUrl`: the page to come back to with `reopen`. Without it the tab cannot be reopened (it was made fixed). */
  const close = useCallback((id: number, pageUrl?: string) => setState(prev => {
    const tab = prev.list.find(item => item.id === id);
    return {
      ...prev,
      list: prev.list.filter(item => item !== tab),
      closed: tab && pageUrl !== undefined ? [...prev.closed, { ...tab, pageUrl, muted: undefined }].slice(-maxClosedTabs) : prev.closed
    };
  }), []);
  /**
   * Opens and shows the tab that was closed last, if any. It keeps its id, so a tab opened from it still goes back to
   * it.
   */
  const reopen = useCallback(() => setState(prev => {
    const tab = prev.closed.at(-1);
    return tab && prev.list.length < maxTempTabs
      ? { ...prev, list: [...prev.list, tab], activeId: tab.id, closed: prev.closed.slice(0, -1) }
      : prev;
  }), []);
  const setHideUnread = useCallback((ids: readonly number[], hideUnread: boolean) => setState(prev => ({
    ...prev, list: prev.list.map(tab => (ids.includes(tab.id) ? { ...tab, hideUnread } : tab))
  })), []);
  const select = useCallback((activeId: number | null) => setState(prev => (prev.activeId === activeId ? prev : { ...prev, activeId })), []);

  return { state, open, replace, close, reopen, select, setHideUnread };
}
