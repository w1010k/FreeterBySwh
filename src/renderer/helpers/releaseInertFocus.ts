/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Takes the keyboard focus out of an element that became inert. Chromium does this by itself for ordinary elements, but
 * a <webview> keeps the focus, and the keys go on to the page nobody sees. Call it in an effect after `inert` is set.
 */
export function releaseInertFocus(): void {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.closest('[inert]')) {
    el.blur();
  }
}
