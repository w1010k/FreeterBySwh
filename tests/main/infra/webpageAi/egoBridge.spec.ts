/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createEgoBridge } from '@/infra/webpageAi/egoBridge';
import { InputPlace, PageGate } from '@/infra/webpageAi/aiPage';
import { EventEmitter } from 'node:events';

async function setup() {
  const commands: [string, Record<string, unknown>, string?][] = [];
  const cdp = Object.assign(new EventEmitter(), {
    isAttached: () => true, attach: jest.fn(), detach: jest.fn(),
    sendCommand: jest.fn(async (method: string, params: Record<string, unknown> = {}, sessionId?: string) => {
      commands.push([method, params, sessionId]);
      return {};
    })
  });
  const guest = Object.assign(new EventEmitter(), {
    debugger: cdp, isDestroyed: () => false, getOrCreateDevToolsTargetId: () => 't', getTitle: () => '', getURL: () => 'https://a.test/',
    getZoomFactor: () => 1, sendInputEvent: jest.fn()
  }) as unknown as Electron.WebContents;
  let place: InputPlace | undefined;
  const around = jest.fn(async (...[, , , , run]: Parameters<PageGate['around']>) => run(place));
  const gate = {
    attach: async () => undefined, takeOff: async () => undefined, waitUntilFree: async () => true, isActing: () => false, onEvent: () => false, around
  } as unknown as PageGate;
  const focusKeeper = { press: (_guest: unknown, press: () => Promise<unknown>) => press() } as never;
  const bridge = createEgoBridge({ host: {} as never, gate, focusKeeper, userAgentFor: () => undefined, onPagesChanged: () => undefined });
  const answers = new Map<number, (answer: { error?: { message: string } }) => void>();
  bridge.connect(json => { const { id, ...answer } = JSON.parse(json); answers.get(id)?.(answer); });
  await bridge.addPage(guest, undefined, true);
  let lastId = 0;
  const send = (method: string, params: object, sessionId?: string) => new Promise<{ error?: { message: string }; result?: { sessionId: string } }>(resolve => {
    answers.set(++lastId, resolve);
    bridge.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });
  const { result } = await send('Target.attachToTarget', { targetId: 't' });
  const mouse = (type: string, x: number, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y: 5, button: 'left', buttons, clickCount: 1 }, result?.sessionId);
  const pickUp = (what = '') => { cdp.emit('message', {}, 'Input.dragIntercepted', { data: what }); };
  const dragSteps = (withData = false) => commands.filter(([method]) => /Drag/.test(method))
    .map(([, { type, enabled, x, data }, sessionId]) => [type ?? enabled, x, sessionId, withData ? data : undefined].filter(v => v !== undefined).join(' '));
  return { bridge, guest, around, mouse, pickUp, dragSteps, putAt: (at: InputPlace) => { place = at; } };
}

describe('createEgoBridge()', () => {
  it('leaves a click and a hover alone, and catches drags only while the button is down', async () => {
    const { mouse, dragSteps } = await setup();
    await mouse('mouseMoved', 1);
    await mouse('mousePressed', 1, 1);
    await mouse('mouseReleased', 1);
    expect(dragSteps()).toEqual([]);
    await mouse('mousePressed', 1, 1);
    await mouse('mouseMoved', 9, 1);
    await mouse('mouseReleased', 9);
    expect(dragSteps()).toEqual(['true', 'false']);
  });

  it('tells the page of each step of a drag, and drops with the consent of the gate', async () => {
    const { mouse, pickUp, dragSteps, around, putAt } = await setup();
    await mouse('mousePressed', 1, 1);
    await mouse('mouseMoved', 9, 1);
    pickUp();
    putAt({ sessionId: 'frame', x: 20, y: 0 });
    await mouse('mouseMoved', 30, 1);
    await mouse('mouseReleased', 40);
    expect(dragSteps()).toEqual(['true', 'false', 'dragEnter 10 frame', 'dragOver 10 frame', 'dragOver 20 frame', 'drop 20 frame']);
    expect(around.mock.calls.filter(([, method]) => method === 'Input.dispatchDragEvent').map(([, , params]) => (params as { type: string }).type)).toEqual(['dragOver', 'drop']);
  });

  it('keeps what it holds when another drag starts meanwhile, and does not catch that one', async () => {
    const { mouse, pickUp, dragSteps } = await setup();
    await mouse('mousePressed', 1, 1);
    await mouse('mouseMoved', 9, 1);
    pickUp('ai');
    pickUp('user');
    await mouse('mouseReleased', 40);
    expect(dragSteps(true).slice(-1)).toEqual(['drop 40 ai']);
  });

  it.each(['the gate refuses the drop', 'the work ends in the middle'])('puts it back when %s', async how => {
    const { bridge, mouse, pickUp, dragSteps, around, guest } = await setup();
    await mouse('mousePressed', 1, 1);
    await mouse('mouseMoved', 9, 1);
    pickUp();
    await mouse('mouseMoved', 30, 1);
    if (how.startsWith('the gate')) {
      around.mockRejectedValueOnce(new Error('Stopped by the user.'));
      expect((await mouse('mouseReleased', 40)).error?.message).toBe('Stopped by the user.');
    } else {
      bridge.endWork();
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(dragSteps().slice(-1)).toEqual(['dragCancel 0']);
    expect(dragSteps().filter(step => /true|false/.test(step)).slice(-1)).toEqual(['false']);
    expect(dragSteps().join()).not.toContain('drop');
    expect((guest.sendInputEvent as jest.Mock).mock.lastCall?.[0]).toMatchObject({ type: 'mouseUp', x: 100_000 });
  });
});
