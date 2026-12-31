/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { keyNames } from '@/infra/webpageAi/keyNames';
import { within } from '@/infra/webpageAi/within';
import { randomBytes } from 'node:crypto';
import { BrowserWindow, webContents } from 'electron';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const pauseMs = 350;
/** Hangul stays unfinished between two keys, and losing the focus finishes it, so a syllable would break. */
const composingPauseMs = 700;
const maxWaitMs = 10_000;
/**
 * When to look whether the focus is back, after a press. It goes from process to process, and on a busy computer the news of the
 * press comes late and takes it away once more. The first look is before the AI goes on.
 */
const returnLooksMs = [30, 50, 70, 100, 150, 200];
const maxReturnMs = 5000;
const answerTimeoutMs = 400;
/** A frame of another site answers a press only when its page is through with it. The focus goes back before that. */
const slowPressMs = 100;
/** By then the page has got the mouse press of the AI, so a later one is the user's. */
const pressArrivesMs = 1000;
/** A page that never answers a press must not hold up the AIs of the other widgets. */
const maxTurnMs = 15_000;
const isolatedWorldId = 1129;
/** What `press` gets back when the user typed right before the mouse went down. */
export const notNow = Symbol('notNow');

type Input = Electron.Input;
/**
 * Where the focus of the user belongs while the AI presses. `ai`: the id of its page, which may close itself at the press. `frame`:
 * the frame of another site in the page of the owner where the user types. The focus comes back to the page, not into that frame.
 */
interface Return { ai: number; owner: Electron.WebContents; frame: Electron.WebFrameMain | null }
/** The AI that asks for a press. */
interface Asker { isStopped: () => boolean; onWait: (step: 1 | -1) => void }
type Press<T> = (mayPress: () => boolean) => Promise<T | typeof notNow>;

/**
 * The part that runs in the page of the app: it knows the element the user types in. While the focus is on its way back, nothing at
 * all counts as the place of the user, and a letter that comes to nothing goes there. The same holds for the pages the AIs work in,
 * and for the place the user has just clicked away from: a return to it that was under way can end after the click.
 */
const placeKeeper = String.raw`(name => globalThis[name] ??= (() => {
  const clickArrivesMs = 1000;
  const textElements = 'input,textarea,select,[contenteditable]';
  let place = null;
  let left = null;
  let clickedAt = 0;
  let onClicked = () => {};
  let isReturning = false;
  let aiIds = [];
  const isPlace = e => !!e && e !== document.body && e.isConnected && !e.closest('[inert]');
  const isAi = e => !!e && e !== place && e.tagName === 'WEBVIEW' && aiIds.includes(e.getWebContentsId());
  const isNothing = e => !e || e === document.body || isAi(e) || (e !== place && e === left);
  const focus = () => place.focus({ preventScroll: true });
  const onKey = e => {
    const now = document.activeElement;
    const isAstray = isAi(now) || (isReturning && isNothing(now));
    if (isAstray && isPlace(place) && place.tagName !== 'WEBVIEW' && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== 'Tab') {
      focus();
    }
  };
  /** The user chose another place, maybe while the AI was pressing. A button is no place: it may bring the user to a page. */
  const goTo = chosen => {
    left = place === chosen ? null : place;
    isReturning = true;
    place = chosen;
  };
  const onPointer = e => {
    clickedAt = Date.now();
    goTo(e.target.closest?.(textElements) ?? null);
    setTimeout(() => {
      const now = document.activeElement;
      place ??= now && now !== left && now.matches(textElements) ? now : null;
      onClicked();
    });
  };
  addEventListener('keydown', onKey, true);
  addEventListener('pointerdown', onPointer, true);
  const api = {
    /** With null, whatever has the focus is the place of the user. */
    remember: ids => {
      const now = document.activeElement;
      aiIds = ids ?? aiIds;
      if (ids === null || !isPlace(place) || !isNothing(now)) {
        place = now;
        left = null;
      } else {
        focus();
      }
      return place && place.tagName === 'WEBVIEW' ? place.getWebContentsId() : 0;
    },
    choose: id => { goTo([...document.querySelectorAll('webview')].find(e => e.getWebContentsId() === id) ?? null); },
    /** Whether the click the user made at that time, which may still be on its way here, was at a place to type. */
    clicked: at => new Promise(resolve => {
      onClicked = () => resolve(isPlace(place));
      setTimeout(onClicked, clickedAt >= at ? 0 : clickArrivesMs);
    }),
    restore: ids => {
      const now = document.activeElement;
      isReturning = true;
      aiIds = ids;
      if (!place || !place.isConnected || place === document.body) {
        if (now && now !== document.body && isNothing(now)) { now.blur(); }
        return;
      }
      if (place.tagName === 'WEBVIEW') { place.blur(); }
      focus();
    },
    look: ids => {
      const now = document.activeElement;
      aiIds = ids;
      if (!isPlace(place)) { return 'gone'; }
      if (now === place) { return document.hasFocus() ? 'here' : 'inside'; }
      return isNothing(now) ? 'lost' : 'gone';
    },
    /** The focus is back for good. From now on the user may go anywhere, also back to where they were. */
    settle: () => {
      left = null;
      isReturning = false;
    },
    forget: () => {
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onPointer, true);
      delete globalThis[name];
    }
  };
  return api;
})())`;

/** The part that runs in a frame of another site where the user types. The site may move the focus on inside the frame. */
const frameKeeper = String.raw`(name => ({
  remember: () => {
    globalThis[name] = document.activeElement;
    return document.hasFocus();
  },
  look: () => {
    const now = document.activeElement;
    const isThere = document.hasFocus() && !!now && (now !== document.body || globalThis[name] === now);
    if (isThere) { globalThis[name] = now; }
    return isThere;
  },
  restore: () => {
    window.focus();
    globalThis[name]?.focus({ preventScroll: true });
  },
  type: key => {
    window.focus();
    globalThis[name]?.focus({ preventScroll: true });
    const command = { Backspace: 'delete', Delete: 'forwardDelete', Enter: 'insertLineBreak' }[key];
    document.execCommand(command ?? 'insertText', false, command ? undefined : key);
  },
  forget: () => { delete globalThis[name]; }
}))`;
const isAlive = (frame: Electron.WebFrameMain): boolean => !frame.isDestroyed() && !frame.detached;
/** The frame of another site that has the focus in the page. */
const otherSiteFrame = (page: Electron.WebContents): Electron.WebFrameMain | null => {
  const { focusedFrame, mainFrame } = page;
  return focusedFrame && focusedFrame.processId !== mainFrame.processId ? focusedFrame : null;
};

const modifiersOf = ({ shift, control, alt, meta }: Input) => [shift && 'shift', control && 'control', alt && 'alt', meta && 'meta'].filter(Boolean) as ('shift')[];
/** Other keys move the focus or do something in the app: they are no text that went astray. */
const isText = ({ key, control, alt, meta }: Input) => !control && !alt && !meta && (key.length === 1 || /^(Enter|Backspace|Delete)$/.test(key));
const isModifier = ({ key }: Input) => /^(Control|Shift|Alt|Meta|AltGraph|CapsLock)$/.test(key);
/** Takes the user elsewhere, or may do so. The keys to edit a text do not, nor a character typed with AltGr (Ctrl+Alt). */
const isShortcut = ({ key, control, alt, meta }: Input) => (
  /^(Tab|Escape|F\d+)$/.test(key)
  || ((control || alt || meta) && !(control && alt && key.length === 1) && !/^([abciuvxyz]|Backspace|Delete|Enter|Home|End|Arrow\w+)$/i.test(key))
);
/** These stay in a web page. In the app they can lead into one. */
const isPageKey = ({ key, control, alt, meta }: Input) => /^(Tab|Escape)$/.test(key) && !control && !alt && !meta;
/** On a button or a tab of the app these open something, which can put the focus into another page. In a text they are typing. */
const mayActivate = ({ key }: Input) => /^( |Enter|Arrow\w+)$/.test(key);

/** A key for the input method (`Process`) has no letter to pass on. */
function passOn(input: Input, owner: Electron.WebContents) {
  const { type, key } = input;
  if (key === 'Process') {
    return;
  }
  const modifiers = modifiersOf(input);
  owner.sendInputEvent({ type: type === 'keyDown' ? 'keyDown' : 'keyUp', keyCode: keyNames[key] ?? key, modifiers });
  if (type === 'keyDown' && (key.length === 1 || key === 'Enter') && !input.control && !input.meta) {
    owner.sendInputEvent({ type: 'char', keyCode: key === 'Enter' ? '\r' : key, modifiers });
  }
}

/** The one keeper of an app window. The AIs of several widgets press through it one after another. */
function createWindowKeeper(appPage: Electron.WebContents) {
  const name = `f${randomBytes(6).toString('hex')}`;
  const watched = new Map<Electron.WebContents, () => void>();
  const aiPages = new Set<Electron.WebContents>();
  let users = 0;
  let lastUseAt = 0;
  let clicks = 0;
  let isComposing = false;
  let isAiTyping = false;
  /** The mouse press of an AI that is on its way to its page. */
  let aiPress: { page: Electron.WebContents; until: number } | null = null;
  let lastPress: Promise<unknown> = Promise.resolve();
  /** Until the focus is back for good. */
  let returnTo: Return | null = null;
  let returning: Promise<void> | null = null;
  /** The page of the last press, from a click of the user until it is known where that was. */
  let clickedAfter: number | null = null;
  /** The page the user types in, or null when a click or a key in the app may have brought the user elsewhere. */
  let typedIn: Electron.WebContents | null = null;
  /** The frame of another site in it where the user types. */
  let typedInFrame: Electron.WebFrameMain | null = null;

  const inAppPage = (call: string): Promise<unknown> => appPage.executeJavaScript(`(${placeKeeper})(${JSON.stringify(name)}).${call}`).catch(() => null);
  const frames = new Set<Electron.WebFrameMain>();
  const inFrame = (frame: Electron.WebFrameMain, call: string): Promise<unknown> => (
    isAlive(frame) ? frame.executeJavaScript(`(${frameKeeper})(${JSON.stringify(name)}).${call}`).catch(() => null) : Promise.resolve(null)
  );
  /** Right after a click beside the frame, the page can still name the frame. The frame itself knows better. */
  const rememberFrame = async (page: Electron.WebContents): Promise<Electron.WebFrameMain | null> => {
    const frame = page === appPage || page.isDestroyed() ? null : otherSiteFrame(page);
    if (!frame) {
      return null;
    }
    frames.add(frame);
    return await within(inFrame(frame, 'remember()'), answerTimeoutMs) === false ? null : frame;
  };
  /** The pages of the AIs that the user is not in. */
  const aiIds = () => JSON.stringify([...aiPages].filter(page => !page.isDestroyed() && page !== (returnTo?.owner ?? typedIn)).map(page => page.id));
  /** Remembers what has the focus in the app window. Its value: the id of the webview, or 0 for something of the app itself. */
  const rememberFocus = () => inAppPage(`remember(${returnTo || typedIn ? aiIds() : null})`);
  const restoreFocus = () => inAppPage(`restore(${aiIds()})`);
  /** Only the page itself knows: `isFocused()` is true for every webview of a window that has the focus. */
  const hasFocus = (page: Electron.WebContents): Promise<unknown> => (
    page.executeJavaScriptInIsolatedWorld(isolatedWorldId, [{ code: 'document.hasFocus()' }]).catch(() => null)
  );
  const isWindowInFront = (): boolean => BrowserWindow.fromWebContents(appPage)?.isFocused() !== false;
  let comingToFront: Promise<void> | null = null;
  const whenInFront = (): Promise<void> => {
    if (isWindowInFront()) {
      return Promise.resolve();
    }
    comingToFront ??= new Promise(resolve => {
      BrowserWindow.fromWebContents(appPage)?.once('focus', () => {
        comingToFront = null;
        resolve();
      });
    });
    return comingToFront;
  };
  /**
   * `gone`: the user or the app moved the focus, or hid what had it, so there is nothing to give back. `behind`: the window is
   * behind another one, so no page in it has the focus. The keys go wrong once the user comes back to it. `busy`: the page of the
   * user does not answer, and to give the focus back to a page that has it would break a syllable. `inPage`: it is back in the page,
   * but not in the frame of another site where the user types.
   */
  const lookForFocus = async (to: Return): Promise<'back' | 'lost' | 'inPage' | 'gone' | 'behind' | 'busy'> => {
    const { owner } = to;
    const where = await inAppPage(`look(${aiIds()})`) as 'here' | 'inside' | 'lost' | 'gone' | null;
    if (where === 'lost' || where === 'gone') {
      return where;
    }
    if (owner.isDestroyed()) {
      return 'gone';
    }
    if (!isWindowInFront()) {
      return 'behind';
    }
    if (owner === appPage) {
      return where === 'here' ? 'back' : 'lost';
    }
    const isThere = await within(hasFocus(owner), answerTimeoutMs);
    if (isThere !== true) {
      return isThere === false ? 'lost' : 'busy';
    }
    if (to.frame && isAlive(to.frame)) {
      return await within(inFrame(to.frame, 'look()'), answerTimeoutMs) === false ? 'inPage' : 'back';
    }
    to.frame = await rememberFrame(owner);
    return 'back';
  };
  /** Gives it back once more at each look. With `waits`, until it is seen to be there, also when that is only after the user comes back. */
  const giveBack = async (to: Return, looks: readonly number[], waits: boolean): Promise<void> => {
    let start = Date.now();
    let found: Awaited<ReturnType<typeof lookForFocus>> = 'lost';
    for (let i = 0; i < looks.length || (waits && found !== 'back' && Date.now() - start < maxReturnMs); i++) {
      await sleep(looks[Math.min(i, looks.length - 1)]);
      found = returnTo === to ? await lookForFocus(to) : 'gone';
      if (found === 'gone' || returnTo !== to) {
        return;
      }
      if (found === 'lost' || found === 'behind') {
        await restoreFocus();
      }
      if (found === 'inPage' && to.frame) {
        await inFrame(to.frame, 'restore()');
      }
      if (found === 'behind' && !waits) {
        return;
      }
      if (found === 'behind' && i >= looks.length - 1) {
        await whenInFront();
        i = -1;
        start = Date.now();
      }
    }
  };
  /** `leave` waits for all of them. */
  const holdUntil = (work: Promise<void>) => {
    const all = Promise.allSettled([returning, work]).then(() => {
      returning = returning === all ? null : returning;
    });
    returning = all;
  };
  const giveBackForGood = (to: Return) => {
    if (returnTo === to) {
      holdUntil(giveBack(to, returnLooksMs.slice(1), true).finally(() => {
        returnTo = returnTo === to ? null : returnTo;
        if (!returnTo && clickedAfter === null) {
          inAppPage('settle()');
        }
      }));
    }
  };

  /** The user puts the focus somewhere else, and is about to type there. The news of the last press can still take it from there. */
  const followClick = async (page: Electron.WebContents): Promise<void> => {
    const click = ++clicks;
    const ai = returnTo?.ai ?? clickedAfter;
    clickedAfter = ai;
    lastUseAt = Date.now();
    isComposing = false;
    returnTo = null;
    typedIn = page === appPage ? null : page;
    typedInFrame = null;
    const isPlace = page !== appPage ? inAppPage(`choose(${page.id})`).then(() => true) : inAppPage(`clicked(${Date.now()})`);
    const isGuarded = await isPlace && ai !== null && page.id !== ai;
    if (click !== clicks) {
      return;
    }
    clickedAfter = null;
    if (isGuarded && !returnTo) {
      returnTo = { ai, owner: page, frame: null };
      giveBackForGood(returnTo);
    } else if (!returnTo) {
      inAppPage('settle()');
    }
  };
  /** `isTaken`: the app itself did something for this key. */
  const followKey = (event: Electron.Event, input: Input, page: Electron.WebContents) => {
    const isDown = input.type === 'keyDown';
    if (isDown) {
      lastUseAt = Date.now();
      isComposing = input.isComposing || input.key === 'Process';
    }
    const isTaken = event.defaultPrevented;
    const isLeaving = isTaken || (isShortcut(input) && (page === appPage || !isPageKey(input)));
    const owner = returnTo?.owner ?? typedIn;
    const goal = returnTo ? returnTo.frame : typedInFrame;
    const frame = goal && isAlive(goal) ? goal : null;
    /** The focus is back in the page, but not in the frame where the user types. */
    const isBesideFrame = !!returnTo && !!frame && owner === page && isText(input) && otherSiteFrame(page) !== frame;
    const isElsewhere = !!owner && owner !== page && !owner.isDestroyed() && (aiPages.has(page) || (!!returnTo && isText(input)));
    const isStray = !isTaken && !!owner && (isElsewhere || isBesideFrame);
    if (isStray) {
      const to = returnTo ?? { ai: page.id, owner, frame };
      event.preventDefault();
      if (!frame || !isText(input)) {
        passOn(input, owner);
      } else if (isDown) {
        inFrame(frame, `type(${JSON.stringify(input.key)})`);
      }
      if (isDown && !isLeaving && !returnTo) {
        returnTo = to;
        giveBackForGood(to);
      }
      if (isDown && isElsewhere) {
        restoreFocus();
      }
    }
    if (isDown && !isModifier(input) && (isLeaving || !isStray)) {
      returnTo = isLeaving ? null : returnTo;
      const staysInFrame = !isLeaving && !isPageKey(input);
      if (returnTo && !staysInFrame) {
        returnTo.frame = null;
      }
      typedInFrame = !isStray && staysInFrame && page !== appPage ? otherSiteFrame(page) : null;
      if (typedInFrame && !returnTo) {
        rememberFrame(page);
      }
      typedIn = isLeaving || (page === appPage && mayActivate(input)) ? null : page;
    }
  };
  const watch = (page: Electron.WebContents) => {
    if (watched.has(page) || page.isDestroyed()) {
      return;
    }
    const onKey = (event: Electron.Event, input: Input) => {
      if (!isAiTyping) {
        followKey(event, input, page);
      }
    };
    /** `input-event` tells nothing about a mouse press in a frame of another site. */
    const onMouse = (_event: Electron.Event, { type }: Electron.MouseInputEvent) => {
      if (type !== 'mouseDown') {
        return;
      }
      if (aiPress?.page === page && Date.now() < aiPress.until) {
        aiPress = null;
      } else {
        holdUntil(followClick(page));
      }
    };
    const stop = () => {
      watched.delete(page);
      aiPages.delete(page);
      page.off('before-input-event', onKey);
      page.off('before-mouse-event', onMouse);
      page.off('destroyed', stop);
    };
    watched.set(page, stop);
    page.on('before-input-event', onKey);
    page.on('before-mouse-event', onMouse);
    page.once('destroyed', stop);
  };
  /** Also the pages the user is not in yet: a click on one tells that the user goes there. */
  const watchAll = () => {
    watch(appPage);
    webContents.getAllWebContents().filter(page => page.hostWebContents === appPage).forEach(watch);
  };
  const ownerOf = (id: unknown) => (typeof id === 'number' && id > 0 && webContents.fromId(id)) || appPage;
  const isTyping = (start: number) => Date.now() - lastUseAt < (isComposing ? composingPauseMs : pauseMs) && Date.now() - start < maxWaitMs;

  /** Waits until the user pauses, and tells where the user is then. `click` is out of date when the user has clicked since. */
  const findUser = async (ai: Electron.WebContents, start: number, { isStopped, onWait }: Asker) => {
    let click = clicks;
    let id = await rememberFocus();
    onWait(1);
    try {
      for (let before: unknown = null; id !== before && id !== ai.id && !isStopped();) {
        watchAll();
        while (isTyping(start) && !isStopped()) {
          await sleep(15);
        }
        before = id;
        click = clicks;
        id = await rememberFocus();
      }
    } finally {
      onWait(-1);
    }
    if (isStopped()) {
      throw new Error('Stopped by the user.');
    }
    return { id, click };
  };
  const pressIn = async <T>(ai: Electron.WebContents, press: Press<T>, asker: Asker, onDown: () => void): Promise<T> => {
    const start = Date.now();
    watchAll();
    watch(ai);
    for (;;) {
      const pending = returnTo;
      if (pending) {
        const found = await lookForFocus(pending);
        if (/lost|behind/.test(found) && returnTo === pending) {
          await restoreFocus();
        }
      }
      const { id, click } = await findUser(ai, start, asker);
      if (click !== clicks) {
        continue;
      }
      const isOnAi = id === ai.id;
      const owner = isOnAi ? ai : ownerOf(id);
      const frame = returnTo?.owner === owner && returnTo.frame ? returnTo.frame : isOnAi ? null : await rememberFrame(owner);
      const to: Return = { ai: ai.id, owner, frame };
      if (click !== clicks) {
        continue;
      }
      typedIn = owner;
      typedInFrame = frame;
      aiPages.add(ai);
      let goDown = () => {};
      const isGoingDown = new Promise<void>(resolve => { goDown = resolve; });
      const pressing = press(() => {
        const isFree = click === clicks && (isOnAi || !isTyping(start));
        if (isFree) {
          returnTo = isOnAi ? null : to;
          aiPress = { page: ai, until: Date.now() + pressArrivesMs };
          goDown();
        }
        return isFree;
      });
      await Promise.race([pressing.catch(() => null), isGoingDown.then(() => sleep(slowPressMs))]);
      if (returnTo === to) {
        await restoreFocus();
        await giveBack(to, returnLooksMs.slice(0, 1), false);
        giveBackForGood(to);
      }
      isGoingDown.then(onDown);
      const result = await pressing;
      if (result !== notNow) {
        return result;
      }
    }
  };

  return {
    enter: () => { users++; },
    follow: async (): Promise<void> => {
      watchAll();
      typedIn = ownerOf(await rememberFocus());
    },
    press: <T>(ai: Electron.WebContents, press: Press<T>, asker: Asker): Promise<T> => {
      asker.onWait(1);
      let endTurn = () => {};
      const isTurnOver = new Promise<void>(resolve => { endTurn = resolve; });
      const pressing = lastPress.then(() => {
        asker.onWait(-1);
        return pressIn(ai, press, asker, endTurn);
      }).finally(() => endTurn());
      lastPress = lastPress.then(() => within(isTurnOver, maxTurnMs));
      return pressing;
    },
    typing: (send: () => void): void => {
      isAiTyping = true;
      try {
        send();
      } finally {
        isAiTyping = false;
      }
    },
    leave: async (): Promise<void> => {
      users--;
      while (returning && users === 0) {
        await returning;
      }
      if (users === 0) {
        [...watched.values()].forEach(stop => stop());
        returnTo = null;
        typedIn = null;
        typedInFrame = null;
        aiPress = null;
        frames.forEach(frame => inFrame(frame, 'forget()'));
        frames.clear();
        inAppPage('forget()');
      }
    }
  };
}
const windowKeepers = new WeakMap<Electron.WebContents, ReturnType<typeof createWindowKeeper>>();

/**
 * Chromium moves the focus to a page the moment the mouse is pressed on it (`OnInputEventPreDispatch`), also for a press the
 * AI makes. The keeper presses while the user pauses typing, gives the focus back at once, sees to it that it comes back and
 * stays, and passes on the keys that went to the page of the AI. `appPage`: the page of the app window, which holds the webviews.
 */
export function createFocusKeeper(appPage: Electron.WebContents) {
  const keeper = windowKeepers.get(appPage) ?? createWindowKeeper(appPage);
  windowKeepers.set(appPage, keeper);
  let isIn = false;
  let stops = 0;
  let waits = 0;
  return {
    /** Starts to follow the typing of the user, so the first press knows whether to wait. */
    start: (): Promise<void> => {
      if (!isIn) {
        isIn = true;
        keeper.enter();
      }
      return keeper.follow();
    },
    /**
     * Runs a mouse press on a page of the AI without taking the focus from the user. `press` gets a function to call right before
     * the mouse goes down: when it says no, the user typed again meanwhile, and `press` returns `notNow` and is called again later.
     */
    press: <T>(ai: Electron.WebContents, press: Press<T>): Promise<T> => {
      const stopsBefore = stops;
      if (!isIn) {
        return Promise.reject(new Error('Stopped by the user.'));
      }
      return keeper.press(ai, press, { isStopped: () => stops !== stopsBefore, onWait: step => { waits += step; } });
    },
    /** A press waits until the user stops typing. */
    isWaiting: (): boolean => waits > 0,
    /** Marks the keys that `send` makes as the AI's. */
    typing: keeper.typing,
    /** Lets go of the pages, once the focus is back from the last press. */
    stop: async (): Promise<void> => {
      stops++;
      if (isIn) {
        isIn = false;
        await keeper.leave();
      }
    }
  };
}
export type FocusKeeper = ReturnType<typeof createFocusKeeper>;
