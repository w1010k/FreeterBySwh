/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { SitePermissionKind } from '@common/base/sitePermission';
import { Session } from 'electron';

type PermissionName = Parameters<NonNullable<Parameters<Session['setPermissionRequestHandler']>[0]>>[1];

/** `ask`: the user decides per site. `link`: an app link, allowed by its address. */
export type PermissionPolicy = 'allow' | 'ask' | 'deny' | 'link';

const policies: Record<PermissionName, PermissionPolicy> = {
  'media': 'ask',
  'geolocation': 'ask',
  'geolocation-approximate': 'ask',
  'clipboard-read': 'ask',

  'openExternal': 'link',

  'automatic-fullscreen': 'allow',
  'background-fetch': 'allow',
  'background-sync': 'allow',
  'clipboard-sanitized-write': 'allow',
  'fileSystem': 'allow',
  'fullscreen': 'allow',
  'idle-detection': 'allow',
  'keyboardLock': 'allow',
  'local-fonts': 'allow',
  'local-network': 'allow',
  'local-network-access': 'allow',
  'loopback-network': 'allow',
  'mediaKeySystem': 'allow',
  'midi': 'allow',
  'notifications': 'allow',
  'payment-handler': 'allow',
  'periodic-background-sync': 'allow',
  'persistent-storage': 'allow',
  'pointerLock': 'allow',
  'screen-wake-lock': 'allow',
  'sensors': 'allow',
  'speaker-selection': 'allow',
  'storage-access': 'allow',
  'system-wake-lock': 'allow',
  'top-level-storage-access': 'allow',
  'window-management': 'allow',

  'ar': 'deny',
  'captured-surface-control': 'deny',
  'deprecated-sync-clipboard-read': 'deny',
  'display-capture': 'deny',
  'hand-tracking': 'deny',
  'hid': 'deny',
  'midiSysex': 'deny',
  'nfc': 'deny',
  'serial': 'deny',
  'smart-card': 'deny',
  'usb': 'deny',
  'vr': 'deny',
  'web-app-installation': 'deny',
  'web-printing': 'deny',
  'unknown': 'deny'
};
const policyByName = new Map<string, PermissionPolicy>(Object.entries(policies));

/**
 * What to do with a web page's permission request. A name that is not in the table is refused. An Electron update that
 * adds a name to its typings fails the type check here, so someone decides about it.
 */
export function permissionPolicy(permission: string): PermissionPolicy {
  return policyByName.get(permission) ?? 'deny';
}

/** The kinds behind an `ask` permission. `mediaTypes` are Electron's names for the camera and the microphone. */
export function askedKinds(permission: string, mediaTypes: readonly string[]): SitePermissionKind[] {
  switch (permission) {
    case 'media':
      return [...(mediaTypes.includes('video') ? ['camera' as const] : []), ...(mediaTypes.includes('audio') ? ['microphone' as const] : [])];
    case 'geolocation':
    case 'geolocation-approximate':
      return ['location'];
    case 'clipboard-read':
      return ['clipboard'];
    default:
      return [];
  }
}
