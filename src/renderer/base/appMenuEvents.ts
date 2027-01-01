/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** A window event from init.ts to the TitleBar, for the hidden Alt+letter items of the app menu. */
export const OPEN_APP_MENU_EVENT = 'freeter:open-app-menu';

export interface OpenAppMenuEventDetail {
  /** The index of the top-level menu. */
  index: number;
}
