/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * For URLs from web content (the guest pages of a Webpage widget): another scheme (file:, javascript:, slack:,
 * ms-settings:) can open local files or start apps. URLs the user typed (Link Opener, Web Query, the app menu) skip
 * this check on purpose: there an app link such as obsidian: is what the user wants. D58.
 */
const allowedExternalSchemes = new Set(['http:', 'https:', 'mailto:']);

/**
 * Meeting and chat apps, opened only after the user presses the button. Other app schemes (ms-*, search-ms:, file:) can
 * start programs or open local files, so those are only reported. D81.
 */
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
