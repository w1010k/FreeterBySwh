/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** What a web page gets only after the user allowed it for its site. */
export const sitePermissionKinds = ['camera', 'microphone', 'location', 'clipboard'] as const;
export type SitePermissionKind = typeof sitePermissionKinds[number];

export const sitePermissionDecisions = ['allow', 'block'] as const;
export type SitePermissionDecision = typeof sitePermissionDecisions[number];

/** `dismiss`: refused this time only, nothing is remembered. */
export const sitePermissionAnswers = [...sitePermissionDecisions, 'dismiss'] as const;
export type SitePermissionAnswer = typeof sitePermissionAnswers[number];

/** Who asks: the origin of the page, and of the page the user is on (`topOrigin`). They differ for an embedded page. */
export interface PermissionSite {
  readonly origin: string;
  readonly topOrigin: string;
}

export interface SitePermissionQuestion extends PermissionSite {
  readonly id: number;
  readonly kinds: readonly SitePermissionKind[];
}

export type SitePermissionDecisions = Readonly<Partial<Record<SitePermissionKind, SitePermissionDecision>>>;

export interface SitePermissionEntry extends PermissionSite {
  readonly decisions: SitePermissionDecisions;
}

/** What one Webpage widget webview shows: the open question, and what the user decided for the sites on its page. */
export interface WebpagePermissions {
  readonly question: SitePermissionQuestion | null;
  readonly entries: readonly SitePermissionEntry[];
}

export function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value);
}

/**
 * The site as the user knows it: the host, and the scheme too when the page is not encrypted. The host is taken from
 * the origin as it is, so a look-alike domain shows as punycode.
 */
export function sitePermissionSiteName(origin: string): string {
  return origin === 'file://' ? 'A local file' : origin.replace(/^https:\/\//, '');
}

const requests: Record<SitePermissionKind, string> = {
  camera: 'use your camera',
  microphone: 'use your microphone',
  location: 'know your location',
  clipboard: 'read your clipboard'
};

/** Names both sites for an embedded page. The bar of the widget and the dialog of a popup use the same sentence. */
export function describeSitePermissionQuestion({ origin, topOrigin, kinds }: Omit<SitePermissionQuestion, 'id'>): string {
  const embedded = origin === topOrigin ? '' : `, embedded in ${sitePermissionSiteName(topOrigin)},`;
  const wanted = kinds.map(kind => requests[kind]).join(' and ').replace('and use your', 'and');
  return `${sitePermissionSiteName(origin)}${embedded} wants to ${wanted}.`;
}
