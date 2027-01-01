/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IpcWebpageWindowBlockedReason, maxPopupsPerGuest } from '@common/ipc/channels';
import { isAllowedExternalUrl, isOpenableAppLink } from '@common/helpers/isAllowedExternalUrl';

/** Re-emitted by `widgetEventRelay` from main's `webpage-window-blocked`; the widget whose webview it names shows a notice. */
export const WEBPAGE_WINDOW_BLOCKED_EVENT = 'freeter:webpage-window-blocked';

export interface WebpageWindowBlockedEventDetail {
  webContentsId: number;
  url: string;
  reason: IpcWebpageWindowBlockedReason;
}

export interface BlockedWindowNotice {
  text: string;
  /** The button: its label and the address it opens (the parsed URL, as checked here). */
  action?: { label: string; url: string };
}

/**
 * The notice for a blocked request. This is the only check of what the button opens: the widget opens it with the
 * shell API, which takes any scheme (Link Opener's app links), so only web addresses and meeting or chat app links
 * get a button. An empty window gets none: it needs the page that opens it. The scheme is shown as it is, so the user
 * sees what kind of app would open.
 */
export function describeBlockedWindow({ url, reason }: Pick<WebpageWindowBlockedEventDetail, 'url' | 'reason'>): BlockedWindowNotice {
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  // eslint-disable-next-line no-empty
  } catch {
  }
  if (reason === 'popupLimit') {
    return {
      text: `This page tried to open another window, but it already has ${maxPopupsPerGuest} open. Close one and try again.`,
      action: parsed && isAllowedExternalUrl(parsed.href) ? { label: 'Open in browser', url: parsed.href } : undefined
    };
  }
  const scheme = parsed?.protocol ?? '';
  return parsed && isOpenableAppLink(parsed.href)
    ? { text: `This page wants to open an app (${scheme} link).`, action: { label: `Open ${scheme} link`, url: parsed.href } }
    : { text: `This page tried to open ${scheme ? `a ${scheme} link` : 'a link'}. AceDeck does not open it from a page.` };
}
