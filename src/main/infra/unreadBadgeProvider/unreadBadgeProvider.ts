/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { UnreadBadge, UnreadBadgeProvider } from '@/application/interfaces/unreadBadgeProvider';
import { app, BrowserWindow, nativeImage } from 'electron';

/**
 * Windows drops the overlay with the taskbar button when the window hides, so the last one is set again on `show`. Not
 * checked on macOS and Linux. By the Electron docs: without a number macOS shows a dot and Linux nothing, Linux needs
 * the right `.desktop` file name, and macOS the permission for notifications.
 */
export function createUnreadBadgeProvider(): UnreadBadgeProvider {
  const badges = new WeakMap<BrowserWindow, UnreadBadge | null>();
  const applyTo = (win: BrowserWindow) => {
    const badge = badges.get(win);
    const image = badge ? nativeImage.createFromDataURL(badge.icon) : null;
    win.setOverlayIcon(image && !image.isEmpty() ? image : null, badge?.label ?? '');
  };

  return {
    setBadge: (badge, windowTarget) => {
      if (process.platform !== 'win32') {
        app.setBadgeCount(badge ? badge.count || undefined : 0);
        return;
      }
      const win = windowTarget as unknown as BrowserWindow;
      if (!badges.has(win)) {
        win.on('show', () => applyTo(win));
      }
      badges.set(win, badge);
      applyTo(win);
    }
  }
}
