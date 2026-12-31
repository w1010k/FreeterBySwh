/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindow } from '@/application/interfaces/browserWindow';

export interface UnreadBadge {
  /** 0: unread, but not counted. */
  count: number;
  label: string;
  /** Some of it is for the user: a mention or a direct message. */
  urgent: boolean;
  /** A PNG data URL, or empty when it could not be drawn. */
  icon: string;
}

export interface UnreadBadgeProvider {
  /** Puts the badge on the app's icon in the taskbar or the Dock. Null: takes it away. */
  setBadge: (badge: UnreadBadge | null, windowTarget: BrowserWindow) => void;
}
