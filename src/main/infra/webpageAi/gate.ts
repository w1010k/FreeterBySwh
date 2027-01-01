/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { addsLine, classifyAction } from '@/application/webpageAi/actionRules';
import { ElementFacts, GateAction, noElement, ScreenOutcome, Surroundings } from '@/application/webpageAi/elementFacts';
import { ActionInProgress, ageOf, createOutgoingJudge, createSuspicion, OutgoingJudge } from '@/application/webpageAi/outgoingJudge';
import { addressRisk, staysOn } from '@/application/webpageAi/linkRules';
import { getDoesSomething, marksRead, Outgoing, OutgoingMessage, saysIrreversible } from '@/application/webpageAi/outgoingRules';
import { pageFactsScript } from '@/application/webpageAi/pageFacts';
import { onlyMoved } from '@/application/webpageAi/screenOutcome';
import { AiPage, CdpParams, CdpResult, InputPlace, PageGate } from '@/infra/webpageAi/aiPage';
import { countUnholdable, guardNatives } from '@/infra/webpageAi/nativeGuard';
import { answerHookExpression, armHookExpression, dropHookExpression, HookNews, pageHook, removeHookExpression } from '@/infra/webpageAi/pageHook';
import { readFrame } from '@/infra/utils/readFrame';
import { RequestHolder } from '@/infra/webpageAi/requestHolder';
import { within } from '@/infra/webpageAi/within';
import { AiAsk, AiAskField } from '@common/base/webpageAi';
import { webContents } from 'electron';
import { randomBytes } from 'node:crypto';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
/** What is held within this time is asked about with one card. */
const batchMs = 120;
/** A page that hangs answers nothing. */
const answerTimeoutMs = 2000;
const leaveCheckMs = 50;
const settleMaxMs = 1500;
const maxShownData = 2000;
/** Then it is left to the user: a list that never stands still would ask without end. */
const maxAsksForOneAction = 3;
/** When to look whether Enter added a line. */
const lineLooksMs = [0, 30, 60, 90];
/** A page that sends something and waits for the answer shows no new line, and may stand still until then. */
const maxLookingMs = 600;
const evaluateTimeoutMs = 5000;
const frameTimeoutMs = 1500;
const frameRetryMs = 300;
const worldName = 'acedeck-gate';
/** Said also of a worker that did not crash. */
const restarted = 'Inspector.targetReloadedAfterCrash';
const refused = 'The user refused this action. Stop here and report to the user; do not try another way.';
const stopped = 'Stopped by the user.';
const leavesDraft = 'The user has typed something on this page that is not sent yet, and it would be lost. The page is still there. Open the other page with task.newPage().';

const autoAttach = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{}] };
const randomName = () => `_${randomBytes(6).toString('hex')}`;

type Question = Omit<AiAsk, 'id'>;
type Run = Parameters<PageGate['around']>[4];

interface World {
  /** The CDP session its frame is in. */
  sessionId: string | undefined;
  contextId: number;
  api: string;
}

interface Frame { id: string; loaderId: string }
interface FrameTree { frame: Frame; childFrames?: FrameTree[] }

interface ElementRef {
  world: World;
  objectId: string;
  /** The corner of the frame of another site it is in. */
  x?: number;
  y?: number;
}

/** The element an action is about, read from the page itself. */
interface Target {
  element: ElementRef | null;
  facts: ElementFacts;
  typed: string[];
  read: () => Promise<ElementFacts>;
  around: () => Promise<Surroundings>;
  watch: () => Promise<void>;
  outcome: () => Promise<ScreenOutcome | null>;
}

interface Held {
  page: AiPage;
  /** Where it comes from. */
  from: string;
  message: OutgoingMessage;
  out: Outgoing;
  answer: (ok: boolean) => void;
  /** It is the way to another page. */
  opensPage?: boolean;
}

/** What else is known of something that wants to leave. */
interface Judging {
  /** Where it comes from, when that is not the last action on its page. */
  cause?: { action: Action | null; usedAt: number } | null;
  opensPage?: boolean;
  /** Its name says for sure that it cannot be undone (`saysIrreversible`), whatever the action is taken for. */
  isSure?: boolean;
}

interface Action extends ActionInProgress {
  page: AiPage;
  target: Target;
  name: string;
  how: AiAsk['how'];
  /** What is around it, for the questions about it. */
  about: readonly AiAskField[];
  /** What the user saw in the question about it. Null: there was none. */
  shown: Shown | null;
  /** Whether it was only a new line is still being looked at. What leaves the page until then waits for that. */
  looking?: Promise<unknown>;
  epoch: number;
  held: Held[];
  /** The kinds of messages from it that the user refused: a page that tries again and again is not asked about again. */
  refused: Set<string>;
  /** How many questions about it are open. */
  openAsks: number;
  timer?: ReturnType<typeof setTimeout>;
  look?: Promise<boolean>;
}

interface Shown {
  print: string;
  /** The item of a list the target is in: the same button may stand in another one by now. */
  item: string;
}

interface Visit {
  /** Without the `#` and the scheme: the browser may turn http into https. */
  address: string;
  /** What is held on the way comes from this, not from what the AI did on the page before. */
  action: Action;
  /** The user allowed it. `address`: this one only. `way`: the user saw that it does something, so also where it leads on to. */
  allows: 'nothing' | 'address' | 'way';
  /** The request that goes there. It keeps its id where it is redirected. */
  requestId?: number;
}

interface AttachedTarget {
  sessionId: string;
  targetInfo: { type: string; url: string };
  waitingForDebugger: boolean;
}

/** What the gate keeps for a page. */
interface PageState {
  /** The last action of the AI here, while what leaves the page may still come from it. */
  action: Action | null;
  /** The last one that was more than typing: what it does may come only after the AI typed something. */
  lastDeed: Action | null;
  /** No document of its own was opened yet: what it sends comes from the page that opened it. */
  isNew: boolean;
  /** Drops what is still being judged. */
  undecided: Set<(ok: boolean) => void>;
  judge: OutgoingJudge;
  /** For what leaves other tabs and shared workers of the same site: they have habits of their own. */
  others: OutgoingJudge;
  origin: string;
  worlds: Map<string, World>;
  workers: Set<string>;
  /** The site of each of them that other tabs use as well. */
  sharedWorkers: Map<string, string>;
  /** How often each worker started again. The new one counts its messages from 1 again, so no answer about the one before may reach it. */
  restarts: Map<string, number>;
  frames: Map<string, Promise<void>>;
  /** Where the scripts of each frame run, so the hook of every one can be reached. */
  contexts: Map<string, { contextId: number; sessionId?: string }>;
  /** Calls of the engine's own functions, by the session that stands still for them. */
  captured: Map<string, { message: OutgoingMessage; id: number; contextId?: number }>;
  /** The AI is done here. It may come back before the page is free. */
  isLeaving: boolean;
  /** The AI did something there. */
  isArmed: boolean;
  /** Some connection of the page cannot be held at all. */
  isLeaky: boolean;
  /** What the user had typed there when the AI came. */
  drafts: readonly string[];
  /** The drafts that were there right before the AI's last action. */
  draftsNow: readonly string[];
  /** What the hook held lately: a message of a socket that is not here got past it. */
  seen: Set<string>;
  sockets: Map<string, { isLeaky: boolean }>;
  dialog?: { type: string; message: string };
  /** The way of the AI to an address it opens itself, until another action of the AI. */
  visit: Visit | null;
  /**
   * The document that the AI opened, by an action or an address, or where that one went on to by itself: what it does by itself
   * right then is still the AI's. The time counts from the first one, or pages that lead on and on would never be let go.
   */
  opened: { action: Action; isAllowed: boolean } | null;
  /** When the AI last did anything here: also a move of the mouse, or an answer to a box of the page. */
  actedAt: number;
  /** What the AI did last when the way to another page began, if that may come from it. Undefined: no way began yet. */
  way?: Action | null;
  /** Counts the ways to another page: one that is refused may have given way to another. */
  ways: number;
  isPressBlocked: boolean;
  /** What the AI pressed last, and where: what it drags. */
  pressed: { target: Target; x: number; y: number } | null;
  /** Where the last mouse press and the last key went: the release goes there too. */
  mousePlace: InputPlace;
  keyPlace: InputPlace;
  stopListening: () => void;
  /** The user did something on the page: what it sends then is not the page's own. */
  usedAt: number;
}

const maxSeen = 5000;
const useLastsMs = 10_000;
/** How long after an action something that leaves may come from it. */
const effectLastsMs = 10_000;
const farAway = 100_000;
const minDragPx = 8;
const approvalLastsMs = 30_000;
/** The functions of the SDK that change a field from inside the page, where no key or mouse event passes the gate. */
export const changesField = /^function (selectOptionsForAction|fillPreparation)\(/;
export const movesFocus = /^function focusElementForAction\(/;
const bodyOf = (uploadData: Electron.UploadData[] = []) => (
  uploadData.map(({ bytes, file }) => (bytes ? bytes.toString('utf8') : file ? '[file]' : '')).join('')
);
type HttpRequest = Pick<Electron.OnBeforeRequestListenerDetails, 'id' | 'method' | 'url' | 'resourceType'>;
const onlyReads = ({ method = 'GET' }: HttpRequest) => /^(GET|HEAD|OPTIONS)$/i.test(method);
/** A request that by its method only reads, but whose address says that it does something. */
const mayChange = ({ method = 'GET', url, resourceType }: HttpRequest) => (
  /^GET$/i.test(method) && /^https?:/.test(url) && getDoesSomething(url, /Frame$/.test(resourceType))
);
/** Before the request of a way to another page is cancelled: cancelled alone, it leaves an error page in place of this one. */
const stopLeaving = (guest: Electron.WebContents): void => {
  if (!guest.isDestroyed()) {
    guest.stop();
  }
};
const seenKey = (data: string) => data.slice(0, 200);

const addressOf = (url: string) => url.split('#')[0].replace(/^https?:/, '');
function originOf(url: string): string {
  return URL.canParse(url) ? new URL(url).origin : '';
}

const noSurroundings: Surroundings = { text: '', isItem: false, file: '' };
/**
 * Times that a page counts on by itself. Not a length, such as "30 minutes".
 */
const passingTime = /방금( 전)?|\d+ ?(초|분|시간) ?전(?![가-힣])|남은 시간[\s:]*(\d+ ?(시간|분|초) ?)+|(\d+ ?(시간|분|초) ?)+남음|just now|\d+ ?(s|m|h|secs?|mins?|hrs?|seconds?|minutes?|hours?) ago\b/gi;
const printOfText = (text: string) => text.replace(passingTime, '');
const itemPrintOf = ({ text, isItem }: Surroundings) => (isItem ? printOfText(text) : '');

function describeKey({ key = '', modifiers = 0 }: { key?: string; modifiers?: number }): string {
  return (modifiers & 2 ? 'Control+' : '') + (modifiers & 4 ? 'Meta+' : '') + (modifiers & 1 ? 'Alt+' : '')
    + (modifiers & 8 && key === 'Enter' ? 'Shift+' : '') + (key === ' ' ? 'Space' : key);
}

interface Deps {
  requests: RequestHolder;
  /** Asks the user. False when the user refuses, or stops the work. */
  confirm: (question: Question) => Promise<boolean>;
  /** Tells the user about something that was let go, e.g. that a conversation is marked as read. */
  note: (text: string) => void;
  /** A message was refused after the page thought it had sent it. `isUnopened`: it was the address of a new window, which stays empty. */
  onRefusedAfterwards: (page: AiPage, isUnopened: boolean) => void;
  /** Something could not be held, so it was cut off (`stopped`), or it left before anybody could ask (`left`). */
  onUnheld: (what: 'stopped' | 'left', page: AiPage, content: string) => void;
}

/**
 * Stands under the ego-browser SDK, so every way it has to act on a page comes by here. It reads what the action does from the
 * page itself, holds what leaves the page after it, and asks the user about all that cannot be undone or that it does not
 * understand. There is no way to turn the asking off.
 */
export function createGate({ requests, confirm, note, onRefusedAfterwards, onUnheld }: Deps) {
  const tell = randomName();
  const control = randomName();
  const hook = pageHook(tell, control);
  const armed = armHookExpression(control);
  const states = new Map<AiPage, PageState>();
  const knownOrigins = new Set<string>();
  const suspicion = createSuspicion();
  let isRefused = false;
  let isStopped = false;
  let epoch = 0;
  let undecided = 0;
  let asking = 0;
  let askedMs = 0;
  let askingSince = 0;
  /** The AI has read no page yet, so an address it opens can carry nothing away. */
  let isFresh = true;
  /** What the AI has to know about its last script, besides the result. */
  let news: string[] = [];
  /** When the user last pressed something in each tab. A tab that is not here was opened later: by the user. */
  const usedAtById = new Map<number, number>();
  /** The workers that tabs share, by target id: where they come from, and the page of the AI that the gate reaches them through. */
  const sharedTargets = new Map<string, { origin: string; page?: AiPage }>();
  const usedListeners = new Map<Electron.WebContents, () => void>();
  /** What each tab was known to send by itself when the AI left it. It counts as long as the same document is there. */
  const habitsOf = new WeakMap<Electron.WebContents, Pick<PageState, 'judge' | 'others'> & { documentId: string }>();

  const stateOf = (page: AiPage): PageState => {
    const state = states.get(page);
    if (!state) {
      throw new Error('The page is gone');
    }
    return state;
  };
  const send = (page: AiPage, method: string, params: CdpParams = {}, sessionId?: string): Promise<CdpResult> => (
    page.guest.debugger.sendCommand(method, params, sessionId)
  );
  const trySend = async (page: AiPage, method: string, params: CdpParams = {}, sessionId?: string): Promise<CdpResult> => {
    try {
      return await send(page, method, params, sessionId);
    } catch {
      return undefined;
    }
  };
  const check = () => {
    if (isStopped) {
      throw new Error(stopped);
    }
    if (isRefused) {
      throw new Error(refused);
    }
  };

  const ask = async (question: Question, action: Action | null): Promise<boolean> => {
    const asked = action?.epoch ?? epoch;
    const start = Date.now();
    askingSince = asking === 0 ? start : askingSince;
    asking++;
    if (action) {
      action.askedSince ??= start;
      action.openAsks++;
    }
    try {
      const isAllowed = await confirm(question);
      if (action) {
        action.approvedUntil = isAllowed ? Date.now() + approvalLastsMs : 0;
      }
      if (!isAllowed && asked === epoch) {
        isRefused = true;
      }
      return isAllowed;
    } finally {
      asking--;
      askedMs += asking === 0 ? Date.now() - askingSince : 0;
      if (action && --action.openAsks === 0) {
        action.askedMs = (action.askedMs ?? 0) + Date.now() - (action.askedSince ?? start);
        action.askedSince = undefined;
      }
    }
  };

  /** Waits until nothing that left the page is still to be judged. */
  const settled = async (): Promise<void> => {
    const start = Date.now();
    for (let quiet = 0; quiet < 2;) {
      await sleep(40);
      quiet = undecided > 0 || asking > 0 ? 0 : quiet + 1;
      if (asking === 0 && Date.now() - start > settleMaxMs) {
        return;
      }
    }
  };

  /** The frames of a session, the main one first. */
  const framesOf = async (page: AiPage, sessionId: string | undefined): Promise<Frame[]> => {
    const { frameTree } = await send(page, 'Page.getFrameTree', {}, sessionId) as { frameTree: FrameTree };
    const flatten = ({ frame, childFrames = [] }: FrameTree): Frame[] => [frame, ...childFrames.flatMap(flatten)];
    return flatten(frameTree);
  };
  const documentIdOf = async (page: AiPage): Promise<string> => (await framesOf(page, undefined))[0].loaderId;
  const worldOf = async (page: AiPage, sessionId: string | undefined, frameId?: string): Promise<World> => {
    const { worlds } = stateOf(page);
    const frames = await framesOf(page, sessionId);
    const frame = frames.find(({ id }) => id === frameId) ?? frames[0];
    const key = `${frame.id} ${frame.loaderId}`;
    const known = worlds.get(key);
    if (known) {
      return known;
    }
    const { executionContextId: contextId } = await send(page, 'Page.createIsolatedWorld', { frameId: frame.id, worldName }, sessionId);
    const { result } = await send(page, 'Runtime.evaluate', { expression: pageFactsScript, contextId }, sessionId);
    const made = { sessionId, contextId, api: result.objectId };
    worlds.set(key, made);
    return made;
  };

  /** Calls a function of the facts script (`pageFactsScript`) on elements of its world. */
  const callFacts = async (page: AiPage, { api, sessionId }: World, method: string, ...objectIds: string[]) => {
    const { result, exceptionDetails } = await send(page, 'Runtime.callFunctionOn', {
      objectId: api, functionDeclaration: `function (...elements) { return this.${method}(...elements); }`,
      arguments: objectIds.map(objectId => ({ objectId })), returnByValue: true
    }, sessionId);
    if (exceptionDetails) {
      throw new Error('The element cannot be read');
    }
    return result.value;
  };
  const targetOf = async (page: AiPage, element: ElementRef): Promise<Target> => {
    const { world, objectId } = element;
    const read = (): Promise<ElementFacts> => callFacts(page, world, 'facts', objectId);
    return {
      element,
      facts: await read(),
      typed: await callFacts(page, world, 'typed'),
      read,
      around: () => callFacts(page, world, 'around', objectId).catch(() => noSurroundings),
      watch: () => callFacts(page, world, 'watch', objectId).then(() => undefined, () => undefined),
      outcome: () => callFacts(page, world, 'outcome')
    };
  };
  /** For what CSS draws (`::before`, `::after`) CDP gives a `CSSPseudoElement`. The element it belongs to is read instead. */
  const elementOfNode = async (page: AiPage, world: World, backendNodeId: number): Promise<ElementRef> => {
    const { object } = await send(page, 'DOM.resolveNode', { backendNodeId, executionContextId: world.contextId }, world.sessionId);
    if (object.className !== 'CSSPseudoElement') {
      return { world, objectId: object.objectId };
    }
    const { result } = await send(page, 'Runtime.callFunctionOn', {
      objectId: object.objectId, functionDeclaration: 'function () { return this.element; }'
    }, world.sessionId);
    if (!result?.objectId) {
      throw new Error('The element cannot be read');
    }
    return { world, objectId: result.objectId };
  };
  /**
   * The world inside an <iframe> of another site, whose page is out of reach from the page around it. Null for anything
   * else. The card fields of a payment are often in such a frame.
   */
  const worldInside = async (page: AiPage, { world: { sessionId }, objectId }: ElementRef): Promise<World | null> => {
    const { node: { frameId } } = await send(page, 'DOM.describeNode', { objectId }, sessionId);
    if (!frameId) {
      return null;
    }
    const child = page.children.get(frameId);
    if (child) {
      return worldOf(page, child);
    }
    return (await framesOf(page, sessionId)).some(({ id }) => id === frameId) ? worldOf(page, sessionId, frameId) : null;
  };
  /** `x` and `y` count from the corner of the window. CDP counts from the start of the document. */
  const elementAt = async (page: AiPage, sessionId: string | undefined, x: number, y: number): Promise<ElementRef | null> => {
    const { cssLayoutViewport: { pageX, pageY } } = await send(page, 'Page.getLayoutMetrics', {}, sessionId);
    const at = { x: Math.round(x + pageX), y: Math.round(y + pageY), includeUserAgentShadowDOM: false };
    const node = await trySend(page, 'DOM.getNodeForLocation', at, sessionId);
    if (!node) {
      return null;
    }
    const element = await elementOfNode(page, await worldOf(page, sessionId, node.frameId), node.backendNodeId);
    const inside = await worldInside(page, element);
    if (!inside?.sessionId || inside.sessionId === sessionId) {
      return element;
    }
    const { model: { content: [left, top] } } = await send(page, 'DOM.getBoxModel', { objectId: element.objectId }, sessionId);
    const found = await elementAt(page, inside.sessionId, x - left, y - top);
    return found && { ...found, x: left + (found.x ?? 0), y: top + (found.y ?? 0) };
  };
  /** `objectId`: from the world of the page, where the SDK works. */
  const elementOfObject = async (page: AiPage, sessionId: string | undefined, objectId: string): Promise<ElementRef> => {
    const { node: { backendNodeId } } = await send(page, 'DOM.describeNode', { objectId }, sessionId);
    for (const { id } of await framesOf(page, sessionId)) {
      const found = await elementOfNode(page, await worldOf(page, sessionId, id), backendNodeId).catch(() => null);
      if (found) {
        return found;
      }
    }
    throw new Error('The element cannot be read');
  };
  const focusedIn = async (page: AiPage, world: World): Promise<ElementRef> => {
    const { result } = await send(page, 'Runtime.evaluate', {
      expression: `(() => {
        let e = document.activeElement;
        for (;;) {
          const inner = e?.shadowRoot?.activeElement ?? (e?.tagName === 'IFRAME' ? e.contentDocument?.activeElement : null);
          if (!inner) { return e || document.body; }
          e = inner;
        }
      })()`,
      contextId: world.contextId
    }, world.sessionId);
    const element = { world, objectId: result.objectId };
    const inside = await worldInside(page, element);
    return inside && inside !== world ? focusedIn(page, inside) : element;
  };
  const focusedElement = async (page: AiPage, sessionId: string | undefined): Promise<ElementRef> => focusedIn(page, await worldOf(page, sessionId));
  /** The frame may have moved too. */
  const isInSameFrame = (a: ElementRef, b: ElementRef) => (
    a.world === b.world && Math.abs((a.x ?? 0) - (b.x ?? 0)) < 1 && Math.abs((a.y ?? 0) - (b.y ?? 0)) < 1
  );
  const placeOf = (element: ElementRef | null): InputPlace => ({ sessionId: element?.world.sessionId, x: element?.x, y: element?.y });

  const fieldsOf = ({ form, context }: ElementFacts) => (form && form.fields.length > 0 ? form.fields : context);
  const printOf = ({ url, name, text, form, context, dialogText }: ElementFacts) => JSON.stringify([url, name, text, form, context, dialogText]);

  const readDrafts = async (page: AiPage): Promise<readonly string[]> => callFacts(page, await worldOf(page, undefined), 'drafts');
  const rememberDrafts = async (page: AiPage, state: PageState): Promise<void> => {
    state.drafts = page.isUsers ? await readDrafts(page).catch(() => state.drafts) : [];
    state.draftsNow = state.drafts;
  };
  /** The user's text that would be lost if the page went away now. */
  const draftsAtRisk = ({ drafts, draftsNow }: PageState) => drafts.filter(text => draftsNow.some(now => now.includes(text)));

  const armNewFrames = (page: AiPage, sessionId?: string) => trySend(page, 'Page.addScriptToEvaluateOnNewDocument', { source: armed }, sessionId);
  /** Calls the hook everywhere in the page. */
  const tellHooks = (page: AiPage, { contexts, workers }: PageState, expression: string): Promise<unknown> => Promise.all([
    ...[...contexts.values()].map(({ contextId, sessionId }) => trySend(page, 'Runtime.evaluate', { expression, contextId }, sessionId)),
    ...[...workers].map(sessionId => trySend(page, 'Runtime.evaluate', { expression }, sessionId))
  ]);
  /** From the first action of the AI on. The frames that the page makes later are told by a script of their own. */
  const arm = async (page: AiPage, state: PageState): Promise<void> => {
    if (!state.isArmed) {
      state.isArmed = true;
      await Promise.all([tellHooks(page, state, armed), ...[undefined, ...state.frames.keys()].map(sessionId => armNewFrames(page, sessionId))]);
    }
  };

  /** The user's own presses in the tabs of a session. */
  const followUse = (session: Electron.Session) => {
    webContents.getAllWebContents().filter(tab => tab.session === session && !usedListeners.has(tab)).forEach(tab => {
      const { id } = tab;
      const onInput = (_event: Electron.Event, { type }: Electron.InputEvent) => {
        if (/^(mouseDown|rawKeyDown|keyDown)$/.test(type)) {
          usedAtById.set(id, Date.now());
        }
      };
      const stop = () => {
        tab.off('input-event', onInput);
        tab.off('destroyed', stop);
        usedListeners.delete(tab);
        usedAtById.delete(id);
      };
      usedAtById.set(id, 0);
      usedListeners.set(tab, stop);
      tab.on('input-event', onInput);
      tab.once('destroyed', stop);
    });
  };

  const aboutOf = (page: AiPage, { text, file }: Surroundings): AiAskField[] => [
    { label: 'Text around it', value: text, kind: 'long' }, { label: 'Its picture', value: file, kind: 'text' },
    { label: 'Page title', value: page.guest.getTitle(), kind: 'text' }
  ].filter(({ value }) => value !== '');
  const hasChanged = (shown: Shown, facts: ElementFacts, surroundings: Surroundings): boolean => (
    printOf(facts) !== shown.print || itemPrintOf(surroundings) !== shown.item
  );

  /** Lets an action pass, asks about it first, or throws. `more`: what else to tell the user about it. */
  const passAction = async (page: AiPage, gateAction: GateAction, target: Target, more: readonly AiAskField[] = []): Promise<Action> => {
    const state = stateOf(page);
    const isAskedAbout = (state.action && state.action.verdict.cls !== 'typing') || (state.opened?.action.held.length ?? 0) > 0;
    if (isAskedAbout && undecided > 0) {
      await settled();
      check();
    }
    let { facts } = target;
    let verdict = classifyAction(gateAction, facts);
    const isLeaky = state.isLeaky || [...state.sockets.values()].some(socket => socket.isLeaky);
    if (isLeaky && verdict.cls === 'unknown') {
      verdict = { ...verdict, cls: 'ask', why: 'What this page sends cannot be held' };
    }
    if (verdict.cls === 'refuse') {
      throw new Error(`Not allowed here: ${verdict.why}. Ask the user to do it in the tab, then continue.`);
    }
    followUse(page.guest.session);
    await target.watch();
    let surroundings = verdict.cls === 'typing' ? noSurroundings : await target.around();
    const typedBefore = state.action?.verdict.cls === 'typing' ? state.action.typed : [];
    const now = Date.now();
    const action: Action = {
      page, target, verdict, epoch, startedAt: now, approvedUntil: 0, shown: null, held: [], refused: new Set(), openAsks: 0, afterSuspect: false,
      typed: [...new Set([...target.typed, ...typedBefore])], name: (!facts.picks && facts.text) || facts.name || facts.ariaLabel,
      how: gateAction.kind === 'drop' ? 'drop' : /^(\w+\+)*Enter$/.test(gateAction.key ?? '') ? 'enter' : 'press', about: [...more, ...aboutOf(page, surroundings)]
    };
    if (verdict.cls === 'ask') {
      for (let i = 1; ; i++) {
        const shown: Shown = { print: printOf(facts), item: itemPrintOf(surroundings) };
        action.shown = shown;
        action.about = [...more, ...aboutOf(page, surroundings)];
        const isAllowed = await ask({
          kind: 'action', how: action.how, about: action.about, reason: verdict.why, target: action.name, page: facts.url, dialog: facts.dialogText, fields: fieldsOf(facts), sends: [], changed: i > 1
        }, action);
        if (!isAllowed) {
          throw new Error(isStopped ? stopped : refused);
        }
        [facts, surroundings] = await Promise.all([target.read(), target.around()]);
        if (!hasChanged(shown, facts, surroundings)) {
          break;
        }
        action.approvedUntil = 0;
        if (i === maxAsksForOneAction) {
          throw new Error('What the user is asked about keeps changing on the page, so nothing was done. Tell the user to do this step in the tab.');
        }
      }
    }
    action.startedAt = Date.now();
    action.askedMs = 0;
    state.actedAt = action.startedAt;
    action.afterSuspect = suspicion.start(verdict.mayAddLine ? { ...verdict, suspect: false } : verdict, action.startedAt);
    state.action = action;
    state.lastDeed = verdict.cls === 'typing' ? state.lastDeed : action;
    state.visit = null;
    await arm(page, state);
    if (page.isUsers) {
      state.draftsNow = await readDrafts(page).catch(() => state.draftsNow);
    }
    return action;
  };

  const touchOn = (page: AiPage): Action => {
    const facts = { ...noElement, url: page.guest.getURL() };
    const target: Target = {
      element: null, facts, typed: [], read: async () => facts, around: async () => noSurroundings, watch: async () => undefined, outcome: async () => null
    };
    return {
      page, target, verdict: classifyAction({ kind: 'touch' }, facts), epoch, startedAt: Date.now(), approvedUntil: 0, shown: null,
      held: [], refused: new Set(), openAsks: 0, afterSuspect: false, typed: [], name: '', how: 'press', about: []
    };
  };
  /** It was no more than the mouse or the focus that moved (`touch`). */
  const isTouch = (state: PageState, action: Action | null): boolean => !!action && action === state.action && action !== state.lastDeed && action.verdict.cls !== 'typing';
  /** The mouse or the focus moves: pages rarely do something then, so it is looked at only when no other action is. */
  const touch = (page: AiPage) => {
    const state = stateOf(page);
    state.action ??= touchOn(page);
    state.actedAt = Date.now();
  };

  /** What a new page sends before it shows a document of its own (a form sent to a new window) comes from the action that opened it. */
  const actionOf = (page: AiPage): Action | null => {
    const state = states.get(page);
    const action = state?.action ?? (state?.isNew && page.opener ? states.get(page.opener)?.action : null) ?? null;
    return action && state && state.usedAt >= action.startedAt ? null : action;
  };
  /** Two windows, one of which opened the other: they can tell each other what to do. */
  const areTied = (a: Electron.WebContents, b: Electron.WebContents): boolean => [[a, b], [b, a]].some(([opened, by]) => (
    readFrame(() => !!opened.opener && webContents.fromFrame(opened.opener) === by) ?? false
  ));
  /** The last action that something leaving a page may come from, there or in a window tied to it. */
  const causeOf = (page: AiPage): Action | null => {
    const usedAt = states.get(page)?.usedAt ?? 0;
    const tied = [...states].filter(([{ guest }]) => guest !== page.guest && !guest.isDestroyed() && !page.guest.isDestroyed() && areTied(page.guest, guest));
    return tied.map(([, { action }]) => action).filter(action => !!action && action.startedAt > usedAt)
      .reduce((last, action) => (last && action && last.startedAt >= action.startedAt ? last : action), actionOf(page));
  };
  const usedAtOf = (id: number): number => usedAtById.get(id) ?? Infinity;
  /**
   * When the user last pressed something on a site: in the pages of the AI, and in other tabs. The AI presses in its own pages
   * too, so those tell it themselves.
   */
  const usedOnSite = (origin: string): { own: number; elsewhere: number } => {
    const pages = [...states].filter(([, state]) => state.origin === origin);
    const own = new Set([...states.keys()].map(({ guest }) => guest));
    const sessions = new Set(pages.map(([{ guest }]) => guest.session));
    const others = webContents.getAllWebContents().filter(tab => !own.has(tab) && sessions.has(tab.session) && originOf(tab.getURL()) === origin);
    return { own: Math.max(0, ...pages.map(([, { usedAt }]) => usedAt)), elsewhere: Math.max(0, ...others.map(({ id }) => usedAtOf(id))) };
  };
  /** What another tab sends may still come from what the user did there a moment before the action, such as a save that waits for a pause. */
  const isUsersElsewhere = (usedAt: number, action: Action): boolean => usedAt >= action.startedAt - useLastsMs;
  /**
   * The last action that something leaving a worker of a site may come from. The worker does not say which tab it works for, so
   * once the user pressed something on the site it is taken for the user's.
   */
  const causeOfShared = (origin: string): { action: Action | null; usedAt: number } => {
    const { own, elsewhere } = usedOnSite(origin);
    const action = [...states.values()].filter(state => state.origin === origin)
      .reduce<Action | null>((last, state) => (state.action && state.action.startedAt >= (last?.startedAt ?? 0) ? state.action : last), null);
    return { action: action && own < action.startedAt && !isUsersElsewhere(elsewhere, action) ? action : null, usedAt: Math.max(own, elsewhere) };
  };
  /**
   * The document of the AI, while the user has not touched it and it is new. When the user allowed the way to it, where
   * it goes on to by itself is not asked about again.
   */
  const openedBy = ({ opened, usedAt }: PageState): PageState['opened'] => (
    opened && usedAt < opened.action.startedAt && ageOf(opened.action, Date.now()) < effectLastsMs ? opened : null
  );
  /**
   * Whether something of the AI still waits for an answer there, or what it did last may still send something: not once the user
   * goes on there. Once a document opens, only `opened` knows that the AI did it, and an allowed one is not asked about.
   */
  const mayStillSend = (page: AiPage): boolean => {
    const state = states.get(page);
    if (state && (state.undecided.size > 0 || (state.action?.held.length ?? 0) > 0)) {
      return true;
    }
    if (state && openedBy(state)?.isAllowed === false) {
      return true;
    }
    const now = Date.now();
    return [causeOf(page), state?.lastDeed, state?.visit?.action].some(action => (
      !!action && action.verdict.cls !== 'typing' && action.startedAt > (state?.usedAt ?? 0) && ageOf(action, now) < effectLastsMs && now >= action.approvedUntil
    ));
  };

  /** The document has a new line, and its text as before. */
  const hasNewLine = async (page: AiPage, world: World): Promise<boolean> => {
    for (const ms of lineLooksMs) {
      await sleep(ms);
      if (await callFacts(page, world, 'hasNewLine').catch(() => false)) {
        return true;
      }
    }
    return false;
  };

  /**
   * Presses at a place or on what has the focus. The page may have moved while the user was asked or was typing: what was judged
   * has to be what gets the press, with the values the user saw.
   */
  const press = async (page: AiPage, gateAction: GateAction, target: Target, find: () => Promise<ElementRef | null>, run: Run): Promise<CdpResult> => {
    const state = stateOf(page);
    const { action: before, lastDeed } = state;
    const action = await passAction(page, gateAction, target);
    const { shown } = action;
    const isStillThere = async () => {
      check();
      const { element, read, around } = target;
      const now = await find();
      const isSame = element && now && isInSameFrame(element, now) && await callFacts(page, element.world, 'same', element.objectId, now.objectId);
      if (!isSame || (shown && hasChanged(shown, await read(), await around()))) {
        state.action = state.action === action ? before : state.action;
        state.lastDeed = state.lastDeed === action ? lastDeed : state.lastDeed;
        throw new Error('The page changed, so something else is at this place now. Nothing was pressed. Look at the page again, then retry.');
      }
      check();
    };
    const place = { ...placeOf(target.element), isStillThere };
    if (!action.verdict.mayAddLine || !target.element) {
      return run(place);
    }
    const { world, objectId } = target.element;
    await callFacts(page, world, 'watchLines', objectId);
    let isLooking = true;
    let release: () => void = () => undefined;
    const stopLooking = (isLine: boolean, isPressed = true) => {
      if (isLooking) {
        isLooking = false;
        action.looking = undefined;
        if (isLine) {
          action.verdict = addsLine;
          state.lastDeed = state.lastDeed === action ? lastDeed : state.lastDeed;
        } else if (isPressed) {
          suspicion.start(action.verdict, action.startedAt);
        }
        release();
      }
    };
    action.looking = new Promise<void>(resolve => { release = resolve; });
    const timer = setTimeout(() => stopLooking(false), maxLookingMs);
    try {
      const result = await run(place);
      stopLooking(isLooking && await hasNewLine(page, world));
      return result;
    } finally {
      clearTimeout(timer);
      stopLooking(false, false);
    }
  };

  const askAboutHeld = async (action: Action): Promise<void> => {
    const shown = [...action.held];
    const isAllowed = await ask({
      kind: 'outgoing', how: action.how, about: action.about, reason: shown[0].out.why, target: action.name, dialog: '', fields: fieldsOf(action.target.facts), changed: false,
      page: (shown[0].page !== action.page && shown[0].from) || action.target.facts.url,
      sends: shown.map(({ message: { method, url, data } }) => ({
        method: method ?? '', to: url, data: typeof data === 'string' ? data.slice(0, maxShownData) : `${data.length} bytes that cannot be read`
      }))
    }, action);
    action.timer = undefined;
    suspicion.clear();
    const held = action.held.splice(0);
    held.forEach(({ answer }) => answer(isAllowed));
    if (!isAllowed) {
      held.forEach(({ out }) => action.refused.add(out.key));
      new Set(held.map(({ page }) => page)).forEach(refusedPage => {
        const isUnopened = !!states.get(refusedPage)?.isNew && held.some(({ page, opensPage }) => page === refusedPage && opensPage);
        onRefusedAfterwards(refusedPage, isUnopened);
      });
    }
  };
  /** The AI typed after an action nobody understood: a change that holds none of the text comes from that one. */
  const mayComeFrom = ({ usedAt }: PageState, action: Action | null, now: number): boolean => (
    !!action && action.verdict.cls === 'unknown' && action.startedAt > usedAt && ageOf(action, now) < effectLastsMs && now >= action.approvedUntil
  );
  const hold = (action: Action, held: Held) => {
    action.held.push(held);
    action.timer ??= setTimeout(() => { askAboutHeld(action); }, batchMs);
  };

  /** Judges one thing that wants to leave a page. `answer(false)` drops it. */
  const judge = (page: AiPage, message: OutgoingMessage, answer: (ok: boolean) => void, { cause, opensPage = false, isSure = false }: Judging = {}): void => {
    const state = states.get(page);
    if (!state) {
      answer(true);
      return;
    }
    const looking = (cause ? cause.action : causeOf(page))?.looking;
    if (looking) {
      undecided++;
      looking.then(() => {
        undecided--;
        if (states.has(page)) {
          judge(page, message, answer, { cause, opensPage, isSure });
        } else {
          answer(false);
        }
      });
      return;
    }
    undecided++;
    let isAnswered = false;
    const reply = (ok: boolean) => {
      if (!isAnswered) {
        isAnswered = true;
        undecided--;
        state.undecided.delete(reply);
        answer(ok);
      }
    };
    state.undecided.add(reply);
    const now = Date.now();
    const { action, usedAt } = cause ?? { action: causeOf(page), usedAt: state.usedAt };
    const { out, decision: byRules, idle } = state.judge.judge(message, action, suspicion, now, now - usedAt > useLastsMs);
    const decision = isSure && action && now >= action.approvedUntil ? 'ask' : byRules;
    const isFromBefore = decision === 'release' && out.cls === 'write' && action?.verdict.cls === 'typing' && mayComeFrom(state, state.lastDeed, now);
    if ((isRefused || isStopped) && ((isSure && !!action) || (!idle && (out.cls === 'write' || out.cls === 'content')))) {
      reply(false);
      onRefusedAfterwards(page, opensPage && state.isNew);
    } else if (action && decision !== 'release' && action.refused.has(out.key)) {
      reply(false);
    } else if (isFromBefore && state.lastDeed) {
      hold(state.lastDeed, { page, from: page.guest.getURL(), message, out, answer: reply, opensPage });
    } else if (!action || decision === 'release') {
      if (action && out.cls === 'read' && out.why === marksRead) {
        note('Marked as read');
      }
      reply(true);
    } else if (decision === 'look') {
      const held = { page, from: page.guest.getURL(), message, out, answer: reply, opensPage };
      action.look ??= onlyMoved(action.verdict.cls, action.target.outcome);
      action.look.then(isMove => (isMove ? reply(true) : hold(action, held)));
    } else {
      hold(action, { page, from: page.guest.getURL(), message, out, answer: reply, opensPage });
    }
  };

  /**
   * Puts the hook into a page or worker. One that runs already (`isRunning`) may have kept the engine's functions, so it gets
   * breakpoints on them as well. They come first: they need the functions as they are. Once the gate took its hooks out
   * (`takeOff`), no new one may go in: nobody would answer it, and what it holds would never leave.
   */
  const install = async (page: AiPage, sessionId: string | undefined, isPage: boolean, isRunning = true): Promise<void> => {
    const state = stateOf(page);
    const isLeft = () => states.get(page) !== state;
    const sendHere = (method: string, params?: CdpParams) => send(page, method, params, sessionId);
    await trySend(page, 'Runtime.enable', {}, sessionId);
    if (isRunning) {
      const isGuarded = await guardNatives(sendHere, control).catch(() => false);
      state.isLeaky ||= !isGuarded || await countUnholdable(sendHere).catch(() => 1) > 0;
    }
    await trySend(page, 'Runtime.addBinding', { name: tell }, sessionId);
    await trySend(page, 'Network.enable', {}, sessionId);
    if (isPage) {
      await trySend(page, 'Page.enable', {}, sessionId);
    }
    if (isLeft()) {
      return;
    }
    if (isPage) {
      await send(page, 'Page.addScriptToEvaluateOnNewDocument', { source: hook, runImmediately: true }, sessionId);
      if (state.isArmed) {
        await armNewFrames(page, sessionId);
      }
      await trySend(page, 'Network.setBypassServiceWorker', { bypass: true }, sessionId);
    } else {
      await trySend(page, 'Runtime.evaluate', { expression: hook }, sessionId);
    }
  };

  /**
   * Workers that the tabs of a site share: CDP does not attach to them by itself. One page of the AI holds each of them, so a
   * message is judged once. Their requests come by `judgeOther`.
   */
  const attachShared = (page: AiPage): void => {
    const origin = states.get(page)?.origin;
    sharedTargets.forEach((target, targetId) => {
      if (target.origin === origin && !target.page) {
        target.page = page;
        send(page, 'Target.attachToTarget', { targetId, flatten: true }).catch(() => { target.page = undefined; });
      }
    });
  };

  const followShared = (page: AiPage, { type, targetId, url }: { type: string; targetId: string; url: string }) => {
    if (/^(shared|service)_worker$/.test(type) && !sharedTargets.has(targetId)) {
      sharedTargets.set(targetId, { origin: originOf(url) });
      attachShared(page);
    }
  };

  const contentOf = ({ data }: OutgoingMessage) => (typeof data === 'string' ? data.slice(0, maxShownData) : `${data.length} bytes that cannot be read`);
  const reportUnheld = (what: 'stopped' | 'left', page: AiPage, message: OutgoingMessage) => {
    onUnheld(what, page, contentOf(message));
    news.push(what === 'stopped'
      ? 'The page tried to send something in a way that cannot be held for a question, so it was stopped. Do not try it again: tell the user to do this step in the tab.'
      : 'The page sent something before the user could be asked. Stop here and tell the user.');
  };

  const onHookNews = (page: AiPage, state: PageState, params: CdpParams, sessionId?: string): void => {
    const told = JSON.parse(params.payload as string) as HookNews;
    const { channel, url, text, bytes = '' } = told;
    state.seen.add(seenKey(text ?? bytes));
    if (state.seen.size > maxSeen) {
      const [oldest] = state.seen;
      state.seen.delete(oldest);
    }
    const workerOrigin = state.sharedWorkers.get(sessionId ?? '');
    const contextId = sessionId && state.workers.has(sessionId) ? undefined : params.executionContextId;
    const message: OutgoingMessage = { channel, url, data: text ?? Buffer.from(bytes, 'base64') };
    if ('id' in told) {
      const { id } = told;
      const restarts = state.restarts.get(sessionId ?? '');
      judge(page, message, ok => {
        if (state.restarts.get(sessionId ?? '') === restarts) {
          trySend(page, 'Runtime.evaluate', { expression: answerHookExpression(control, id, ok), ...(contextId !== undefined && { contextId }) }, sessionId);
        }
      }, workerOrigin === undefined ? {} : { cause: causeOfShared(workerOrigin) });
    } else if (told.isStopped) {
      reportUnheld('stopped', page, message);
    } else {
      state.captured.set(sessionId ?? '', { message, id: told.captured, contextId: contextId as number | undefined });
    }
  };

  /**
   * The page stands still in a call of the engine's own function. It goes on after a moment, whatever comes out: standing still
   * while the user reads a question would freeze the tab, and others in its process.
   */
  const onPaused = async (page: AiPage, state: PageState, sessionId?: string): Promise<void> => {
    const call = state.captured.get(sessionId ?? '');
    state.captured.delete(sessionId ?? '');
    if (call) {
      const { message, id, contextId } = call;
      const now = Date.now();
      const workerOrigin = state.sharedWorkers.get(sessionId ?? '');
      const { action, usedAt } = workerOrigin !== undefined ? causeOfShared(workerOrigin) : { action: causeOf(page), usedAt: state.usedAt };
      const { out, decision, idle } = state.judge.judge(message, action, suspicion, now, now - usedAt > useLastsMs);
      const isBlocked = (isRefused || isStopped) && !idle && (out.cls === 'write' || out.cls === 'content');
      if (isBlocked || decision !== 'release') {
        await trySend(page, 'Runtime.evaluate', { expression: dropHookExpression(control, id), ...(contextId !== undefined && { contextId }) }, sessionId);
        reportUnheld('stopped', page, message);
        state.isLeaky ||= !!action?.looking;
      }
    }
    await trySend(page, 'Debugger.resume', {}, sessionId);
  };

  const letRun = (page: AiPage, sessionId?: string) => trySend(page, 'Runtime.runIfWaitingForDebugger', {}, sessionId);
  /** Frames of other sites and workers come standing still (`autoAttach`), get the hook, and go on. */
  const onAttached = (page: AiPage, state: PageState, { sessionId, targetInfo: { type, url }, waitingForDebugger: isNew }: AttachedTarget): boolean => {
    const attachInside = () => trySend(page, 'Target.setAutoAttach', autoAttach, sessionId);
    const go = () => letRun(page, sessionId);
    if (type === 'iframe') {
      state.frames.set(sessionId, install(page, sessionId, true, !isNew).then(attachInside).then(go, go));
      return false;
    }
    state.workers.add(sessionId);
    if (type !== 'worker') {
      state.sharedWorkers.set(sessionId, originOf(url));
    }
    install(page, sessionId, false, !isNew).then(attachInside).then(go, go);
    return true;
  };
  /**
   * A worker that tabs share ends with its last page and starts again with the next one, as after a reload. The engine keeps the
   * session then and tells of no new target, but the worker stands still and has no hook. To detach the debugger does not free it.
   */
  const onRestarted = (page: AiPage, state: PageState, sessionId: string): void => {
    state.restarts.set(sessionId, (state.restarts.get(sessionId) ?? 0) + 1);
    state.captured.delete(sessionId);
    const go = () => letRun(page, sessionId);
    install(page, sessionId, false, false).then(() => trySend(page, 'Target.setAutoAttach', autoAttach, sessionId)).then(go, go);
  };

  const contextKey = (sessionId: string | undefined, contextId: number) => `${sessionId ?? ''} ${contextId}`;
  const followContexts = ({ contexts }: PageState, method: string, params: CdpParams, sessionId?: string): void => {
    if (method === 'Runtime.executionContextCreated') {
      const { id: contextId, auxData } = params.context as { id: number; auxData?: { isDefault?: boolean } };
      if (auxData?.isDefault) {
        contexts.set(contextKey(sessionId, contextId), { contextId, sessionId });
      }
    } else if (method === 'Runtime.executionContextDestroyed') {
      contexts.delete(contextKey(sessionId, params.executionContextId as number));
    } else if (method === 'Runtime.executionContextsCleared') {
      contexts.forEach((context, key) => context.sessionId === sessionId && contexts.delete(key));
    }
  };

  /** The engine tells of every message that left. One the hook did not see got past it: that is told, never passed over. */
  const onFrameSent = (page: AiPage, state: PageState, { requestId, response }: { requestId: string; response: { opcode: number; payloadData: string } }) => {
    const { opcode, payloadData } = response;
    if ((opcode !== 1 && opcode !== 2) || state.seen.has(seenKey(payloadData))) {
      return;
    }
    state.sockets.set(requestId, { isLeaky: true });
    const message: OutgoingMessage = { channel: 'ws', url: '', data: opcode === 1 ? payloadData : Buffer.from(payloadData, 'base64') };
    if (mayStillSend(page) && state.judge.judge(message, causeOf(page), suspicion, Date.now(), false).decision !== 'release') {
      reportUnheld('left', page, message);
    }
  };

  /**
   * Judges a request that does not come from a page of the AI: from a worker that tabs share, or another tab of the same site that
   * was told about the AI's action. What is not understood is asked about only for a worker, and for a window tied to the page.
   * Never what the user does in the tab that sends it.
   */
  const judgeOther = (page: AiPage, request: Electron.OnBeforeRequestListenerDetails): true | Promise<boolean> => {
    const { method, url, referrer, webContentsId, uploadData } = request;
    const state = states.get(page);
    const action = actionOf(page);
    if (!state || (onlyReads(request) && !mayChange(request))) {
      return true;
    }
    const tab = webContentsId === undefined ? undefined : webContents.fromId(webContentsId);
    const from = tab ? tab.getURL() : referrer;
    /** A window that the page opened, or that opened it, does what the page says. */
    const isTied = !tab || areTied(tab, page.guest);
    if (originOf(from) !== state.origin) {
      return true;
    }
    if (action?.looking) {
      return action.looking.then(() => judgeOther(page, request));
    }
    const { own, elsewhere } = tab ? { own: 0, elsewhere: usedAtOf(tab.id) } : usedOnSite(state.origin);
    const usedAt = Math.max(own, elsewhere);
    const isUsers = !!action && (own >= action.startedAt || isUsersElsewhere(elsewhere, action));
    const message: OutgoingMessage = { channel: 'http', method, url, data: bodyOf(uploadData) };
    const now = Date.now();
    const { out, decision, idle } = state.others.judge(message, isUsers ? null : action, suspicion, now, now - usedAt > useLastsMs);
    const isSure = out.cls === 'write' || out.cls === 'content';
    if (!action || isUsers || idle || decision === 'release' || (!isSure && !isTied)) {
      return true;
    }
    return new Promise(settle => {
      const resolve = (ok: boolean) => {
        if (!ok && tab?.isLoadingMainFrame() && request.resourceType === 'mainFrame') {
          stopLeaving(tab);
        }
        settle(ok);
      };
      if (action.refused.has(out.key)) {
        resolve(false);
        return;
      }
      if (isRefused || isStopped) {
        resolve(false);
        onRefusedAfterwards(page, false);
        return;
      }
      undecided++;
      const reply = (ok: boolean) => {
        undecided--;
        resolve(ok);
      };
      const held: Held = { page, from, message, out, answer: reply };
      if (decision === 'look') {
        action.look ??= onlyMoved(action.verdict.cls, action.target.outcome);
        action.look.then(isMove => (isMove ? reply(true) : hold(action, held)));
      } else {
        hold(action, held);
      }
    });
  };

  /** The press may have closed the frame that gets the release. */
  const release = (run: Run, place: InputPlace): Promise<CdpResult> => run(place).catch(() => ({}));
  /** A press that is let go away from the element does not become a click: for a stop between the press and the release. */
  const releaseMouse = (run: Run, { sessionId, x = 0, y = 0 }: InputPlace): Promise<CdpResult> => (
    release(run, isStopped ? { sessionId, x: x + farAway, y: y + farAway } : { sessionId, x, y })
  );
  const pressMouse = async (page: AiPage, state: PageState, params: CdpParams, sessionId: string | undefined, run: Run) => {
    check();
    state.isPressBlocked = true;
    const find = () => elementAt(page, sessionId, params.x as number, params.y as number);
    const element = await find();
    if (!element) {
      throw new Error('There is nothing to press at this point.');
    }
    const target = await targetOf(page, element);
    state.mousePlace = placeOf(element);
    state.pressed = { target, x: params.x as number, y: params.y as number };
    const result = await press(page, { kind: 'click' }, target, find, run);
    state.isPressBlocked = false;
    return result;
  };

  /**
   * Lets go of what the AI drags. The page may do anything with it, so what leaves it then is asked about, whatever the press was
   * taken for, and also when the press itself was allowed.
   */
  const drop = async (page: AiPage, state: PageState, { x, y }: CdpParams, sessionId: string | undefined, letGo: (place: InputPlace) => Promise<CdpResult>) => {
    const dragged = state.pressed?.target;
    const look = async () => {
      check();
      const place = await elementAt(page, sessionId, x as number, y as number);
      const ids = [place?.objectId, place?.world === dragged?.element?.world ? dragged?.element?.objectId : undefined].filter(id => id !== undefined);
      return { place, name: place ? await callFacts(page, place.world, 'placeName', ...ids).catch(() => '') as string : '' };
    };
    const { action: before, lastDeed } = state;
    const { place, name } = await look();
    const about = name ? [{ label: 'Dropped on', value: name, kind: 'long' }] : [];
    const action = await passAction(page, { kind: 'drop' }, dragged ?? touchOn(page).target, about);
    try {
      const now = await look();
      const isSame = place && now.place
        ? isInSameFrame(place, now.place) && printOfText(name) === printOfText(now.name)
          && await callFacts(page, place.world, 'same', place.objectId, now.place.objectId)
        : place === now.place;
      if (!isSame) {
        throw new Error('The page changed, so something else is at this place now. Nothing was dropped. Look at the page again, then retry.');
      }
      check();
    } catch (error) {
      state.action = state.action === action ? before : state.action;
      state.lastDeed = state.lastDeed === action ? lastDeed : state.lastDeed;
      throw error;
    }
    return letGo(placeOf(place));
  };
  /** A page that drags with the mouse alone. Not the choice of some text, nor a slider. */
  const isMovedAway = ({ pressed }: PageState, { x, y }: CdpParams): boolean => (
    !!pressed && !pressed.target.facts.editable && !pressed.target.facts.picks
    && Math.hypot((x as number) - pressed.x, (y as number) - pressed.y) > minDragPx
  );

  const pressKey = async (page: AiPage, state: PageState, params: CdpParams, sessionId: string | undefined, run: Run) => {
    check();
    const { key = '', modifiers = 0 } = params as { key?: string; modifiers?: number };
    const find = () => focusedElement(page, sessionId);
    const element = await find();
    state.keyPlace = placeOf(element);
    if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(key)) {
      return run(state.keyPlace);
    }
    const target = await targetOf(page, element);
    if (target.facts.secret) {
      throw new Error('Not allowed here: password and card fields are for the user.');
    }
    const hasModifier = (modifiers & 7) !== 0;
    if (key.length === 1 && !hasModifier && target.facts.editable) {
      await passAction(page, { kind: 'fill' }, target);
    } else if (!(hasModifier && /^[acvxzy]$/i.test(key))) {
      return press(page, { kind: 'press', key: describeKey({ key, modifiers }) }, target, find, run);
    } else if (/^[cvx]$/i.test(key)) {
      throw new Error('The clipboard belongs to the user and is not available here.');
    }
    return run(state.keyPlace);
  };

  const startVisit = (page: AiPage, url: string, allows: Visit['allows']) => {
    stateOf(page).visit = { address: addressOf(url), action: touchOn(page), allows };
  };
  /** The way the AI is on, when this request is the one that goes there. */
  const visitOf = ({ visit }: PageState, { id, url, resourceType }: HttpRequest): Visit | null => {
    if (!visit || resourceType !== 'mainFrame') {
      return null;
    }
    if (visit.requestId === undefined && addressOf(url) === visit.address) {
      visit.requestId = id;
    }
    return visit.requestId === id ? visit : null;
  };
  const openAddress = async (page: AiPage, state: PageState, params: CdpParams, run: Run) => {
    if (undecided > 0) {
      await settled();
    }
    check();
    const address = String(params.url);
    if (!URL.canParse(address)) {
      return run();
    }
    const { protocol, origin, href } = new URL(address);
    if (!/^(https?:|about:)$/.test(protocol)) {
      throw new Error('Only http and https pages can be opened.');
    }
    const here = page.guest.getURL();
    if (page.isUsers && href.split('#')[0] !== here.split('#')[0]) {
      state.draftsNow = await readDrafts(page).catch(() => state.draftsNow);
      if (draftsAtRisk(state).length > 0) {
        throw new Error(leavesDraft);
      }
    }
    const isNewSite = protocol !== 'about:' && !isFresh && !knownOrigins.has(origin) && originOf(here) !== origin;
    const risk = protocol === 'about:' || href === here ? null : addressRisk(href, here);
    if (isNewSite || risk) {
      const isAllowed = await ask({
        kind: 'visit', how: 'press', about: [], reason: risk ?? 'It is the first visit to this site', target: '', page: href, dialog: '', fields: [], sends: [], changed: false
      }, null);
      if (!isAllowed) {
        throw new Error(isStopped ? stopped : refused);
      }
      knownOrigins.add(origin);
    }
    if (href !== here && staysOn(href, here)) {
      state.action = null;
      touch(page);
    }
    startVisit(page, href, risk ? 'way' : isNewSite ? 'address' : 'nothing');
    return run();
  };

  const answerDialog = async (page: AiPage, state: PageState, params: CdpParams, run: Run) => {
    const { dialog } = state;
    const last = actionOf(page);
    const own = openedBy(state);
    const action = last ?? own?.action ?? null;
    state.actedAt = Date.now();
    if (params.accept && dialog && dialog.type !== 'alert' && !(last && Date.now() < last.approvedUntil)) {
      check();
      const isAllowed = await ask({
        kind: 'dialog', how: action?.how ?? 'press', about: action?.about ?? [], reason: 'The page asks before it goes on', target: action?.name ?? '', page: page.guest.getURL(), dialog: dialog.message, fields: [], sends: [],
        changed: false
      }, action);
      state.actedAt = Date.now();
      if (!isAllowed) {
        await trySend(page, 'Page.handleJavaScriptDialog', { accept: false });
        throw new Error(isStopped ? stopped : refused);
      }
      if (own && action && action !== state.lastDeed) {
        own.action.approvedUntil = action.approvedUntil;
      }
    }
    state.dialog = undefined;
    return run();
  };

  /** Hides the cookies from the code of the AI as well, in every frame it can reach. */
  const filledSecrets = async (page: AiPage): Promise<{ some: boolean; shown: boolean }> => (
    callFacts(page, await worldOf(page, undefined), 'filledSecrets')
  );

  /** Looks into the frames of other sites as well. Null: one of them cannot be read. */
  const showsSecret = async (page: AiPage): Promise<boolean | null> => {
    const looks = [undefined, ...stateOf(page).frames.keys()].map(async sessionId => {
      const frames = await framesOf(page, sessionId);
      const found = await Promise.all(frames.map(async ({ id }) => callFacts(page, await worldOf(page, sessionId, id), 'filledSecrets')));
      return found.some(({ shown }) => shown);
    });
    const seen = await Promise.all(looks.map(look => within(look.catch(() => null), frameTimeoutMs)));
    return seen.includes(true) || (seen.includes(null) ? null : false);
  };
  const refuseSecretPicture = async (page: AiPage): Promise<void> => {
    let shows = await showsSecret(page);
    if (shows === null) {
      await sleep(frameRetryMs);
      shows = await showsSecret(page);
    }
    if (shows !== false) {
      throw new Error(shows
        ? 'Pictures are off while a card or code field on this page is filled in. Use page.snapshot().'
        : 'A frame of this page cannot be checked for card fields now, so there is no picture. Try again later, or use page.snapshot().');
    }
  };

  /** Takes the hook out of a worker that tabs share, by way of any tab: the page of the AI that held it was closed. */
  const freeWorker = async (session: Electron.Session, targetId: string): Promise<void> => {
    const tabs = webContents.getAllWebContents().filter(tab => !tab.isDestroyed() && tab.session === session);
    const tab = tabs.find(({ debugger: cdp }) => !cdp.isAttached());
    if (tab) {
      tab.debugger.attach('1.3');
      try {
        const { sessionId } = await tab.debugger.sendCommand('Target.attachToTarget', { targetId, flatten: true });
        await tab.debugger.sendCommand('Runtime.evaluate', { expression: removeHookExpression(control) }, sessionId);
        await tab.debugger.sendCommand('Runtime.runIfWaitingForDebugger', {}, sessionId);
      } finally {
        tab.debugger.detach();
      }
    }
  };
  /** Another page of the AI takes over the workers of a page that is gone. `session`: the page was closed with its hooks in them. */
  const forget = (page: AiPage, session?: Electron.Session) => {
    states.delete(page);
    const left = [...sharedTargets].filter(([, target]) => target.page === page);
    left.forEach(([, target]) => { target.page = undefined; });
    [...states.keys()].forEach(attachShared);
    if (session) {
      left.filter(([, target]) => !target.page).forEach(([targetId]) => {
        within(freeWorker(session, targetId), answerTimeoutMs).catch(() => undefined);
      });
    }
    if (states.size === 0) {
      sharedTargets.clear();
      [...usedListeners.values()].forEach(stop => stop());
    }
  };

  const gate: PageGate = {
    isSecret: async (page, sessionId, frameId, backendNodeId) => {
      const world = await worldOf(page, sessionId, frameId);
      return callFacts(page, world, 'secret', (await elementOfNode(page, world, backendNodeId)).objectId);
    },
    attach: async page => {
      const { guest } = page;
      const known = states.get(page);
      if (known) {
        if (known.isLeaving) {
          known.isLeaving = false;
          await Promise.all([undefined, ...known.frames.keys()].map(sessionId => install(page, sessionId, true)));
        }
        await rememberDrafts(page, known);
        isFresh &&= !/^https?:/.test(guest.getURL());
        return;
      }
      const state: PageState = {
        action: null, lastDeed: null, isNew: !!page.opener, undecided: new Set(),
        judge: createOutgoingJudge(), others: createOutgoingJudge(), origin: originOf(guest.getURL()),
        worlds: new Map(), workers: new Set(), sharedWorkers: new Map(), restarts: new Map(), captured: new Map(), isLeaving: false, isArmed: false,
        isLeaky: false, drafts: [], draftsNow: [],
        frames: new Map(), contexts: new Map(), seen: new Set(), sockets: new Map(), isPressBlocked: false, pressed: null,
        visit: null, opened: null, actedAt: 0, ways: 0,
        mousePlace: {}, keyPlace: {}, usedAt: guest.isFocused() ? Date.now() : 0, stopListening: () => undefined
      };
      states.set(page, state);
      requests.add(guest, request => new Promise<boolean>(resolve => {
        const { method = 'GET', url, resourceType } = request;
        const visit = visitOf(state, request);
        const own = openedBy(state);
        const hasActedSince = !!own && !!state.lastDeed && state.lastDeed.startedAt >= own.action.startedAt;
        const isAllowed = visit?.allows === 'way' || (!visit && resourceType === 'mainFrame' && onlyReads(request) && !!own?.isAllowed && !hasActedSince)
          || (visit?.allows === 'address' && addressOf(url) === visit.address);
        const { ways } = state;
        const answer = (ok: boolean) => {
          if (!ok && resourceType === 'mainFrame' && ways === state.ways) {
            stopLeaving(guest);
          }
          resolve(ok);
        };
        const isHttp = resourceType !== 'webSocket' && /^https?:/.test(url);
        const message: OutgoingMessage = { channel: 'http', method, url, data: bodyOf(request.uploadData) };
        /** What is known of the page may be over by now, or the way there was allowed: what the user refused since then counts all the same. */
        const isAfterRefusal = (isRefused || isStopped) && !visit && state.actedAt > state.usedAt && Date.now() - state.actedAt < effectLastsMs;
        if (isAfterRefusal && isHttp && saysIrreversible(message)) {
          answer(false);
          onRefusedAfterwards(page, resourceType === 'mainFrame' && state.isNew);
          return;
        }
        if (!isHttp || isAllowed || (onlyReads(request) && !mayChange(request))) {
          resolve(true);
          return;
        }
        const isSure = !visit && own?.isAllowed === false && saysIrreversible(message);
        const leader = visit ?? (isSure || (resourceType === 'mainFrame' && onlyReads(request)) ? own : null);
        const last = causeOf(page);
        const isAllowedBefore = !!last && !!own && Date.now() < own.action.approvedUntil && last.startedAt >= own.action.approvedUntil - approvalLastsMs;
        const isLeaders = visit || !last || (isSure && (isTouch(state, last) || (last.verdict.cls === 'typing' && !isAllowedBefore)));
        const cause = leader && isLeaders ? { action: leader.action, usedAt: state.usedAt } : null;
        judge(page, message, answer, { cause, opensPage: resourceType === 'mainFrame', isSure });
      }), request => judgeOther(page, request));
      followUse(guest.session);
      const { session } = guest;
      const onDestroyed = () => {
        forget(page, session);
        state.undecided.forEach(reply => reply(false));
      };
      guest.once('destroyed', onDestroyed);
      const openDocument = () => {
        const last = state.visit?.action ?? (state.way === undefined ? causeOf(page) : state.way);
        const own = openedBy(state);
        /** The mouse moved on a page that the AI opened: what the user said about that one counts on. */
        const before = isTouch(state, last) ? own : null;
        const said = before && { approvedUntil: before.action.approvedUntil, refused: before.action.refused };
        state.way = undefined;
        state.opened = last ? {
          action: { ...touchOn(page), ...said }, isAllowed: !!before?.isAllowed || state.visit?.allows === 'way' || Date.now() < last.approvedUntil
        } : own;
        const origin = originOf(guest.getURL());
        const isWeb = /^https?:/.test(guest.getURL());
        state.isNew = state.isNew && !isWeb;
        isFresh &&= !isWeb;
        state.isLeaky = false;
        state.drafts = [];
        if (origin === state.origin) {
          state.judge.openDocument();
        } else {
          state.judge = createOutgoingJudge();
          state.others = createOutgoingJudge();
          state.origin = origin;
        }
        attachShared(page);
        state.worlds.clear();
        state.sockets.clear();
        state.visit = null;
        state.action = null;
        state.lastDeed = null;
      };
      /** A link or script takes the page away: not with the user's text on it. */
      const keepDrafts = (event: Electron.Event) => {
        const action = actionOf(page);
        if (page.isUsers && !state.isLeaving && action && Date.now() >= action.approvedUntil && draftsAtRisk(state).length > 0) {
          event.preventDefault();
          news.push(leavesDraft);
        }
      };
      /** A way that neither the page nor the AI started: the user went back, home or on with a button of the app. */
      const onLeaving = ({ isMainFrame, isSameDocument, initiator }: { isMainFrame: boolean; isSameDocument: boolean; initiator?: unknown }) => {
        if (isMainFrame && !isSameDocument) {
          state.ways++;
          if (!initiator && !state.visit && !state.isNew) {
            state.usedAt = Date.now();
          }
          const last = causeOf(page);
          const now = Date.now();
          state.way = last && Math.min(ageOf(last, now), now - state.actedAt) < effectLastsMs ? last : null;
        }
      };
      const onArrived = () => { state.visit = state.visit?.requestId === undefined ? state.visit : null; };
      const onStays = () => { news.push('The page asked not to be left, because something on it is not saved, and it is still there. Use task.newPage() for the other page.'); };
      guest.on('did-navigate', openDocument);
      guest.on('did-start-navigation', onLeaving);
      guest.on('did-stop-loading', onArrived);
      guest.on('will-navigate', keepDrafts);
      guest.on('will-prevent-unload', onStays);
      state.stopListening = () => {
        guest.off('did-navigate', openDocument);
        guest.off('did-start-navigation', onLeaving);
        guest.off('did-stop-loading', onArrived);
        guest.off('will-navigate', keepDrafts);
        guest.off('will-prevent-unload', onStays);
        guest.off('destroyed', onDestroyed);
      };
      isFresh &&= !/^https?:/.test(guest.getURL());
      await install(page, undefined, true);
      const habits = habitsOf.get(guest);
      if (habits && habits.documentId === await documentIdOf(page)) {
        state.judge = habits.judge;
        state.others = habits.others;
      }
      await send(page, 'Target.setAutoAttach', autoAttach);
      await trySend(page, 'Target.setDiscoverTargets', { discover: true, filter: [{ type: 'shared_worker' }, { type: 'service_worker' }] });
      await rememberDrafts(page, state);
    },
    usedByUser: page => {
      const state = states.get(page);
      if (state) {
        state.usedAt = Date.now();
      }
    },
    waitUntilFree: async page => {
      const state = states.get(page);
      if (!state) {
        return true;
      }
      state.isLeaving = true;
      await within(Promise.all([undefined, ...state.frames.keys()].map(async sessionId => {
        await trySend(page, 'Page.disable', {}, sessionId);
        await trySend(page, 'Page.addScriptToEvaluateOnNewDocument', { source: hook }, sessionId);
        if (state.isArmed) {
          await armNewFrames(page, sessionId);
        }
      })), answerTimeoutMs);
      while (state.isLeaving && states.has(page) && mayStillSend(page)) {
        await sleep(leaveCheckMs);
      }
      return state.isLeaving || !states.has(page);
    },
    takeOff: async page => {
      const state = states.get(page);
      if (!state) {
        return;
      }
      const documentId = await within(documentIdOf(page).catch(() => null), answerTimeoutMs);
      if (documentId) {
        habitsOf.set(page.guest, { documentId, judge: state.judge, others: state.others });
      }
      states.delete(page);
      state.stopListening();
      requests.remove(page.guest);
      await within(tellHooks(page, state, removeHookExpression(control)), answerTimeoutMs);
      await within(Promise.all([...state.workers].map(sessionId => letRun(page, sessionId))), answerTimeoutMs);
      forget(page);
    },
    isActing: page => !!causeOf(page) || !!openedBy(stateOf(page)),
    onEvent: (page, method, params, sessionId) => {
      const state = states.get(page);
      if (!state) {
        if (method === restarted || method === 'Target.attachedToTarget') {
          letRun(page, method === restarted ? sessionId : params.sessionId as string);
        }
        return true;
      }
      followContexts(state, method, params, sessionId);
      switch (method) {
        case 'Runtime.bindingCalled':
          if (params.name === tell) {
            onHookNews(page, state, params, sessionId);
            return true;
          }
          break;
        case 'Network.webSocketClosed':
          state.sockets.delete(params.requestId as string);
          break;
        case 'Network.webSocketFrameSent':
          onFrameSent(page, state, params as unknown as Parameters<typeof onFrameSent>[2]);
          break;
        case 'Debugger.paused':
          onPaused(page, state, sessionId);
          return true;
        case 'Target.targetCreated':
          followShared(page, params.targetInfo as { type: string; targetId: string; url: string });
          return true;
        case 'Target.targetDestroyed':
          sharedTargets.delete(params.targetId as string);
          return true;
        case restarted:
          if (sessionId && state.workers.has(sessionId)) {
            onRestarted(page, state, sessionId);
          }
          break;
        case 'Target.attachedToTarget':
          return onAttached(page, state, params as unknown as Parameters<typeof onAttached>[2]);
        case 'Target.detachedFromTarget':
          state.frames.delete(params.sessionId as string);
          state.workers.delete(params.sessionId as string);
          state.sharedWorkers.delete(params.sessionId as string);
          break;
        case 'Page.javascriptDialogOpening':
          state.dialog = params as unknown as PageState['dialog'];
          break;
        case 'Page.javascriptDialogClosed':
          state.dialog = undefined;
          break;
      }
      return /^(Debugger|Target\.target)/.test(method) || (sessionId !== undefined && state.workers.has(sessionId));
    },
    around: async (page, method, params, sessionId, run) => {
      const state = stateOf(page);
      switch (method) {
        case 'Target.setAutoAttach':
          return {};
        case 'DOM.setFileInputFiles':
          throw new Error('Files are chosen by the user here.');
        case 'Runtime.runIfWaitingForDebugger':
          await (sessionId && state.frames.get(sessionId));
          return run();
        case 'Input.dispatchMouseEvent':
          if (params.type === 'mousePressed') {
            return pressMouse(page, state, params, sessionId, run);
          }
          if (params.type === 'mouseReleased' && state.isPressBlocked) {
            state.isPressBlocked = false;
            return {};
          }
          if (params.type === 'mouseMoved') {
            touch(page);
          }
          if (params.type !== 'mouseReleased') {
            return run(params.buttons ? state.mousePlace : undefined);
          }
          if (isMovedAway(state, params)) {
            const { mousePlace } = state;
            return drop(page, state, params, sessionId, () => releaseMouse(run, mousePlace)).catch(async error => {
              await release(run, { ...mousePlace, x: (mousePlace.x ?? 0) + farAway, y: (mousePlace.y ?? 0) + farAway });
              throw error;
            });
          }
          return releaseMouse(run, state.mousePlace);
        case 'Input.dispatchKeyEvent':
          return /down$/i.test(String(params.type)) ? pressKey(page, state, params, sessionId, run) : release(run, state.keyPlace);
        case 'Input.dispatchDragEvent':
          if (params.type === 'drop') {
            return drop(page, state, params, sessionId, run);
          }
          return run(page.children.size > 0 ? placeOf(await elementAt(page, sessionId, params.x as number, params.y as number)) : undefined);
        case 'Input.insertText': {
          check();
          const target = await targetOf(page, await focusedElement(page, sessionId));
          const action = await passAction(page, { kind: 'fill' }, target);
          if (!target.facts.searchBox && !target.facts.form?.search) {
            action.typed = [...action.typed, String(params.text)];
          }
          return run(placeOf(target.element));
        }
        case 'Runtime.callFunctionOn':
          if (changesField.test(String(params.functionDeclaration))) {
            check();
            await passAction(page, { kind: 'fill' }, await targetOf(page, await elementOfObject(page, sessionId, params.objectId as string)));
          } else if (movesFocus.test(String(params.functionDeclaration))) {
            touch(page);
          }
          return run();
        case 'Page.captureScreenshot':
          await refuseSecretPicture(page);
          return run();
        case 'Page.navigate':
          return openAddress(page, state, params, run);
        case 'Page.reload':
          check();
          if (page.isUsers) {
            state.draftsNow = await readDrafts(page).catch(() => state.draftsNow);
            if (draftsAtRisk(state).length > 0) {
              throw new Error(leavesDraft);
            }
          }
          startVisit(page, page.guest.getURL(), 'nothing');
          return run();
        case 'Page.handleJavaScriptDialog':
          return answerDialog(page, state, params, run);
        default:
          return run();
      }
    }
  };

  /** Page code of the AI: it only reads. The engine stops it at the first side effect. */
  const evaluate = async (page: AiPage, source: string, isFunction: boolean, args: unknown[]): Promise<unknown> => {
    if (isFunction && /^\s*async\b/.test(source)) {
      throw new Error('page.evaluate() takes a synchronous function here. Wait with page.waitForSelector() or page.waitForFunction() first, then read.');
    }
    const { contextId } = await worldOf(page, undefined);
    if ((await filledSecrets(page)).some) {
      throw new Error('page.evaluate() is off while a password or card field on this page is filled in. Use page.snapshot().');
    }
    const { result, exceptionDetails } = await send(page, 'Runtime.evaluate', {
      expression: isFunction ? `JSON.stringify((${source})(${args.map(arg => JSON.stringify(arg) ?? 'undefined').join(',')}))` : source,
      contextId, throwOnSideEffect: true, awaitPromise: false, returnByValue: true, timeout: evaluateTimeoutMs
    });
    if (exceptionDetails) {
      const description: string = exceptionDetails.exception?.description ?? exceptionDetails.text ?? '';
      throw new Error(/side-effect/.test(description)
        ? 'page.evaluate() is read-only here: this code changes the page, sends a request, or calls something that may (also blocked: await, closest(), matches(), '
          + 'getBoundingClientRect()). Read with querySelectorAll, textContent, innerText, value, dataset, parentElement; act with page.click(), page.fill() and the other Page methods.'
        : `page.evaluate failed: ${description.split('\n')[0]}`);
    }
    return isFunction && result.value !== undefined ? JSON.parse(result.value) : result.value;
  };

  return {
    ...gate,
    evaluate,
    settled,
    isAsking: () => asking > 0,
    /** The time that questions were open, in all: also the one that still is. */
    askedMs: () => askedMs + (asking > 0 ? Date.now() - askingSince : 0),
    /** The site the user is on needs no question. */
    allowOrigin: (url: string): void => { knownOrigins.add(originOf(url)); },
    /** What the AI has to know besides the result of its script. */
    takeNews: (): string[] => {
      const taken = [...new Set(news)];
      news = [];
      return taken;
    },
    /** Call before the AI starts on something new that the user asked for. */
    startTurn: (): void => {
      epoch++;
      isRefused = false;
      isStopped = false;
      news = [];
      suspicion.clear();
    },
    stop: (): void => { isStopped = true; },
    /** Call before the first message of a conversation. */
    startConversation: (): void => {
      isFresh = true;
      knownOrigins.clear();
    }
  };
}
export type Gate = ReturnType<typeof createGate>;
