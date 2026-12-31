/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface AiAskField {
  label: string;
  value: string;
  kind: string;
}

/** One request or message that is held until the user answers. */
export interface AiAskSend {
  method: string;
  to: string;
  data: string;
}

/** What the confirm card shows. Every value was read from the page or from what is about to leave it, not told by the AI. */
export interface AiAsk {
  id: number;
  kind: 'action' | 'outgoing' | 'visit' | 'dialog';
  reason: string;
  /** What the AI does with the target. */
  how: 'press' | 'enter' | 'drop';
  /** The name of the button or field the AI acted on. Empty: it has none. */
  target: string;
  /** What is around the target on the page, so the user can tell which one it is. */
  about: readonly AiAskField[];
  page: string;
  dialog: string;
  fields: readonly AiAskField[];
  sends: readonly AiAskSend[];
  /** The page changed after the user allowed it, so it is asked again. */
  changed: boolean;
}

export type AiSetupProblem = 'notInstalled' | 'notLoggedIn';

/** News about the conversation of one Webpage widget, main → renderer. */
export type AiEvent =
  | { type: 'text'; text: string }
  | { type: 'step'; text: string }
  | { type: 'ask'; ask: AiAsk }
  | { type: 'askClosed'; askId: number; allowed: boolean }
  | { type: 'note'; text: string }
  /** The tabs the AI works in now, by their webContents id. */
  | { type: 'works'; guestIds: readonly number[] }
  /** The user refused something after the page thought it was sent. */
  | { type: 'notSent'; guestId: number }
  /** Something could not be held for a question: it was cut off (`stopped`), or it left before anybody could ask (`left`). */
  | { type: 'unheld'; what: 'stopped' | 'left'; guestId: number; content: string }
  /** The AI needs another tab, with the login of this one. */
  | { type: 'openTab'; requestId: number; openerId: number }
  | { type: 'closeTab'; guestId: number }
  | { type: 'setup'; problem: AiSetupProblem }
  | { type: 'done'; error?: string; stopped?: boolean };

export const aiEventTypes: readonly AiEvent['type'][] = [
  'text', 'step', 'ask', 'askClosed', 'note', 'works', 'notSent', 'unheld', 'openTab', 'closeTab', 'setup', 'done'
];

export const aiMaxPromptLength = 20000;
