/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface FsProvider {
  getHomeDir: () => string;
  /** Read an image file as a base64 data URL, or null if unreadable/unsupported/too large. */
  getImageDataUrl: (path: string) => Promise<string | null>;
}
