/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createFocusKeeper, notNow } from '@/infra/webpageAi/focusKeeper';
import { BrowserWindow, webContents } from 'electron';
import { EventEmitter } from 'node:events';

jest.mock('electron', () => ({ webContents: { fromId: jest.fn(), getAllWebContents: jest.fn(() => []) }, BrowserWindow: { fromWebContents: jest.fn() } }));

const key = (name: string, more = {}) => ({ type: 'keyDown', key: name, shift: false, control: false, alt: false, meta: false, isComposing: false, ...more });
const userId = 2;

/** The app window with the page of the user and the pages of two AIs. The user types in the first one. */
async function setup() {
  jest.useFakeTimers();
  const log: string[] = [];
  let focused = userId;
  let shown = userId;
  let isBusy = false;
  const page = (id: number) => {
    const contents = Object.assign(new EventEmitter(), {
      id, isDestroyed: jest.fn(() => false), hostWebContents: {}, mainFrame: { processId: id }, focusedFrame: { processId: id } as object,
      executeJavaScriptInIsolatedWorld: jest.fn(() => (isBusy ? new Promise(() => undefined) : Promise.resolve(focused === id))),
      sendInputEvent: jest.fn(({ type, keyCode, modifiers = [] }: Electron.KeyboardInputEvent) => {
        if (type !== 'char') {
          contents.emit('before-input-event', { preventDefault: jest.fn() }, key(String(keyCode), { type, control: modifiers.includes('control') }));
        }
      })
    });
    return contents;
  };
  const user = page(userId);
  const ai = page(3);
  const ai2 = page(4);
  const answers: Record<string, unknown> = { clicked: true };
  const app = Object.assign(page(1), {
    executeJavaScript: jest.fn(async (code: string): Promise<unknown> => {
      const [, call, argument] = /\.(\w+)\(([^()]*)\)$/.exec(code) ?? [];
      const ids: number[] = JSON.parse(argument || 'null') ?? [];
      log.push(call);
      if (call === 'choose') {
        shown = Number(argument);
      }
      if (call === 'restore') {
        focused = shown;
      }
      return call in answers ? answers[call] : call === 'remember' ? shown : call === 'look' ? (ids.includes(shown) ? 'gone' : 'inside') : undefined;
    })
  });
  const appWindow = Object.assign(new EventEmitter(), { isFocused: jest.fn(() => true) });
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(appWindow);
  const guests = [user, ai, ai2];
  guests.forEach(guest => { guest.hostWebContents = app; });
  (webContents.getAllWebContents as jest.Mock).mockReturnValue(guests);
  (webContents.fromId as jest.Mock).mockImplementation(id => guests.find(guest => guest.id === id));
  const createKeeper = () => createFocusKeeper(app as unknown as Electron.WebContents);
  const keeper = createKeeper();
  await keeper.start();
  const pressWith = (by: typeof keeper, on: typeof ai, before: () => void = () => undefined, answers_: Promise<unknown> = Promise.resolve()) => (
    by.press(on as unknown as Electron.WebContents, async mayPress => {
      before();
      if (!mayPress()) {
        return notNow;
      }
      log.push('press');
      on.emit('before-mouse-event', {}, { type: 'mouseDown' });
      focused = on.id;
      await answers_;
      return 'pressed';
    })
  );
  const press = (before?: () => void) => pressWith(keeper, ai, before);
  /** Presses, and stops the clock right after the AI may go on. */
  const pressed = async () => {
    const pressing = press();
    await jest.advanceTimersByTimeAsync(40);
    expect(await pressing).toBe('pressed');
    log.length = 0;
  };
  const type = (at: typeof user, name: string, more = {}, isTaken = false) => {
    const event = { preventDefault: jest.fn(), defaultPrevented: isTaken };
    at.emit('before-input-event', event, key(name, more));
    return event.preventDefault;
  };
  return {
    log, app, appWindow, user, ai, ai2, guests, answers, createKeeper, keeper, press, pressWith, pressed, type,
    click: (at: EventEmitter) => at.emit('before-mouse-event', {}, { type: 'mouseDown' }),
    restores: () => log.filter(call => call === 'restore').length,
    /** The news of a press comes late and takes the focus once more. */
    steal: () => { focused = ai.id; },
    focused: () => focused,
    setBusy: (is: boolean) => { isBusy = is; }
  };
}
const wait = (ms = 1500) => jest.advanceTimersByTimeAsync(ms);
const typed = (at: { sendInputEvent: jest.Mock }) => at.sendInputEvent.mock.calls.filter(([{ type }]) => type === 'char').map(([{ keyCode }]) => keyCode).join('');

describe('createFocusKeeper()', () => {
  afterEach(() => jest.useRealTimers());

  describe('giving the focus back', () => {
    it('gives it back after a press', async () => {
      const { press, restores, focused } = await setup();
      const pressing = press();
      await wait(100);
      await pressing;
      expect(restores()).toBe(1);
      expect(focused()).toBe(userId);
    });

    it('sees to it that it stays, for a while', async () => {
      const { pressed, steal, restores, focused } = await setup();
      await pressed();
      steal();
      await wait(60);
      expect(focused()).toBe(userId);
      await wait();
      expect(restores()).toBe(1);
      steal();
      await wait();
      expect(restores()).toBe(1);
    });

    it('does so before the next press too', async () => {
      const { pressed, press, steal, log } = await setup();
      await pressed();
      steal();
      const next = press();
      await wait(40);
      await next;
      expect(log.slice(0, 2)).toEqual(['look', 'restore']);
    });

    it('waits for a page that does not answer, and does not break into it', async () => {
      const { pressed, steal, restores, setBusy, focused } = await setup();
      await pressed();
      setBusy(true);
      steal();
      await wait(2000);
      expect(restores()).toBe(0);
      setBusy(false);
      await wait(2000);
      expect(focused()).toBe(userId);
    });

    it('does not keep the AI waiting for such a page', async () => {
      const { press, setBusy } = await setup();
      const pressing = press();
      await wait(1);
      setBusy(true);
      await wait(500);
      expect(await Promise.race([pressing, Promise.resolve('still waits')])).toBe('pressed');
    });

    it('looks again when the user comes back to the window', async () => {
      const { pressed, appWindow, steal, restores, log } = await setup();
      appWindow.isFocused.mockReturnValue(false);
      await pressed();
      await wait(3000);
      log.length = 0;
      steal();
      await wait(3000);
      expect(restores()).toBe(0);
      appWindow.isFocused.mockReturnValue(true);
      appWindow.emit('focus');
      await wait();
      expect(restores()).toBe(1);
    });

    it('does not wait for the page of the AI to be through with the press', async () => {
      const { keeper, ai, pressWith, focused, click, type } = await setup();
      let answer = () => {};
      const pressing = pressWith(keeper, ai, undefined, new Promise<void>(resolve => { answer = resolve; }));
      await wait(200);
      expect(focused()).toBe(userId);
      click(ai);
      expect(type(ai, 'a')).not.toHaveBeenCalled();
      answer();
      expect(await pressing).toBe('pressed');
    });

    describe('to a frame of another site in the page of the user', () => {
      const setupFrame = async () => {
        const all = await setup();
        const calls: string[] = [];
        const state = { isIn: true };
        all.user.focusedFrame = {
          processId: 99, detached: false, isDestroyed: () => false,
          executeJavaScript: async (code: string) => {
            const call = /\.(\w+\([^()]*\))$/.exec(code)?.[1] ?? '';
            calls.push(call);
            state.isIn = state.isIn || call === 'restore()';
            return call === 'look()' ? state.isIn : undefined;
          }
        };
        const pressing = all.press(() => { state.isIn = false; });
        await wait(5);
        await wait(30);
        await pressing;
        return { ...all, calls, state };
      };

      it('gives it back into the frame, not only to the page', async () => {
        const { calls, keeper } = await setupFrame();
        expect(calls).toEqual(['remember()', 'look()', 'restore()']);
        keeper.stop();
        await wait();
        expect(calls.filter(call => call === 'restore()')).toHaveLength(1);
        expect(calls[calls.length - 1]).toBe('forget()');
      });

      it('puts letters into it that come to the page of the AI, or beside it', async () => {
        const { calls, user, ai, type } = await setupFrame();
        calls.length = 0;
        type(ai, 'a');
        type(ai, 'Backspace');
        user.focusedFrame = user.mainFrame;
        expect(type(user, 'b')).toHaveBeenCalled();
        expect(calls).toEqual(['type("a")', 'type("Backspace")', 'type("b")']);
        expect(user.sendInputEvent).not.toHaveBeenCalled();
      });

      it('does so also later', async () => {
        const { calls, user, ai, type, steal } = await setupFrame();
        await wait();
        type(user, 'a');
        steal();
        calls.length = 0;
        type(ai, 'b');
        expect(calls).toEqual(['type("b")']);
        expect(user.sendInputEvent).not.toHaveBeenCalled();
      });

      it('lets the user go on to another field with Tab', async () => {
        const { calls, user, type, state } = await setupFrame();
        type(user, 'Tab');
        state.isIn = false;
        user.focusedFrame = user.mainFrame;
        calls.length = 0;
        await wait();
        expect(calls).toEqual([]);
      });
    });

    it('stops when the place is gone', async () => {
      const { pressed, steal, answers, restores } = await setup();
      await pressed();
      answers['look'] = 'gone';
      steal();
      await wait();
      expect(restores()).toBe(0);
    });
  });

  describe('waiting for the user', () => {
    it.each([['a pause in typing', {}, 350], ['a longer one while Hangul is composed', { isComposing: true }, 700]])('waits for %s', async (_, more, pause) => {
      const { log, user, press, type, keeper } = await setup();
      type(user, 'a', more);
      const pressing = press();
      await wait(pause - 50);
      expect(log).not.toContain('press');
      expect(keeper.isWaiting()).toBe(true);
      await wait(200);
      await pressing;
      expect(keeper.isWaiting()).toBe(false);
    });

    it.each(['a key', 'a click'])('waits once more for %s right before the mouse goes down', async what => {
      const { log, user, press, type, click } = await setup();
      let isFirst = true;
      const pressing = press(() => {
        if (isFirst) {
          isFirst = false;
          if (what === 'a key') { type(user, 'a'); } else { click(user); }
        }
      });
      await wait(300);
      expect(log).not.toContain('press');
      await wait(200);
      await pressing;
      expect(log.filter(call => call === 'press')).toHaveLength(1);
    });

    it('gives up when the AI is stopped, and does not come back to life', async () => {
      const { user, app, keeper, press, type, log } = await setup();
      type(user, 'a');
      const pressing = press();
      const failed = expect(pressing).rejects.toThrow('Stopped');
      await wait(50);
      keeper.stop();
      await wait();
      await failed;
      await expect(press()).rejects.toThrow('Stopped');
      expect(log).not.toContain('press');
      expect(app.listenerCount('before-input-event') + user.listenerCount('before-input-event')).toBe(0);
    });
  });

  describe('following the user', () => {
    it.each(['a page', 'the app'])('guards the place in %s where the user clicked', async where => {
      const { app, ai2: page, pressed, click, steal, restores, log } = await setup();
      await pressed();
      click(where === 'a page' ? page : app);
      await wait(1);
      steal();
      await wait();
      expect(log).toContain(where === 'a page' ? 'choose' : 'clicked');
      expect(restores()).toBeGreaterThan(0);
    });

    it('guards it also after a double click', async () => {
      const { app, pressed, click, steal, restores } = await setup();
      await pressed();
      click(app);
      click(app);
      await wait(1);
      steal();
      await wait();
      expect(restores()).toBeGreaterThan(0);
    });

    it('leaves the user where they clicked when that is no place to type', async () => {
      const { app, pressed, click, steal, restores, answers } = await setup();
      await pressed();
      answers['clicked'] = false;
      click(app);
      steal();
      await wait();
      expect(restores()).toBe(0);
    });

    it('leaves the user in the page of the AI once they click there, or were there', async () => {
      const { ai, user, pressed, press, click, steal, restores, type, log } = await setup();
      await pressed();
      click(ai);
      steal();
      expect(type(ai, 'a')).not.toHaveBeenCalled();
      await wait();
      expect(restores()).toBe(0);
      log.length = 0;
      const next = press();
      await wait(40);
      await next;
      expect(restores()).toBe(0);
      expect(type(ai, 'b')).not.toHaveBeenCalled();
      expect(user.sendInputEvent).not.toHaveBeenCalled();
    });

    it('keeps the place of a click that comes while it asks for the old one', async () => {
      const { app, ai, pressed, press, click, restores } = await setup();
      await pressed();
      await wait();
      const run = app.executeJavaScript.getMockImplementation() as (code: string) => Promise<unknown>;
      app.executeJavaScript.mockImplementationOnce(async code => {
        const old = await run(code);
        click(ai);
        return old;
      });
      const next = press();
      await wait();
      await next;
      expect(restores()).toBe(0);
    });

    it.each([[1000, 'later'], [40, 'right after a press']])('follows a key that brings the user to the page of the AI (%i ms, %s)', async ms => {
      const { app, user, ai, press, type, steal, restores, log } = await setup();
      const pressing = press();
      await wait(ms);
      await pressing;
      type(user, 'Control', { control: true });
      type(user, 'Tab', { control: true });
      type(user, 'Tab', { type: 'keyUp', control: true });
      type(user, 'Control', { type: 'keyUp' });
      steal();
      log.length = 0;
      expect(type(app, 'f')).not.toHaveBeenCalled();
      type(app, 'Enter');
      expect(type(ai, 'a')).not.toHaveBeenCalled();
      await wait();
      expect(restores()).toBe(0);
    });

    it('goes on guarding after a key that edits', async () => {
      const { user, pressed, type, steal, focused } = await setup();
      await pressed();
      type(user, 'Backspace', { control: true });
      type(user, 'Tab');
      steal();
      await wait();
      expect(focused()).toBe(userId);
    });
  });

  describe('passing on keys', () => {
    it('passes on what comes to the page of the AI or to the app meanwhile, but not a key of the AI', async () => {
      const { app, user, ai, keeper, pressed, type } = await setup();
      await pressed();
      expect(type(ai, 'a')).toHaveBeenCalled();
      keeper.typing(() => expect(type(ai, 'b')).not.toHaveBeenCalled());
      expect(type(app, 'c')).toHaveBeenCalled();
      expect(type(app, 'Escape')).not.toHaveBeenCalled();
      expect(typed(user)).toBe('ac');
    });

    it('does so also later, and then gives the focus back', async () => {
      const { user, ai, pressed, steal, type, focused } = await setup();
      await pressed();
      await wait();
      steal();
      expect(type(ai, 'a')).toHaveBeenCalled();
      expect(focused()).toBe(userId);
      expect(typed(user)).toBe('a');
    });

    it('passes on what comes to the page the user has just clicked away from', async () => {
      const { pressed, click, type, user, app, answers } = await setup();
      await pressed();
      click(app);
      await wait(5);
      expect(type(user, 'a')).toHaveBeenCalled();
      expect(type(app, 'b')).not.toHaveBeenCalled();
      expect(typed(app)).toBe('a');
      answers.look = 'here';
      await wait();
      expect(type(user, 'c')).not.toHaveBeenCalled();
    });

    it('passes on Enter as a new line and the arrows by the names Electron knows, and nothing for the input method', async () => {
      const { user, ai, pressed, type, focused, steal } = await setup();
      await pressed();
      type(ai, 'Enter');
      type(ai, 'ArrowLeft');
      expect(user.sendInputEvent.mock.calls.map(([{ type: kind, keyCode }]) => [kind, keyCode])).toEqual([['keyDown', 'Return'], ['char', '\r'], ['keyDown', 'Left']]);
      steal();
      type(ai, 'Process');
      expect(user.sendInputEvent).toHaveBeenCalledTimes(3);
      expect(focused()).toBe(userId);
    });

    it('does not pass on a key the app took, and lets the user go where it brings them', async () => {
      const { user, ai, pressed, type, steal, restores } = await setup();
      await pressed();
      type(ai, 'Tab', { control: true }, true);
      steal();
      await wait();
      expect(user.sendInputEvent).not.toHaveBeenCalled();
      expect(restores()).toBe(0);
    });

    it('passes on another shortcut without holding the user there', async () => {
      const { user, ai, pressed, type, steal, restores } = await setup();
      await pressed();
      type(ai, 'l', { control: true });
      expect(user.sendInputEvent).toHaveBeenCalledTimes(1);
      steal();
      await wait();
      expect(restores()).toBe(1);
    });
  });

  describe('the AIs of several widgets', () => {
    it('press one after another, and none takes the press of another for a click of the user', async () => {
      const { ai, ai2, createKeeper, keeper, pressWith, focused, type, user, log } = await setup();
      const other = createKeeper();
      await other.start();
      const both = [pressWith(keeper, ai), pressWith(other, ai2)];
      await wait();
      expect(await Promise.all(both)).toEqual(['pressed', 'pressed']);
      expect(log).not.toContain('choose');
      expect(focused()).toBe(userId);
      type(ai, 'a');
      type(ai2, 'b');
      expect(typed(user)).toBe('ab');
      keeper.stop();
      await wait();
      expect(user.listenerCount('before-input-event')).toBe(1);
      other.stop();
      await wait();
      expect(user.listenerCount('before-input-event')).toBe(0);
    });
  });

  it('does not hold up the AI of another widget when a page never answers', async () => {
    const { ai, ai2, createKeeper, keeper, pressWith } = await setup();
    const other = createKeeper();
    await other.start();
    pressWith(keeper, ai, undefined, new Promise(() => undefined));
    const next = pressWith(other, ai2);
    await wait();
    expect(await next).toBe('pressed');
  });

  describe('letting go', () => {
    it('follows nobody after it stops', async () => {
      const { app, user, keeper, log } = await setup();
      await keeper.stop();
      await keeper.stop();
      expect(app.listenerCount('before-input-event') + user.listenerCount('before-input-event')).toBe(0);
      expect(log[log.length - 1]).toBe('forget');
    });

    it('still guards the focus, or a click, when the AI is done right after the press', async () => {
      const { ai, ai2: page, keeper, press, click, steal, focused } = await setup();
      const pressing = press();
      await wait(5);
      click(page);
      await wait(40);
      await pressing;
      keeper.stop();
      await wait(100);
      steal();
      await wait(300);
      expect(focused()).toBe(page.id);
      await wait();
      expect(ai.listenerCount('before-input-event')).toBe(0);
    });

    it('lets go also when the page of the AI closed itself at the press', async () => {
      const { ai, user, keeper, pressed } = await setup();
      await pressed();
      Object.defineProperty(ai, 'id', { get: () => { throw new Error('Object has been destroyed'); } });
      ai.isDestroyed.mockReturnValue(true);
      ai.emit('destroyed');
      keeper.stop();
      await wait();
      expect(user.listenerCount('before-input-event')).toBe(0);
    });
  });
});
