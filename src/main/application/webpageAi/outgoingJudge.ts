/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionVerdict, Decision, decideOutgoing } from '@/application/webpageAi/actionRules';
import { classifyOutgoing, Outgoing, OutgoingMessage } from '@/application/webpageAi/outgoingRules';

const actionLastsMs = 10_000;
const suspicionLastsMs = 30_000;
const beatsToKnow = 3;
const beatsKept = 8;

/** The last action on a page, while what leaves the page may still come from it. */
export interface ActionInProgress {
  verdict: ActionVerdict;
  /** The text on the page before the action, and what was typed right before it. */
  typed: readonly string[];
  startedAt: number;
  /** How long questions about it were open since then, and since when one is. */
  askedMs?: number;
  askedSince?: number;
  /** The user allowed the action: everything it sends until then may leave. 0: not allowed. */
  approvedUntil: number;
  /** It came shortly after an action whose name hinted that it does something (`createSuspicion`). */
  afterSuspect: boolean;
}

/**
 * How long ago the action was, without the time that the user read questions about it: what was refused would leave after a long
 * look at the question.
 */
export const ageOf = ({ startedAt, askedMs = 0, askedSince }: Pick<ActionInProgress, 'startedAt' | 'askedMs' | 'askedSince'>, now: number): number => (
  now - startedAt - askedMs - (askedSince === undefined ? 0 : now - askedSince)
);

/** Remembers for a while that an action with a suspect name was done: its message may leave only with a later click. */
export function createSuspicion() {
  let until = 0;
  return {
    lasts: (now: number) => now < until,
    /** Call for every action. Returns whether it came after a suspect one. */
    start: (verdict: ActionVerdict, now: number): boolean => {
      const afterSuspect = now < until;
      if (verdict.suspect) {
        until = now + suspicionLastsMs;
      } else if (verdict.cls === 'ask') {
        until = 0;
      }
      return afterSuspect;
    },
    clear: () => { until = 0; }
  };
}
export type Suspicion = ReturnType<typeof createSuspicion>;

/** Does this unreadable message come at the pace its kind always came at, like a heartbeat? */
function createBeats() {
  const timesBySize = new Map<number, number[]>();
  return {
    isBeat: (size: number, now: number): boolean => {
      const times = timesBySize.get(size) ?? [];
      if (times.length < beatsToKnow) {
        return false;
      }
      const gaps = times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b);
      const usual = gaps[gaps.length >> 1];
      return Math.abs(now - times[times.length - 1] - usual) < Math.max(25, usual * 0.12);
    },
    add: (size: number, now: number): void => {
      timesBySize.set(size, [...timesBySize.get(size) ?? [], now].slice(-beatsKept));
    },
    clear: () => timesBySize.clear()
  };
}

export interface Judged {
  out: Outgoing;
  decision: Decision;
  /** Nobody did anything that it could come from. */
  idle: boolean;
}

/**
 * Judges what leaves one page. It learns what a document sends by itself while there is no action, and which messages of an
 * unknown kind come with a sure move on the site. Not one whose name may do something: the next button may be the one that does it. An
 * unreadable message is never learned, because another one may look the
 * same: only its pace tells. Make a new judge for another site.
 */
export function createOutgoingJudge() {
  const known = new Set<string>();
  const idleCounts = new Map<string, number>();
  const seenOnMove = new Set<string>();
  const beats = createBeats();

  /** A write has to come twice, and text of the user is never learned. */
  const learn = ({ cls, key }: Outgoing) => {
    if (cls === 'content') {
      return;
    }
    const count = (idleCounts.get(key) ?? 0) + 1;
    idleCounts.set(key, count);
    if (cls !== 'write' || count >= 2) {
      known.add(key);
    }
  };

  /** `learns`: false while the user may be using the page, whose messages are not the page's own. */
  const judge = (m: OutgoingMessage, action: ActionInProgress | null, suspicion: Suspicion, now: number, learns = true): Judged => {
    const isBinary = typeof m.data !== 'string';
    let isBeat = false;
    if (isBinary) {
      isBeat = beats.isBeat(m.data.length, now);
      if (!action || isBeat) {
        beats.add(m.data.length, now);
      }
    }
    const read = classifyOutgoing(m, known, action?.typed ?? []);
    const out: Outgoing = isBeat && read.cls === 'unknown' ? { ...read, cls: 'background', why: 'Comes at its usual pace' } : read;

    const isOld = !!action && (action.verdict.cls === 'ask' ? action.approvedUntil > 0 && now >= action.approvedUntil : ageOf(action, now) > actionLastsMs);
    const isOver = isOld && out.cls === 'unknown' && !suspicion.lasts(now);
    if (!action || isOver || now < action.approvedUntil) {
      if (!action && !isBinary && learns) {
        learn(out);
      }
      return { out, decision: 'release', idle: !action || isOver };
    }

    const { verdict, afterSuspect } = action;
    const decision = decideOutgoing(verdict, out, m.channel, !isBinary && seenOnMove.has(out.key));
    if (decision === 'release' && out.cls === 'unknown' && verdict.cls === 'move') {
      if (afterSuspect && suspicion.lasts(now)) {
        return { out, decision: 'ask', idle: false };
      }
      if (!isBinary && verdict.strong && out.names.length > 0 && !out.unclear) {
        seenOnMove.add(out.key);
      }
    }
    return { out, decision, idle: false };
  };

  return {
    judge,
    /** Call when the page opens another document of the site: what it sends by itself is not known yet. */
    openDocument: (): void => {
      known.clear();
      idleCounts.clear();
      beats.clear();
    }
  };
}
export type OutgoingJudge = ReturnType<typeof createOutgoingJudge>;
