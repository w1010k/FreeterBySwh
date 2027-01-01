/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PermissionSession, SiteDecisions } from '@/application/sitePermissions/siteDecisions';
import {
  isOneOf, PermissionSite, sitePermissionAnswers, SitePermissionAnswer, SitePermissionDecision, sitePermissionDecisions, SitePermissionEntry,
  SitePermissionKind, sitePermissionKinds, SitePermissionQuestion, WebpagePermissions
} from '@common/base/sitePermission';

/** A web page of a Webpage widget: its webview (`id` equals `guestId`), or an in-app popup that webview opened. */
export interface PermissionPage {
  readonly id: number;
  readonly guestId: number;
  readonly session: PermissionSession;
  /** The origin of the page it shows now. Empty when it has none. */
  readonly topOrigin: () => string;
}

export interface PermissionRequest {
  readonly origin: string;
  readonly kinds: readonly SitePermissionKind[];
  /** The frame that asks, so its request ends when it moves on. */
  readonly frameId?: number;
  /** True once that frame was removed from the page. No event tells it, so it is checked when something else happens. */
  readonly isGone?: () => boolean;
}

type Deps = {
  decisions: SiteDecisions;
  /** Tells the widget of a webview what to show. */
  publish: (guestId: number, permissions: WebpagePermissions) => void;
  /** Asks over an in-app popup, whose window covers the widget. `signal` closes the question. */
  askInPopup: (pageId: number, question: SitePermissionQuestion, signal: AbortSignal) => Promise<SitePermissionAnswer>;
  now: () => number;
}

interface Pending extends PermissionSite {
  id: number;
  kinds: readonly SitePermissionKind[];
  frameId?: number;
  isGone: () => boolean;
  settle: (granted: boolean) => void;
}

interface PageState {
  page: PermissionPage;
  pending: Pending[];
  asked: { json: string; question: SitePermissionQuestion | null; abort: AbortController } | null;
  quiet: { origin: string; until: number } | null;
  /** The sites its popups asked for. Listed after a popup closes too, or its decision could not be changed. */
  popupOrigins: Set<string>;
  onAnswer: (questionId: number, answer: SitePermissionAnswer) => void;
}

/** Per site: counted for the whole page, an iframe could take all places and the page itself could not ask. */
const maxPendingPerSite = 20;
/** After "Not now" the site is refused without a question for this long, so a page cannot keep the bar open. */
const quietMs = 3000;
const nothing: WebpagePermissions = { question: null, entries: [] };

const isSameSite = (a: PermissionSite, b: PermissionSite) => a.origin === b.origin && a.topOrigin === b.topOrigin;

/**
 * Holds the permission requests of web pages until the user answers. One question per page is open at a time; the answer
 * is remembered for the site, and settles every request it covers, in any tab. Kinds that are decided are left out of
 * the question, and one blocked kind refuses the whole request.
 */
export function createSitePermissions({ decisions, publish, askInPopup, now }: Deps) {
  const pages = new Map<number, PageState>();
  const published = new Map<number, string>();
  let lastId = 0;

  const entriesOf = (guest: PageState): SitePermissionEntry[] => {
    const popups = [...pages.values()].filter(({ page }) => page.guestId === guest.page.id);
    const topOrigins = new Set([guest.page.topOrigin(), ...popups.map(({ page }) => page.topOrigin()), ...guest.popupOrigins]);
    return [...topOrigins].flatMap(topOrigin => decisions.listOn(guest.page.session, topOrigin));
  };

  const publishGuest = (guestId: number) => {
    const guest = pages.get(guestId);
    if (!guest) {
      if (published.delete(guestId)) {
        publish(guestId, nothing);
      }
      return;
    }
    const permissions = { question: guest.asked?.question ?? null, entries: entriesOf(guest) };
    const json = JSON.stringify(permissions);
    if (json !== (published.get(guestId) ?? JSON.stringify(nothing))) {
      publish(guestId, permissions);
      published.set(guestId, json);
    }
  };

  const ask = (state: PageState) => {
    const { page, pending: [first] } = state;
    let question: SitePermissionQuestion | null = null;
    if (first) {
      const known = decisions.get(page.session, first);
      question = { id: first.id, origin: first.origin, topOrigin: first.topOrigin, kinds: first.kinds.filter(kind => !known[kind]) };
    }
    const json = JSON.stringify(question);
    if (json === (state.asked?.json ?? 'null')) {
      return;
    }
    state.asked?.abort.abort();
    const abort = new AbortController();
    state.asked = question && { json, question, abort };
    if (question && page.id !== page.guestId) {
      const { id } = question;
      askInPopup(page.id, question, abort.signal).catch(() => 'dismiss' as const).then(answer => {
        if (!abort.signal.aborted) {
          state.onAnswer(id, answer);
        }
      });
    }
  };

  const settleKnown = (state: PageState) => {
    const { page } = state;
    const settled: [Pending, boolean][] = [];
    state.pending = state.pending.filter(request => {
      const known = decisions.get(page.session, request);
      const isBlocked = request.kinds.some(kind => known[kind] === 'block');
      if (isBlocked || request.kinds.every(kind => known[kind] === 'allow')) {
        settled.push([request, !isBlocked]);
        return false;
      }
      return true;
    });
    settled.forEach(([request, granted]) => request.settle(granted));
  };

  const refresh = (state: PageState) => {
    settleKnown(state);
    ask(state);
    publishGuest(state.page.guestId);
  };

  const refuse = (state: PageState, isRefused: (request: Pending) => boolean) => {
    const refused = state.pending.filter(request => isRefused(request) || request.isGone());
    state.pending = state.pending.filter(request => !refused.includes(request));
    refused.forEach(request => request.settle(false));
    refresh(state);
  };

  const decide = (page: PermissionPage, site: PermissionSite, kinds: readonly SitePermissionKind[], decision: SitePermissionDecision | null) => {
    decisions.set(page.session, site, kinds, decision);
    [...pages.values()].forEach(refresh);
  };

  const answerPage = (state: PageState, questionId: number, answer: SitePermissionAnswer) => {
    const question = state.asked?.question;
    if (!question || question.id !== questionId) {
      return;
    }
    if (state.pending.some(request => request.id === questionId && request.isGone())) {
      refuse(state, () => false);
      return;
    }
    if (answer === 'dismiss') {
      state.quiet = { origin: question.origin, until: now() + quietMs };
      refuse(state, request => isSameSite(request, question));
    } else {
      decide(state.page, question, question.kinds, answer);
    }
  };

  return {
    addPage: (page: PermissionPage): void => {
      const state: PageState = {
        page, pending: [], asked: null, quiet: null, popupOrigins: new Set(), onAnswer: (questionId, answer) => answerPage(state, questionId, answer)
      };
      pages.set(page.id, state);
    },

    /** The page was closed or crashed for good. Its open requests are refused, and nothing is remembered. */
    removePage: (pageId: number): void => {
      const state = pages.get(pageId);
      if (state) {
        pages.delete(pageId);
        refuse(state, () => true);
      }
    },

    /** Another page was loaded, in the whole tab or popup, or in one frame of it (`frameId`). */
    pageMoved: (pageId: number, frameId?: number): void => {
      const state = pages.get(pageId);
      if (state) {
        refuse(state, request => frameId === undefined || request.frameId === frameId);
      }
    },

    /** What the user decided. Undefined: not asked yet, or not a page of a widget. */
    decisionOf: (pageId: number | undefined, origin: string, kind: SitePermissionKind): SitePermissionDecision | undefined => {
      const page = pageId === undefined ? undefined : pages.get(pageId)?.page;
      return page && decisions.get(page.session, { origin, topOrigin: page.topOrigin() })[kind];
    },

    /** `callback` is called once: now if the user decided before, else after the answer. */
    request: (pageId: number, { origin, kinds, frameId, isGone = () => false }: PermissionRequest, callback: (granted: boolean) => void): void => {
      const state = pages.get(pageId);
      const topOrigin = state?.page.topOrigin() ?? '';
      if (!state || topOrigin === '' || kinds.length === 0) {
        callback(false);
        return;
      }
      if (state.page.id !== state.page.guestId) {
        pages.get(state.page.guestId)?.popupOrigins.add(topOrigin);
      }
      const request = { id: ++lastId, origin, topOrigin, kinds, frameId, isGone, settle: callback };
      const isQuiet = state.quiet !== null && state.quiet.origin === origin && now() < state.quiet.until;
      const isFlood = state.pending.filter(other => isSameSite(other, request)).length >= maxPendingPerSite;
      state.pending.push(request);
      settleKnown(state);
      refuse(state, other => other === request && (isQuiet || isFlood));
    },

    /** The answer to the question the widget of `guestId` shows. An answer to any other question is ignored. */
    answer: (guestId: unknown, questionId: unknown, answer: unknown): void => {
      const state = typeof guestId === 'number' ? pages.get(guestId) : undefined;
      if (state && state.page.id === state.page.guestId && typeof questionId === 'number' && isOneOf(sitePermissionAnswers, answer)) {
        answerPage(state, questionId, answer);
      }
    },

    /** Changes a decision the widget lists. `null` forgets it. A site without a decision cannot be set this way. */
    change: (guestId: unknown, site: unknown, kind: unknown, decision: unknown): void => {
      const { origin, topOrigin } = (site ?? {}) as Partial<PermissionSite>;
      if (!isOneOf(sitePermissionKinds, kind) || !(decision === null || isOneOf(sitePermissionDecisions, decision))) {
        return;
      }
      const guest = typeof guestId === 'number' ? pages.get(guestId) : undefined;
      const entry = guest && entriesOf(guest).find(other => other.origin === origin && other.topOrigin === topOrigin);
      if (guest && entry?.decisions[kind]) {
        decide(guest.page, entry, [kind], decision);
      }
    }
  };
}

export type SitePermissions = ReturnType<typeof createSitePermissions>;
