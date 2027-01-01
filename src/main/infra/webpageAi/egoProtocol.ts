/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** A call that a script makes on the task space or a page. `handle` 0: a function of the space itself (`useTaskSpace`). */
export interface ScriptCall {
  id: number;
  handle: number;
  method: string;
  args: unknown[];
}

export interface EgoError {
  message: string;
  code?: string;
}

/** main → the worker that runs the ego-browser SDK. */
export type ToEgoWorker =
  | { type: 'event'; json: string }
  | { type: 'sendError'; message: string; code: string }
  | { type: 'answer'; id: number; value?: unknown; error?: EgoError }
  | { type: 'createSpace'; id: number; name: string }
  | { type: 'call'; call: ScriptCall }
  | { type: 'startRound' }
  /** Stops or goes on with the clock of the SDK, for the time the user takes. */
  | { type: 'clock'; runs: boolean }
  | { type: 'endRound'; id: number; failed: boolean };

/** The worker → main. `browser`: a function of the browser part that ego lite builds in. */
export type FromEgoWorker =
  | { type: 'browser'; id: number; method: string; args: unknown[] }
  | { type: 'send'; json: string }
  | { type: 'called'; id: number; value?: unknown; error?: string; image?: string }
  | { type: 'roundEnded'; id: number; text: string };

/** The functions of ego-browser that a script may call. Everything else is off. */
export const spaceStarters = ['useTaskSpace', 'listTaskSpaces'] as const;
export const taskMethods = ['page', 'userPage', 'pages', 'tabs', 'newPage'] as const;
export const pageMethods = [
  'url', 'title', 'info', 'snapshot', 'screenshot', 'goto', 'reload', 'waitForURL', 'waitForEvent', 'waitForSelector', 'waitForLoadState', 'waitForFunction',
  'waitForTimeout', 'click', 'dblclick', 'hover', 'dragAndDrop', 'fill', 'selectOption', 'focus', 'press', 'close', 'acceptDialog', 'dismissDialog',
  'evaluate', 'fetch', 'mouse.click', 'mouse.move', 'mouse.down', 'mouse.up', 'mouse.wheel', 'keyboard.down', 'keyboard.up', 'keyboard.press', 'keyboard.type',
  'keyboard.insertText'
] as const;
const filesAreForUser = 'Files are chosen by the user here. Stop, and ask the user to attach the file in the tab.';
/** What is off, with the reason the AI reads. */
export const offMethods: Readonly<Record<string, string>> = {
  cdp: 'cdp() is not available here. Use the Page methods.',
  setInputFiles: filesAreForUser,
  waitForFileChooser: filesAreForUser,
  'keyboard.paste': 'keyboard.paste() is not available here, because it uses the clipboard of the user. Use keyboard.insertText().',
  finish: 'The space stays open here. Just answer the user.',
  handOff: 'Stop here, and tell the user what to do in the tab.',
  waitForControl: 'Stop here, and tell the user what to do in the tab.'
};
