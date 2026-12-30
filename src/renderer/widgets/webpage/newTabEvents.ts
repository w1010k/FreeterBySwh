/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** Re-emitted from main's `webpage-new-tab`. The widget that opens the link itself cancels the event; else the link goes to the web browser. */
export const WEBPAGE_NEW_TAB_EVENT = 'freeter:webpage-new-tab';

export interface WebpageNewTabEventDetail {
  webContentsId: number;
  url: string;
  /** Opened with a middle-click or Ctrl/Cmd+click: the user stays on the page. */
  background: boolean;
}
