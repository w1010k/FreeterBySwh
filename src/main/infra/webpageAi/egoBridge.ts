/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { captureSnapshot, SnapshotOptions } from '@/infra/webpageAi/snapshot';
import { AiPage, CdpParams, CdpResult, InputPlace, PageGate, TabHost } from '@/infra/webpageAi/aiPage';
import { FocusKeeper, notNow } from '@/infra/webpageAi/focusKeeper';
import { keyNames } from '@/infra/webpageAi/keyNames';
import { EventEmitter, once } from 'node:events';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const shotTimeoutMs = 3000;
const openingTimeoutMs = 5000;
export const spaceName = 'widget';
const spaceId = 1;
/** Outside any window: what is let go there clicks nothing. */
const farAway = 100_000;

type Modifiers = Electron.InputEvent['modifiers'];
interface MouseParams {
  type: 'mousePressed' | 'mouseReleased' | 'mouseMoved' | 'mouseWheel';
  x: number; y: number; button?: string; buttons?: number; clickCount?: number; modifiers?: number; deltaX?: number; deltaY?: number;
}
interface KeyParams {
  type: 'keyDown' | 'rawKeyDown' | 'keyUp' | 'char';
  key?: string; code?: string; text?: string; modifiers?: number; autoRepeat?: boolean; isKeypad?: boolean;
}

function modifiersOf(bits = 0): NonNullable<Modifiers> {
  return [bits & 1 ? 'alt' as const : null, bits & 2 ? 'control' as const : null, bits & 4 ? 'meta' as const : null, bits & 8 ? 'shift' as const : null]
    .filter(item => item !== null);
}

type MouseButton = 'left' | 'middle' | 'right';

function buttonOf({ button, buttons = 0 }: MouseParams): MouseButton | undefined {
  if (button && button !== 'none') {
    return button as MouseButton;
  }
  return buttons & 1 ? 'left' : buttons & 2 ? 'right' : buttons & 4 ? 'middle' : undefined;
}

/** CDP counts in pixels of the page and Electron in pixels of the window, so the zoom is multiplied in. */
function toMouseEvent(params: MouseParams, zoom: number): Electron.MouseInputEvent | Electron.MouseWheelInputEvent {
  const types = { mousePressed: 'mouseDown', mouseReleased: 'mouseUp', mouseMoved: 'mouseMove', mouseWheel: 'mouseWheel' } as const;
  const button = buttonOf(params);
  const modifiers = modifiersOf(params.modifiers);
  if (params.type === 'mouseMoved' && params.buttons && button) {
    modifiers.push(`${button}buttondown` as NonNullable<Modifiers>[number]);
  }
  return {
    type: types[params.type], x: Math.round(params.x * zoom), y: Math.round(params.y * zoom), clickCount: params.clickCount ?? 0, modifiers,
    ...(button && { button }),
    ...(params.type === 'mouseWheel' && { deltaX: -(params.deltaX ?? 0), deltaY: -(params.deltaY ?? 0), canScroll: true, hasPreciseScrollingDeltas: true })
  } as Electron.MouseInputEvent;
}

const padNames: Record<string, string> = { NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec' };

function toKeyEvents(params: KeyParams): Electron.KeyboardInputEvent[] {
  const { type, key = '', code = '', text, modifiers: bits = 0 } = params;
  const modifiers = modifiersOf(bits);
  if (params.autoRepeat) {
    modifiers.push('isautorepeat');
  }
  if (params.isKeypad) {
    modifiers.push('iskeypad');
  }
  const digit = /^Numpad(\d)$/.exec(code)?.[1];
  const keyCode = digit ? `num${digit}` : padNames[code] ?? keyNames[key] ?? key;
  const char = (value: string): Electron.KeyboardInputEvent => ({ type: 'char', keyCode: value, modifiers });
  if (type === 'char') {
    return text ? [char(text)] : [];
  }
  if (type === 'keyUp') {
    return keyCode ? [{ type: 'keyUp', keyCode, modifiers }] : [];
  }
  const typesText = type === 'keyDown' && !!text && (!(bits & 6) || !!(bits & 1));
  return [...(keyCode ? [{ type: 'keyDown' as const, keyCode, modifiers }] : []), ...(typesText ? [char(text === '\n' ? '\r' : text)] : [])];
}

const twoFrames = 'new Promise(done => { const timer = setTimeout(done, 60); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); done(); })); })';

/** The SDK knows an error of the browser by its `code`. */
export class EgoBrowserError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}
const dialogEvent = '-run-dialog';
const noPage = () => new EgoBrowserError('There is no page', 'EGO_WEB_CONTENTS_UNAVAILABLE');
const noTarget = () => new Error('No target with given id found');

/**
 * Keeps the question boxes of a page (`confirm()`) from the screen while the AI works there: Electron shows its own box as well,
 * beside the card of the gate, and it stays when the AI answers. A box that `isActing` says is not from the AI is the user's.
 * The event is Electron's own and not documented. Returns what puts the boxes back, and answers one that is still open with no.
 */
function holdDialogs({ guest }: AiPage, isActing: () => boolean): () => void {
  const events: EventEmitter = guest;
  const shown = events.listeners(dialogEvent) as ((...args: unknown[]) => void)[];
  if (shown.length === 0) {
    return () => undefined;
  }
  let isUsers = false;
  const hold = (...args: unknown[]) => {
    isUsers = !isActing();
    if (isUsers) {
      shown.forEach(listener => listener.apply(guest, args));
    }
  };
  shown.forEach(listener => events.off(dialogEvent, listener));
  events.on(dialogEvent, hold);
  return () => {
    if (!guest.isDestroyed()) {
      if (!isUsers) {
        guest.debugger.sendCommand('Page.handleJavaScriptDialog', { accept: false }).catch(() => undefined);
      }
      events.off(dialogEvent, hold);
      shown.forEach(listener => events.on(dialogEvent, listener));
    }
  };
}

interface Deps {
  host: TabHost;
  gate: PageGate;
  focusKeeper: FocusKeeper;
  /** The user agent a site needs, when it is not the usual one. */
  userAgentFor: (url: string) => string | undefined;
  /** The AI works in more or fewer tabs than before. */
  onPagesChanged: () => void;
}

/**
 * Stands in for the browser part of ego lite (`globalThis.ego` in its scripts): one task space, whose tabs are the AI's tabs
 * of a Webpage widget, driven through `webContents.debugger`. Everything the SDK does to a page passes the gate here.
 */
export function createEgoBridge({ host, gate, focusKeeper, userAgentFor, onPagesChanged }: Deps) {
  /** The pages the AI works with now. */
  const pages = new Map<string, AiPage>();
  /** Every page the debugger is connected to: the gate stays a moment longer than the AI. */
  const connected = new Map<Electron.WebContents, AiPage>();
  /**
   * The pages that the gate is being put on, or taken off. To cut in would take off what was just put on.
   */
  const changing = new Map<Electron.WebContents, Promise<unknown>>();
  /** The pages the AI wants since the last `endWork`. */
  const wanted = new Set<Electron.WebContents>();
  /** Counts the works. A page that is ready only after `endWork` is given back at once, or its tab would stay locked. */
  let turn = 0;
  /** Delivers a CDP event or answer to the SDK. */
  let emitJson: (json: string) => void = () => undefined;
  const pageBySession = new Map<string, AiPage>();
  const pageByChildSession = new Map<string, AiPage>();
  /** How the engine told of each child session: a new SDK has to hear it too. */
  const childNews = new Map<string, { page: AiPage; parent?: string; params: CdpParams }>();
  /** Tells of child sessions that ended: what was asked of them last may never be answered. */
  const goneChildren = new EventEmitter().setMaxListeners(0);
  const stopListening = new Map<AiPage, () => void>();
  const freeDialogs = new Map<AiPage, () => void>();
  /** The new pages that a page is opening. */
  const openings = new Map<AiPage, Promise<unknown>>();
  /**
   * What the AI drags on a page with `draggable`. The engine would hand such a drag to the operating system, which knows nothing of
   * the mouse of the AI, so it is caught here and told to the page step by step. Null: the mouse moves with the button down, and
   * nothing is dragged yet.
   */
  const drags = new WeakMap<AiPage, { data: unknown; over: string | null; isDropped: boolean } | null>();
  let isAiInput = false;
  let active: AiPage | undefined;
  let discovers = false;
  let hasSpace = false;
  let nextSession = 1;

  /** Sends mouse and key events that are not the user's. */
  const sendInput = (guest: Electron.WebContents, events: readonly Parameters<Electron.WebContents['sendInputEvent']>[0][]) => {
    isAiInput = true;
    try {
      events.forEach(event => guest.sendInputEvent(event));
    } finally {
      isAiInput = false;
    }
  };
  const emit = (message: object) => { setImmediate(() => emitJson(JSON.stringify(message))); };
  const infoOf = ({ guest, targetId, sessions, opener }: AiPage) => ({
    targetId, type: 'page', browserContextId: 'webview', attached: sessions.size > 0,
    title: guest.isDestroyed() ? '' : guest.getTitle(), url: guest.isDestroyed() ? '' : guest.getURL(),
    canAccessOpener: !!opener, ...(opener && { openerId: opener.targetId })
  });

  /** While it is on, no drag that starts in the page is handed to the operating system. */
  const catchDrags = ({ guest }: AiPage, enabled: boolean): Promise<unknown> => (
    guest.debugger.sendCommand('Input.setInterceptDrags', { enabled }).catch(() => undefined)
  );

  const onEvent = (page: AiPage, method: string, params: CdpParams, sessionId?: string) => {
    if (gate.onEvent(page, method, params, sessionId)) {
      return;
    }
    if (method === 'Input.dragIntercepted') {
      if (drags.get(page) === null) {
        drags.set(page, { data: params.data, over: null, isDropped: false });
        catchDrags(page, false);
      }
      return;
    }
    if (method === 'Target.attachedToTarget') {
      const { sessionId: childSession, targetInfo } = params as { sessionId: string; targetInfo: { targetId: string } };
      pageByChildSession.set(childSession, page);
      page.children.set(targetInfo.targetId, childSession);
      childNews.set(childSession, { page, parent: sessionId, params });
    } else if (method === 'Target.detachedFromTarget') {
      pageByChildSession.delete(params.sessionId as string);
      childNews.delete(params.sessionId as string);
      goneChildren.emit(params.sessionId as string);
      page.children.forEach((childSession, id) => childSession === params.sessionId && page.children.delete(id));
    }
    if (sessionId) {
      emit({ method, params, sessionId });
    } else {
      page.sessions.forEach(session => emit({ method, params, sessionId: session }));
    }
  };

  const forgetChildren = ({ children }: AiPage) => children.forEach(childSession => {
    pageByChildSession.delete(childSession);
    childNews.delete(childSession);
  });
  /** The frames of other sites that were there before the SDK asked for them. */
  const tellOfChildren = (page: AiPage, sessionId: string) => {
    const parentSession = pageByChildSession.has(sessionId) ? sessionId : undefined;
    childNews.forEach(({ page: owner, parent, params }) => {
      if (owner === page && parent === parentSession) {
        emit({ method: 'Target.attachedToTarget', params: { ...params, waitingForDebugger: false }, sessionId });
      }
    });
  };

  const removePage = (page: AiPage) => {
    if (!pages.delete(page.targetId)) {
      return;
    }
    onPagesChanged();
    for (const sessionId of page.sessions) {
      pageBySession.delete(sessionId);
      emit({ method: 'Target.detachedFromTarget', params: { sessionId, targetId: page.targetId } });
    }
    forgetChildren(page);
    if (active === page) {
      active = [...pages.values()].pop();
    }
    if (discovers) {
      emit({ method: 'Target.targetDestroyed', params: { targetId: page.targetId } });
    }
  };

  /**
   * A page without the focus acts as if it had it. It also keeps drawing then, even when nobody sees it. Turned off at
   * the end: a hidden tab would go on drawing 60 times a second.
   */
  const emulateFocus = ({ guest }: AiPage, enabled: boolean) => (
    guest.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled }).catch(() => undefined)
  );

  const startWith = async (page: AiPage): Promise<AiPage> => {
    if (!freeDialogs.has(page)) {
      freeDialogs.set(page, holdDialogs(page, () => gate.isActing(page)));
    }
    pages.set(page.targetId, page);
    active = active && page.opener ? active : page;
    onPagesChanged();
    if (discovers) {
      emit({ method: 'Target.targetCreated', params: { targetInfo: infoOf(page) } });
    }
    await emulateFocus(page, true);
    return page;
  };

  const releasePage = (page: AiPage): void => {
    stopListening.get(page)?.();
    stopListening.delete(page);
    connected.delete(page.guest);
    forgetChildren(page);
    if (!page.guest.isDestroyed() && page.guest.debugger.isAttached()) {
      page.guest.debugger.detach();
    }
  };
  const connectNew = async (guest: Electron.WebContents, opener: AiPage | undefined, isUsers: boolean): Promise<AiPage> => {
    const cdp = guest.debugger;
    if (!cdp.isAttached()) {
      cdp.attach('1.3');
    }
    const page: AiPage = { guest, isUsers, targetId: guest.getOrCreateDevToolsTargetId(), opener, sessions: new Set(), children: new Map() };
    const onMessage = (_event: Electron.Event, method: string, params: CdpParams, sessionId?: string) => onEvent(page, method, params, sessionId || undefined);
    const onInput = (_event: Electron.Event, { type }: Electron.InputEvent) => {
      if (!isAiInput && /^(mouseDown|rawKeyDown|keyDown)$/.test(type)) {
        gate.usedByUser(page);
      }
    };
    cdp.on('message', onMessage);
    guest.on('input-event', onInput);
    const onDestroyed = () => {
      removePage(page);
      connected.delete(guest);
    };
    guest.once('destroyed', onDestroyed);
    connected.set(guest, page);
    const changed = () => {
      if (discovers && pages.has(page.targetId)) {
        emit({ method: 'Target.targetInfoChanged', params: { targetInfo: infoOf(page) } });
      }
    };
    guest.on('page-title-updated', changed);
    guest.on('did-navigate', changed);
    stopListening.set(page, () => {
      guest.off('destroyed', onDestroyed);
      cdp.off('message', onMessage);
      guest.off('input-event', onInput);
      guest.off('page-title-updated', changed);
      guest.off('did-navigate', changed);
    });
    try {
      await gate.attach(page);
    } catch (error) {
      await gate.takeOff(page);
      releasePage(page);
      throw error;
    }
    if (guest.isDestroyed()) {
      throw noPage();
    }
    return page;
  };
  /** Gives a page back to the user as soon as the gate lets it go. The AI may come back before that. */
  const leavePage = async (page: AiPage): Promise<void> => {
    const { guest } = page;
    let isFree = false;
    while (!isFree) {
      await changing.get(guest)?.catch(() => undefined);
      if (wanted.has(guest) || connected.get(guest) !== page || !await gate.waitUntilFree(page).catch(() => true)) {
        return;
      }
      isFree = !changing.has(guest);
    }
    if (!wanted.has(guest)) {
      const over = gate.takeOff(page).catch(() => undefined).then(() => {
        releasePage(page);
        changing.delete(guest);
      });
      changing.set(guest, over);
      await over;
    }
  };
  /** Puts the gate on a tab or popup. */
  const connectPage = async (guest: Electron.WebContents, opener?: AiPage, isUsers = false): Promise<AiPage> => {
    wanted.add(guest);
    await changing.get(guest)?.catch(() => undefined);
    const known = connected.get(guest);
    if (known) {
      known.isUsers = isUsers;
      await gate.attach(known);
      return known;
    }
    const made = connectNew(guest, opener, isUsers).finally(() => changing.delete(guest));
    changing.set(guest, made);
    return made;
  };
  /** Takes over a tab or popup. The gate is on before anything can be done with it. */
  const addPage = async (guest: Electron.WebContents, opener?: AiPage, isUsers = false): Promise<AiPage> => {
    const now = turn;
    const page = await connectPage(guest, opener, isUsers);
    if (now !== turn) {
      leavePage(page);
      throw noPage();
    }
    return startWith(page);
  };

  const pageOf = (params: CdpParams): AiPage => {
    const page = pages.get(params.targetId as string);
    if (!page) {
      throw noTarget();
    }
    return page;
  };

  const attachToTarget = async (params: CdpParams): Promise<CdpResult> => {
    const page = pages.get(params.targetId as string);
    if (page) {
      const sessionId = `S${nextSession++}`;
      page.sessions.add(sessionId);
      pageBySession.set(sessionId, page);
      return { sessionId };
    }
    for (const owner of pages.values()) {
      const attached = await owner.guest.debugger.sendCommand('Target.attachToTarget', { targetId: params.targetId, flatten: true }).catch(() => null);
      if (attached) {
        pageByChildSession.set(attached.sessionId, owner);
        owner.children.set(params.targetId as string, attached.sessionId);
        return attached;
      }
    }
    throw noTarget();
  };

  const targetsIn = async (page: AiPage) => {
    const { targetInfos } = await page.guest.debugger.sendCommand('Target.getTargets', { filter: [{}] }).catch(() => ({ targetInfos: [] })) as {
      targetInfos: { targetId: string; type: string; parentId?: string; parentFrameId?: string }[]
    };
    return targetInfos.filter(({ type, targetId, parentId, parentFrameId }) => (
      type === 'iframe' && (page.children.has(targetId) || parentId === page.targetId || !!parentFrameId)
    ));
  };

  const sendToBrowser = async (method: string, params: CdpParams): Promise<CdpResult> => {
    switch (method) {
      case 'Target.setDiscoverTargets':
        discovers = !!params.discover;
        if (discovers) {
          pages.forEach(page => emit({ method: 'Target.targetCreated', params: { targetInfo: infoOf(page) } }));
        }
        return {};
      case 'Target.getTargets': {
        const frames = (await Promise.all([...pages.values()].map(targetsIn))).flat();
        return { targetInfos: [...[...pages.values()].map(infoOf), ...new Map(frames.map(info => [info.targetId, info])).values()] };
      }
      case 'Target.attachToTarget':
        return attachToTarget(params);
      case 'Target.detachFromTarget': {
        const sessionId = params.sessionId as string;
        const page = pageBySession.get(sessionId);
        if (page) {
          pageBySession.delete(sessionId);
          page.sessions.delete(sessionId);
          return {};
        }
        return await pageByChildSession.get(sessionId)?.guest.debugger.sendCommand(method, params) ?? {};
      }
      case 'Target.closeTarget': {
        const page = pageOf(params);
        if (page.isUsers) {
          throw new Error('This is the tab of the user. It stays open.');
        }
        await host.closeTab(page.guest);
        removePage(page);
        return { success: true };
      }
      case 'Target.activateTarget':
        active = pageOf(params);
        return {};
      case 'Target.getTargetInfo': {
        const page = params.targetId ? pageOf(params) : active;
        if (!page) {
          throw noTarget();
        }
        return { targetInfo: infoOf(page) };
      }
      case 'Browser.getVersion':
        return { protocolVersion: '1.3', product: `Chrome/${process.versions.chrome}`, userAgent: '' };
      default:
        throw new Error(`${method} is not available here`);
    }
  };

  /** Electron sorts the keys of an object it gets from CDP. The order of the page's own object is kept by taking it as JSON. */
  const evaluateInOrder = async ({ guest }: AiPage, method: string, params: CdpParams, childSession?: string): Promise<CdpResult> => {
    const cdp = guest.debugger;
    const { returnByValue, ...byReference } = params;
    const answer = await cdp.sendCommand(method, byReference, childSession);
    const object = answer.result;
    if (answer.exceptionDetails || !object?.objectId) {
      if (object?.subtype === 'null') {
        object.value = null;
      }
      return answer;
    }
    if (object.type === 'function' || object.type === 'symbol') {
      return cdp.sendCommand(method, params, childSession);
    }
    const json = await cdp.sendCommand('Runtime.callFunctionOn', {
      objectId: object.objectId, functionDeclaration: 'function () { return JSON.stringify(this); }', returnByValue
    }, childSession);
    cdp.sendCommand('Runtime.releaseObject', { objectId: object.objectId }, childSession).catch(() => undefined);
    if (json.exceptionDetails) {
      throw new Error('Object reference chain is too long');
    }
    const { type, subtype } = object;
    return { ...answer, result: { type, ...(subtype && { subtype }), value: json.result.value === undefined ? {} : JSON.parse(json.result.value) } };
  };

  const settle = ({ guest }: AiPage, expression: string) => (
    guest.debugger.sendCommand('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).catch(() => undefined)
  );

  /** CDP gives no picture of a page that is not drawn, and never answers. */
  const takeScreenshot = async ({ guest }: AiPage, params: CdpParams): Promise<CdpResult> => {
    const late = async () => { await sleep(shotTimeoutMs); return null; };
    const shot = await Promise.race([guest.debugger.sendCommand('Page.captureScreenshot', params), late()]);
    if (shot) {
      return shot;
    }
    const image = await Promise.race([guest.capturePage(undefined, { stayHidden: true }), late()]);
    if (!image || image.isEmpty()) {
      throw new Error('There is no picture while the page is not drawn');
    }
    return { data: image.toPNG().toString('base64') };
  };

  /**
   * Runs a command on the page. Mouse and keys go through Electron: CDP drops keys for a page without the focus, and its mouse
   * takes the focus away from the user for good.
   */
  const deliver = async (page: AiPage, method: string, params: CdpParams, childSession?: string, isStillThere?: InputPlace['isStillThere']): Promise<CdpResult> => {
    const { guest } = page;
    if ((method === 'Runtime.evaluate' || method === 'Runtime.callFunctionOn') && params.returnByValue) {
      return evaluateInOrder(page, method, params, childSession);
    }
    if (childSession) {
      const send = async (mayPress: () => boolean = () => true) => {
        await isStillThere?.();
        if (!mayPress()) {
          return notNow;
        }
        if (!method.startsWith('Input.')) {
          return guest.debugger.sendCommand(method, params, childSession);
        }
        const isOver = new AbortController();
        const gone = once(goneChildren, childSession, { signal: isOver.signal }).then(() => ({}), () => ({}));
        return Promise.race([guest.debugger.sendCommand(method, params, childSession), gone]).finally(() => isOver.abort());
      };
      return method === 'Input.dispatchMouseEvent' && params.type === 'mousePressed' ? focusKeeper.press(guest, send) : send();
    }
    switch (method) {
      case 'Input.dispatchMouseEvent': {
        const mouse = params as unknown as MouseParams;
        const event = toMouseEvent(mouse, guest.getZoomFactor());
        if (mouse.type === 'mousePressed') {
          await focusKeeper.press(guest, async mayPress => {
            await isStillThere?.();
            return mayPress() ? sendInput(guest, [event]) : notNow;
          });
        } else {
          sendInput(guest, [event]);
        }
        await settle(page, /Moved|Wheel/.test(mouse.type) ? twoFrames : '0');
        return {};
      }
      case 'Input.dispatchKeyEvent':
        await isStillThere?.();
        focusKeeper.typing(() => sendInput(guest, toKeyEvents(params as unknown as KeyParams)));
        await settle(page, '0');
        return {};
      case 'Input.insertText':
        await guest.insertText(params.text as string);
        return {};
      case 'Page.reload':
        if (params.ignoreCache) {
          guest.reloadIgnoringCache();
        } else {
          guest.reload();
        }
        return {};
      case 'Page.captureScreenshot':
        return takeScreenshot(page, params);
      case 'Page.navigate': {
        const userAgent = userAgentFor(String(params.url));
        if (userAgent) {
          guest.setUserAgent(userAgent);
        }
        return guest.debugger.sendCommand(method, params);
      }
      default:
        return guest.debugger.sendCommand(method, params);
    }
  };

  const tellDrag = ({ guest }: AiPage, type: string, params: CdpParams, data: unknown, sessionId?: string) => (
    guest.debugger.sendCommand('Input.dispatchDragEvent', { modifiers: 0, ...params, type, data }, sessionId)
  );
  /** Tells the frame at this place that the drag is over it, or is let go there. The gate says which frame that is. */
  const stepDrag = (page: AiPage, type: 'dragOver' | 'drop', { x, y, modifiers }: CdpParams, childSession?: string): Promise<CdpResult> => {
    const drag = drags.get(page);
    return gate.around(page, 'Input.dispatchDragEvent', { type, x, y, ...(modifiers !== undefined && { modifiers }) }, childSession, async place => {
      const { sessionId = childSession, x: left = 0, y: top = 0 } = place ?? {};
      if (drag && drags.get(page) === drag) {
        const here = { x: (x as number) - left, y: (y as number) - top, ...(modifiers !== undefined && { modifiers }) };
        if (drag.over !== (sessionId ?? '')) {
          drag.over = sessionId ?? '';
          await tellDrag(page, 'dragEnter', here, drag.data, sessionId);
        }
        await tellDrag(page, 'dragOver', here, drag.data, sessionId);
        await settle(page, twoFrames);
        if (type === 'drop' && drags.get(page) === drag) {
          await tellDrag(page, 'drop', here, drag.data, sessionId);
          drag.isDropped = true;
          await settle(page, '0');
        }
      }
      return {};
    });
  };
  /** The user's own drags are not caught, and nothing stays in the hand of the AI. */
  const endDrag = async (page: AiPage): Promise<void> => {
    const drag = drags.get(page);
    if (drags.delete(page) && !page.guest.isDestroyed()) {
      if (drag && !drag.isDropped) {
        await tellDrag(page, 'dragCancel', { x: 0, y: 0 }, drag.data, drag.over || undefined).catch(() => undefined);
      }
      if (drag) {
        sendInput(page.guest, [{ type: 'mouseUp', x: farAway, y: farAway, button: 'left', clickCount: 1 }]);
      } else {
        await catchDrags(page, false);
      }
    }
  };
  /** A step of a drag with `draggable`. Null: it is a mouse command like any other. */
  const dragStep = (page: AiPage, { type, ...params }: CdpParams, childSession?: string): Promise<CdpResult> | null => {
    if (!drags.get(page)) {
      return null;
    }
    return type === 'mouseMoved' ? stepDrag(page, 'dragOver', params, childSession)
      : type === 'mouseReleased' ? stepDrag(page, 'drop', params, childSession).finally(() => endDrag(page)) : null;
  };

  const sendToPage = async (page: AiPage, method: string, params: CdpParams, childSession?: string): Promise<CdpResult> => {
    if (/^egoAutomated\./.test(method) || method === 'Page.bringToFront') {
      return {};
    }
    if (/^Target\.(getTargets|activateTarget|closeTarget)$/.test(method) || (method === 'Target.getTargetInfo' && !params.targetId)) {
      return sendToBrowser(method, { targetId: page.targetId, ...params });
    }
    const isMouse = method === 'Input.dispatchMouseEvent';
    const step = isMouse && dragStep(page, params, childSession);
    if (step) {
      return step;
    }
    if (isMouse && params.type === 'mouseMoved' && Number(params.buttons) & 1 && !drags.has(page)) {
      drags.set(page, null);
      await catchDrags(page, true);
    }
    const run = gate.around(page, method, params, childSession, ({ sessionId = childSession, x = 0, y = 0, isStillThere } = {}) => {
      const placed = x || y ? { ...params, x: (params.x as number) - x, y: (params.y as number) - y } : params;
      return deliver(page, method, placed, sessionId, isStillThere);
    });
    return isMouse && params.type === 'mouseReleased' ? run.finally(() => endDrag(page)) : run;
  };

  const answer = async (sessionId: string | undefined, method: string, params: CdpParams): Promise<CdpResult> => {
    if (!sessionId) {
      return sendToBrowser(method, params);
    }
    const page = pageBySession.get(sessionId) ?? pageByChildSession.get(sessionId);
    if (!page) {
      throw Object.assign(new Error('Session with given id not found.'), { cdpCode: -32001 });
    }
    const result = await sendToPage(page, method, params, pageByChildSession.has(sessionId) ? sessionId : undefined);
    await openings.get(page);
    if (method === 'Target.setAutoAttach') {
      tellOfChildren(page, sessionId);
    }
    return result;
  };

  const space = () => ({
    taskId: spaceName, id: spaceId, name: spaceName, createdBy: 'agent', ownership: 'agent', profileId: 'default', profileName: 'Default',
    recentTabTitles: [...pages.values()].map(({ guest }) => guest.getTitle())
  });

  const openPage = async (url: string): Promise<AiPage> => {
    const page = await addPage(await host.openTab());
    active = page;
    if (url && url !== 'about:blank') {
      await sendToPage(page, 'Page.navigate', { url });
    }
    return page;
  };

  /** The functions ego lite puts on `globalThis.ego`, by name. */
  const browserFunctions: Record<string, (...args: never[]) => Promise<unknown>> = {
    getBrowserVersion: async () => ({ version: process.versions.chrome }),
    listProfiles: async () => ({ profiles: [{ id: 'default', name: 'Default', isDefault: true }] }),
    listTaskSpaces: async () => ({ taskSpaces: hasSpace && pages.size > 0 ? [space()] : [] }),
    createTaskSpace: async () => {
      hasSpace = true;
      if (pages.size === 0) {
        await openPage('');
      }
      return space();
    },
    setAgentTaskState: async () => 'updated',
    animationHighlightMouseToPosition: async () => ({}),
    createTab: async (url: string) => {
      const { targetId } = await openPage(url);
      return { targetId, url };
    },
    listTabs: async () => ({ tabs: [...pages.values()].map((page, index) => ({ index, ...infoOf(page), active: page === active })) }),
    snapshot: async (options: SnapshotOptions = {}) => {
      if (!active) {
        throw noPage();
      }
      const page = active;
      return captureSnapshot(page, options, (...node) => gate.isSecret(page, ...node));
    }
  };

  return {
    addPage,
    /** Puts the gate on the user's tab before the AI needs it, so it learns what the page sends by itself. */
    prepare: async (guest: Electron.WebContents): Promise<void> => {
      const now = turn;
      const page = await connectPage(guest, undefined, true);
      if (now !== turn) {
        leavePage(page);
      }
    },
    pageOfGuest: (guest: Electron.WebContents): AiPage | undefined => [...pages.values()].find(page => page.guest === guest),
    /** The page with this id, else the one that was used last. */
    pageById: (targetId: string | undefined): AiPage | undefined => pages.get(targetId ?? '') ?? active,
    pages: (): AiPage[] => [...pages.values()],
    /**
     * Call at once when a page opens a new one. The SDK counts on the browser to tell of the new page before it answers the
     * next question about the old one, so those answers wait.
     */
    expectPage: (opener: AiPage, opening: Promise<unknown>): void => {
      const settled = Promise.race([opening.catch(() => undefined), sleep(openingTimeoutMs)]).then(() => {
        if (openings.get(opener) === settled) {
          openings.delete(opener);
        }
      });
      openings.set(opener, settled);
    },
    /** Starts to talk with a new SDK. It knows nothing yet of the pages. */
    connect: (deliver: (json: string) => void): void => {
      emitJson = deliver;
      discovers = false;
      hasSpace = false;
    },
    /** The AI is done with its pages: they are like any other again, and hidden ones stop drawing. Returns them. */
    endWork: (): AiPage[] => {
      const left = [...pages.values()];
      turn++;
      wanted.clear();
      emitJson = () => undefined;
      freeDialogs.forEach(free => free());
      freeDialogs.clear();
      left.forEach(page => {
        endDrag(page);
        page.sessions.clear();
        emulateFocus(page, false);
      });
      pages.clear();
      onPagesChanged();
      pageBySession.clear();
      openings.clear();
      active = undefined;
      return left;
    },
    /** Gives all pages back to the user, each as soon as what the AI did last can send nothing any more. */
    leavePages: async (): Promise<void> => { await Promise.all([...connected.values()].map(leavePage)); },
    /** The gate is on no page any more. */
    isIdle: (): boolean => connected.size === 0 && changing.size === 0,
    send: (json: string): void => {
      const { id, method, params = {}, sessionId } = JSON.parse(json) as { id: number; method: string; params?: CdpParams; sessionId?: string };
      const reply = (content: object) => emit({ id, ...(sessionId && { sessionId }), ...content });
      answer(sessionId, method, params).then(
        result => reply({ result: result ?? {} }),
        (error: Error & { cdpCode?: number }) => reply({ error: { code: error.cdpCode ?? -32000, message: String(error.message).replace(/^Error: /, '') } })
      );
    },
    call: async (method: string, args: unknown[]): Promise<unknown> => {
      const call = browserFunctions[method];
      if (!call) {
        throw new EgoBrowserError(`${method} is not available here`, 'EGO_NOT_AVAILABLE');
      }
      return call(...args as never[]);
    }
  };
}
export type EgoBridge = ReturnType<typeof createEgoBridge>;
