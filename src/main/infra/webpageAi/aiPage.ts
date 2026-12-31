/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export type CdpParams = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CdpResult = any;

/** A tab or popup the AI works in. */
export interface AiPage {
  guest: Electron.WebContents;
  /** The tab the user was looking at: the AI may not close it, or leave what the user typed there. */
  isUsers: boolean;
  targetId: string;
  /** The page that opened it. */
  opener?: AiPage;
  /** The sessions the SDK opened on the page. */
  sessions: Set<string>;
  /** The cross-site frames of the page that CDP attached to: their target and session. */
  children: Map<string, string>;
}

/** Opens and closes tabs in the widget. A new tab shows an empty page. */
export interface TabHost {
  openTab: () => Promise<Electron.WebContents>;
  closeTab: (guest: Electron.WebContents) => Promise<void>;
}

/** Where a mouse or key command really goes. */
export interface InputPlace {
  /** The session of the frame of another site that gets it. Electron sends input to the page around such a frame only. */
  sessionId?: string;
  /** How far that frame is from the corner of the page. */
  x?: number;
  y?: number;
  /** To call right before the mouse or a key goes to the page: it throws when something else is there by now. */
  isStillThere?: () => Promise<void>;
}

/** Stands between the SDK and a page: see `createGate`. */
export interface PageGate {
  attach: (page: AiPage) => Promise<void>;
  /** Waits until what the AI did last on a page can send nothing any more. False: the AI came back meanwhile. */
  waitUntilFree: (page: AiPage) => Promise<boolean>;
  /** Takes the gate off a page and leaves the page as it was. */
  takeOff: (page: AiPage) => Promise<void>;
  /** What the page does now may come from the AI. */
  isActing: (page: AiPage) => boolean;
  /** Returns true for an event that the SDK must not see. */
  onEvent: (page: AiPage, method: string, params: CdpParams, sessionId?: string) => boolean;
  /** The user pressed the mouse or a key on the page. */
  usedByUser: (page: AiPage) => void;
  /** Runs a command, or throws when it may not run. */
  around: (
    page: AiPage, method: string, params: CdpParams, sessionId: string | undefined, run: (place?: InputPlace) => Promise<CdpResult>
  ) => Promise<CdpResult>;
  /** A password, card or one-time code field, whose value the AI must not see. */
  isSecret: (page: AiPage, sessionId: string | undefined, frameId: string, backendNodeId: number) => Promise<boolean>;
}
