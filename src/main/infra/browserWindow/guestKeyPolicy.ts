/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isAllowedExternalUrl } from '@common/helpers/isAllowedExternalUrl';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { IpcZoomWebpageDirection } from '@common/ipc/channels';

export type GuestKeyInput = Pick<Electron.Input, 'type' | 'key' | 'code' | 'control' | 'alt' | 'meta' | 'shift'>;

export type GuestKeyAction =
  /** Switch to the next (1) or previous (-1) workflow. */
  | { kind: 'switchWorkflow'; offset: 1 | -1 }
  /** Move the webview's history. */
  | { kind: 'history'; dir: 'back' | 'forward' }
  /** Load the widget's start page (the URL lives in renderer-side settings). */
  | { kind: 'goHome' }
  /** Reload the webview, keeping zoom. */
  | { kind: 'reload' }
  /** Open the current page in the default browser; `null` swallows the key without opening anything. */
  | { kind: 'openInBrowser'; url: string | null }
  /** Open the widget's find bar (it lives in the renderer). */
  | { kind: 'find' }
  /** Zoom the webview (the zoom factor lives in the renderer). */
  | { kind: 'zoom'; direction: IpcZoomWebpageDirection };

/**
 * The widget shortcut a key press in a Webpage widget's <webview> stands for, or `null` to leave the key to the page.
 * The guest page gets a key first, and the menu accelerators get only the keys the page does not `preventDefault`. The
 * shortcuts here must work on every page, so they are caught in main's `before-input-event` (D21). Every non-null action
 * consumes the key. A `null` key can still reach a menu accelerator (D93).
 * `getUrl` is called only for CmdOrCtrl+T. Alt+Arrow is here because Chromium's own mapping inside a <webview> changes
 * with the OS and the focus. Letters compare `code`: with Caps Lock or a Korean layout `key` is another letter.
 */
export function decideGuestKey(input: GuestKeyInput, getUrl: () => string): GuestKeyAction | null {
  if (input.type !== 'keyDown') {
    return null;
  }
  if (input.key === 'Tab' && input.control && !input.alt && !input.meta) {
    return { kind: 'switchWorkflow', offset: input.shift ? -1 : 1 };
  }
  if (input.alt && !input.control && !input.meta && !input.shift) {
    if (input.key === 'ArrowLeft') {
      return { kind: 'history', dir: 'back' };
    }
    if (input.key === 'ArrowRight') {
      return { kind: 'history', dir: 'forward' };
    }
    if (input.key === 'Home') {
      return { kind: 'goHome' };
    }
  }
  if (input.key === 'F5' && !input.control && !input.meta && !input.alt && !input.shift) {
    return { kind: 'reload' };
  }
  const primaryMod = input.control || input.meta;
  if (!primaryMod || input.alt) {
    return null;
  }
  if (input.code === 'KeyT' && !input.shift) {
    const currentUrl = getUrl();
    const safeUrl = currentUrl ? sanitizeUrl(currentUrl) : '';
    return { kind: 'openInBrowser', url: safeUrl && isAllowedExternalUrl(safeUrl) ? safeUrl : null };
  }
  if (input.code === 'KeyR' && !input.shift) {
    return { kind: 'reload' };
  }
  if (input.code === 'KeyF' && !input.shift) {
    return { kind: 'find' };
  }
  if (input.key === '+') {
    return { kind: 'zoom', direction: 'in' };
  }
  if (input.key === '-') {
    return { kind: 'zoom', direction: 'out' };
  }
  if (input.key === '0') {
    return { kind: 'zoom', direction: 'reset' };
  }
  return null;
}
