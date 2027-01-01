/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorageJson } from '@common/application/interfaces/dataStorage';
import {
  isOneOf, PermissionSite, SitePermissionDecision, sitePermissionDecisions, SitePermissionDecisions, SitePermissionEntry, SitePermissionKind,
  sitePermissionKinds
} from '@common/base/sitePermission';

/** appDataStorage key: `[{ origin, topOrigin, decisions: { camera: 'allow' } }]`. */
export const sitePermissionsKey = 'site-permissions';

/** The login session a page runs in. `key` is the same object for the same session. */
export interface PermissionSession {
  readonly key: object;
  readonly isPersistent: boolean;
}

type Book = Map<string, SitePermissionEntry>;

const siteKey = ({ origin, topOrigin }: PermissionSite) => `${origin} ${topOrigin}`;
const isWebOrigin = (origin: unknown): origin is string =>
  typeof origin === 'string' && /^https?:/.test(origin) && URL.canParse(origin) && new URL(origin).origin === origin;

/** Reads what was saved. A damaged part is left out, so the user is asked again. */
export function parseSiteDecisions(saved: unknown): Book {
  const book: Book = new Map();
  for (const item of Array.isArray(saved) ? saved as unknown[] : []) {
    const { origin, topOrigin, decisions } = (item ?? {}) as Partial<Record<keyof SitePermissionEntry, unknown>>;
    if (isWebOrigin(origin) && isWebOrigin(topOrigin) && typeof decisions === 'object' && decisions !== null) {
      const valid = sitePermissionKinds.flatMap(kind => {
        const decision = (decisions as Record<string, unknown>)[kind];
        return isOneOf(sitePermissionDecisions, decision) ? [[kind, decision]] : [];
      });
      if (valid.length > 0) {
        book.set(siteKey({ origin, topOrigin }), { origin, topOrigin, decisions: Object.fromEntries(valid) });
      }
    }
  }
  return book;
}

/**
 * What the user decided for each site. Kept on disk for web sites in sessions that are kept, and in memory with its
 * session for the rest: temporary sessions leave nothing behind, and local files all share one origin. A page in a
 * temporary session does not get the saved decisions either. When the file cannot be read (locked), nothing is saved in
 * this run: it would overwrite the decisions that were not read. `memory` holds on to the session objects, which live
 * as long as the app anyway.
 */
export async function createSiteDecisions(storage: DataStorageJson, onError: (err: unknown) => void) {
  let saved: Book = new Map();
  let canSave = true;
  try {
    saved = parseSiteDecisions(await storage.getJson(sitePermissionsKey));
  } catch (err) {
    canSave = false;
    onError(err);
  }
  const memory = new Map<object, Book>();

  const memoryOf = (session: PermissionSession): Book => {
    const book = memory.get(session.key) ?? new Map<string, SitePermissionEntry>();
    memory.set(session.key, book);
    return book;
  };
  const isSaved = (session: PermissionSession, site: PermissionSite) =>
    session.isPersistent && isWebOrigin(site.origin) && isWebOrigin(site.topOrigin);
  const bookOf = (session: PermissionSession, site: PermissionSite) => (isSaved(session, site) ? saved : memoryOf(session));

  return {
    get: (session: PermissionSession, site: PermissionSite): SitePermissionDecisions => bookOf(session, site).get(siteKey(site))?.decisions ?? {},

    /** `null` forgets the decision: the next request asks again. */
    set: (session: PermissionSession, site: PermissionSite, kinds: readonly SitePermissionKind[], decision: SitePermissionDecision | null): void => {
      const book = bookOf(session, site);
      const decisions = { ...book.get(siteKey(site))?.decisions };
      for (const kind of kinds) {
        if (decision) {
          decisions[kind] = decision;
        } else {
          delete decisions[kind];
        }
      }
      if (Object.keys(decisions).length > 0) {
        book.set(siteKey(site), { origin: site.origin, topOrigin: site.topOrigin, decisions });
      } else {
        book.delete(siteKey(site));
      }
      if (canSave && book === saved) {
        storage.setJson(sitePermissionsKey, [...saved.values()]).catch(onError);
      }
    },

    /** The sites with a decision on a page of `topOrigin`: the page itself and the pages embedded in it. */
    listOn: (session: PermissionSession, topOrigin: string): SitePermissionEntry[] =>
      [...(session.isPersistent ? saved.values() : []), ...memoryOf(session).values()].filter(entry => entry.topOrigin === topOrigin)
  };
}

export type SiteDecisions = Awaited<ReturnType<typeof createSiteDecisions>>;
