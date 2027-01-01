/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionClass } from '@/application/webpageAi/actionRules';
import { ScreenOutcome } from '@/application/webpageAi/elementFacts';

const looks = [120, 200];
const readTimeoutMs = 800;

const sleep = (ms: number) => new Promise<null>(resolve => setTimeout(resolve, ms, null));

/**
 * Looks twice at what an action did to the screen. True: it only moved or opened something, so a message whose meaning is
 * unknown may leave. `read` gives null, or throws, when the page is gone, and never
 * answers while the page waits for another document: that one is held, so nothing tells what it does. After a `move`
 * that is a new address or something that opened. After anything else only a dialog or a menu on the same address
 * counts. Nothing may be deleted, emptied, or show the typed text.
 */
export async function onlyMoved(cls: ActionClass, read: () => Promise<ScreenOutcome | null>): Promise<boolean> {
  for (const ms of looks) {
    await sleep(ms);
    let outcome: ScreenOutcome | null;
    try {
      outcome = await Promise.race([read(), sleep(readTimeoutMs)]);
    } catch {
      return false;
    }
    if (!outcome || outcome.gone || outcome.cleared || outcome.echoed || outcome.said) {
      return false;
    }
    if (cls === 'move' ? outcome.moved || outcome.opened : outcome.popped && !outcome.moved) {
      return true;
    }
  }
  return false;
}
