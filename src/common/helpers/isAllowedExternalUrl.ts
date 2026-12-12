/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const allowedExternalSchemes = new Set(['http:', 'https:', 'mailto:']);

const openableAppLinkSchemes = new Set(['zoommtg:', 'zoomus:', 'msteams:', 'slack:', 'webex:', 'tel:']);

export function isOpenableAppLink(url: string): boolean {
  try {
    return openableAppLinkSchemes.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/**
 * Returns true when `url` parses as an absolute URL whose scheme is in the
 * allowlist above. Unparsable input returns false.
 */
export function isAllowedExternalUrl(url: string): boolean {
  try {
    return allowedExternalSchemes.has(new URL(url).protocol);
  } catch {
    return false;
  }
}
