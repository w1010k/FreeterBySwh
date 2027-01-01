/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { stopBeforeQuit } from '@/infra/appQuit/appQuit';
import { app } from 'electron';
import { EventEmitter } from 'node:events';

jest.mock('electron', () => {
  const { EventEmitter: Emitter } = jest.requireActual<typeof import('node:events')>('node:events');
  return { app: Object.assign(new Emitter(), { quit: jest.fn() }) };
});

const events = app as unknown as EventEmitter;
/** As Electron does once every window is closed. Returns whether the app ends then. */
const quit = (): boolean => {
  const event = { preventDefault: jest.fn() };
  events.emit('will-quit', event);
  return event.preventDefault.mock.calls.length === 0;
};
const turn = () => new Promise(resolve => setImmediate(resolve));

describe('stopBeforeQuit()', () => {
  let hasQuit = false;
  beforeEach(() => {
    hasQuit = false;
    events.removeAllListeners();
    jest.mocked(app.quit).mockReset().mockImplementation(() => { hasQuit = quit(); });
  });
  afterEach(() => jest.restoreAllMocks());

  it('should quit only after the saves that were under way, also those that the stop started', async () => {
    const order: string[] = [];
    let save: () => void = () => undefined;
    const saved = jest.fn(() => {
      order.push('wait');
      return new Promise<void>(resolve => { save = resolve; });
    });
    stopBeforeQuit({ stop: () => order.push('stop'), saved });

    expect(quit()).toBe(false);
    await turn();
    expect(order).toEqual(['stop', 'wait']);
    expect(hasQuit).toBe(false);

    save();
    await turn();
    expect(hasQuit).toBe(true);
    expect(order).toEqual(['stop', 'wait']);
  });

  it('should keep waiting, and stop nothing twice, when the user quits again meanwhile', async () => {
    let save: () => void = () => undefined;
    const stop = jest.fn();
    const saved = jest.fn(() => new Promise<void>(resolve => { save = resolve; }));
    stopBeforeQuit({ stop, saved });

    expect([quit(), quit(), quit()]).toEqual([false, false, false]);
    save();
    await turn();
    expect(hasQuit).toBe(true);
    expect([stop.mock.calls.length, saved.mock.calls.length, jest.mocked(app.quit).mock.calls.length]).toEqual([1, 1, 1]);
  });

  it.each([
    ['a save never ends', () => new Promise(() => undefined)],
    ['the wait fails', () => Promise.reject(new Error('disk'))]
  ])('should quit after a while when %s', async (_, saved) => {
    stopBeforeQuit({ stop: () => undefined, saved, maxWaitMs: 30 });
    expect(quit()).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 60));
    expect(hasQuit).toBe(true);
  });

  it('should still wait for the saves and quit when something cannot be stopped', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const saved = jest.fn(async () => undefined);
    stopBeforeQuit({ stop: () => { throw new Error('no such process'); }, saved });
    expect(quit()).toBe(false);
    await turn();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(hasQuit).toBe(true);
  });
});
