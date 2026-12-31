/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useSyncExternalStore } from 'react';
import { UnreadBadge } from '@/base/unread';
import { WidgetMenuItem } from '@/widgets/appModules';
import {
  PermissionSite, SitePermissionDecision, SitePermissionEntry, SitePermissionKind, sitePermissionKinds, sitePermissionSiteName, WebpagePermissions
} from '@common/base/sitePermission';

/** On a tab that is not shown, while its page waits for the user. It is not added to what is unread. */
export const askingBadge: UnreadBadge = { text: '?', label: 'Waiting for your answer', urgent: false };

const none: WebpagePermissions = { question: null, entries: [] };
const permissionsByGuest = new Map<number, WebpagePermissions>();
const listeners = new Set<() => void>();

/** Main's news about one webview. Kept here, because a page can ask before its widget knows the webview's id. */
export function setWebpagePermissions(guestId: number, permissions: WebpagePermissions): void {
  if (permissions.question === null && permissions.entries.length === 0) {
    permissionsByGuest.delete(guestId);
  } else {
    permissionsByGuest.set(guestId, permissions);
  }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The id main knows this webview by. Null while it is not attached: reading it throws then. */
export function guestIdOf(webviewEl: Electron.WebviewTag): number | null {
  try {
    return webviewEl.getWebContentsId();
  } catch {
    return null;
  }
}

/** The open question and the decisions for the page of a webview. Nothing while its id is not known yet (`null`). */
export function useWebpagePermissions(guestId: number | null): WebpagePermissions {
  return useSyncExternalStore(subscribe, () => (guestId === null ? none : permissionsByGuest.get(guestId) ?? none));
}

const kindLabels: Record<SitePermissionKind, string> = {
  camera: 'Camera',
  microphone: 'Microphone',
  location: 'Location',
  clipboard: 'Read clipboard'
};

const noItems: readonly WidgetMenuItem[] = [];

const choices: readonly { label: string; decision: SitePermissionDecision | null }[] = [
  { label: 'Allow', decision: 'allow' },
  { label: 'Block', decision: 'block' },
  { label: 'Ask next time', decision: null }
];

/** The "Site permissions" submenu: what the user decided for the sites on this page. Empty when nothing was decided. */
export function createSitePermissionMenu(
  entries: readonly SitePermissionEntry[],
  onChange: (site: PermissionSite, kind: SitePermissionKind, decision: SitePermissionDecision | null) => void
): readonly WidgetMenuItem[] {
  if (entries.length === 0) {
    return noItems;
  }
  const siteItems = entries.flatMap((entry): WidgetMenuItem[] => [
    {
      label: sitePermissionSiteName(entry.origin) + (entry.origin === entry.topOrigin ? '' : ` in ${sitePermissionSiteName(entry.topOrigin)}`),
      enabled: false
    },
    ...sitePermissionKinds.filter(kind => entry.decisions[kind]).map((kind): WidgetMenuItem => ({
      label: `${kindLabels[kind]}: ${entry.decisions[kind] === 'allow' ? 'allowed' : 'blocked'}`,
      submenu: choices.map(({ label, decision }) => ({
        type: 'checkbox',
        label,
        checked: entry.decisions[kind] === decision,
        doAction: async () => onChange(entry, kind, decision)
      }))
    })),
    { type: 'separator' }
  ]);
  return [{ label: 'Site permissions', submenu: [...siteItems, { label: 'Reload the page to apply a change', enabled: false }] }];
}
