/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiTool, AiToolResult } from '@/application/interfaces/aiAgent';
import { createEgoBridge } from '@/infra/webpageAi/egoBridge';
import { createFocusKeeper } from '@/infra/webpageAi/focusKeeper';
import { createGate } from '@/infra/webpageAi/gate';
import { createScriptRunner } from '@/infra/webpageAi/scriptRunner';
import { createWebpageAi } from '@/infra/webpageAi/webpageAi';
import { AiEvent } from '@common/base/webpageAi';
import { webContents } from 'electron';
import { EventEmitter } from 'node:events';

jest.mock('electron', () => ({ webContents: { fromId: jest.fn() }, BrowserWindow: { fromWebContents: jest.fn(() => null) } }));
jest.mock('@/infra/webpageAi/egoBridge');
jest.mock('@/infra/webpageAi/focusKeeper');
jest.mock('@/infra/webpageAi/gate');
jest.mock('@/infra/webpageAi/scriptRunner');

const settle = () => new Promise(resolve => setTimeout(resolve, 5));

interface Page { guest: Electron.WebContents; isUsers: boolean }

function setup() {
  const events: AiEvent[] = [];
  const guests = new Map<number, Electron.WebContents>();
  (webContents.fromId as jest.Mock).mockImplementation(id => guests.get(id));
  const addGuest = (id: number) => {
    const guest = Object.assign(new EventEmitter(), {
      id, isDestroyed: () => false, getType: () => 'webview', getURL: () => `https://tab${id}.test/`, getTitle: () => `Tab ${id}`,
      loadURL: jest.fn(async () => undefined), reload: jest.fn()
    }) as unknown as Electron.WebContents;
    guests.set(id, guest);
    return guest;
  };

  const gate = { allowOrigin: jest.fn(), startConversation: jest.fn(), startTurn: jest.fn(), stop: jest.fn() };
  (createGate as jest.Mock).mockReset().mockReturnValue(gate);
  const focusKeeper = { start: jest.fn(), stop: jest.fn() };
  (createFocusKeeper as jest.Mock).mockReturnValue(focusKeeper);
  let working: Page[] = [];
  const connected = new Map<Electron.WebContents, Page>();
  const connect = (guest: Electron.WebContents, isUsers: boolean) => {
    const page = connected.get(guest) ?? { guest, isUsers };
    connected.set(guest, page);
    return page;
  };
  const bridge = {
    pages: () => working,
    pageOfGuest: (guest: Electron.WebContents) => working.find(page => page.guest === guest),
    prepare: jest.fn(async (guest: Electron.WebContents) => { connect(guest, true); }),
    addPage: jest.fn(async (guest: Electron.WebContents) => {
      const page = connect(guest, false);
      working = [...working, page];
      return page;
    }),
    endWork: jest.fn(() => { working = []; }),
    leavePages: jest.fn(async () => { connected.clear(); }),
    isIdle: () => connected.size === 0,
    expectPage: jest.fn()
  };
  let openTab: () => Promise<Electron.WebContents> = async () => { throw new Error('none'); };
  (createEgoBridge as jest.Mock).mockReset().mockImplementation(({ host }) => {
    openTab = host.openTab;
    return bridge;
  });
  const runner = {
    isUsable: jest.fn(() => working.length > 0),
    run: jest.fn(async (_code: string) => ({ text: 'result', isError: false, images: [] })),
    stop: jest.fn(),
    close: jest.fn(async () => undefined),
    openSpace: jest.fn(async (guest: Electron.WebContents) => { working = [connect(guest, true)]; })
  };
  (createScriptRunner as jest.Mock).mockReset().mockResolvedValue(runner);

  const agent = { isRunning: jest.fn(() => true), prompt: jest.fn(async (_text: string) => ({})), interrupt: jest.fn(), close: jest.fn() };
  let tools: AiTool[] = [];
  let say: (text: string) => void = () => undefined;
  const agents = {
    check: jest.fn(async () => null as 'notInstalled' | null),
    start: jest.fn(async ({ tools: given, onText }) => {
      tools = given;
      say = onText;
      return agent;
    })
  };
  const ai = createWebpageAi({
    agents, files: {} as never, guide: 'guide', appPage: () => ({} as Electron.WebContents), userAgentFor: () => undefined,
    publish: (_id, event) => { events.push(event); }
  });
  const lastOf = (type: AiEvent['type']) => events.filter(event => event.type === type).pop() as never;
  const runInTurn = (code = 'x') => new Promise<AiToolResult>(resolve => {
    agent.prompt.mockImplementationOnce(async () => {
      resolve(await tools[0].run({ intent: 'Reads the page', code }));
      return {};
    });
  });
  /** A message whose turn goes on until `end`, after one script. */
  const startTurn = async (guestId: number) => {
    let end: (result: object) => void = () => undefined;
    agent.prompt.mockImplementationOnce(async () => {
      await tools[0].run({ intent: '', code: 'x' });
      return new Promise(resolve => { end = resolve; });
    });
    const sending = ai.send('w', 'a', guestId);
    await settle();
    return async (result = {}) => {
      end(result);
      await sending;
    };
  };
  return {
    ai, agent, agents, gate, bridge, focusKeeper, runner, events, guests, addGuest, lastOf, runInTurn, startTurn,
    openTab: () => openTab(), tool: () => tools[0],
    say: (text: string) => say(text)
  };
}

describe('createWebpageAi()', () => {
  it('runs nothing for a talk that needs no page, but tells the AI where the user is, and gives the tab back', async () => {
    const { ai, agent, addGuest, bridge, events } = setup();
    const guest = addGuest(7);
    await ai.send('w', ' hello ', 7);
    expect(agent.prompt).toHaveBeenCalledWith('(The user is on https://tab7.test/ ("Tab 7"). That tab is p1.)\n\nhello');
    expect(events).toEqual([{ type: 'done' }]);
    expect(createScriptRunner).not.toHaveBeenCalled();
    expect(bridge.prepare).toHaveBeenCalledWith(guest);
    expect(bridge.leavePages).toHaveBeenCalled();
    ai.closeAll();
  });

  it('tells what is missing, and does not start', async () => {
    const { ai, agents, bridge, addGuest, events } = setup();
    addGuest(7);
    agents.check.mockResolvedValueOnce('notInstalled');
    await ai.send('w', 'hello', 7);
    expect(agents.start).not.toHaveBeenCalled();
    expect(bridge.prepare).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: 'setup', problem: 'notInstalled' }, { type: 'done' }]);
    ai.closeAll();
  });

  it('works in the tab the user is looking at, without loading it again, and leaves it when it is done', async () => {
    const { ai, addGuest, gate, bridge, focusKeeper, runInTurn, runner, events } = setup();
    const guest = addGuest(7);
    runInTurn('code');
    await ai.send('w', 'read', 7);
    expect(gate.allowOrigin).toHaveBeenCalledWith('https://tab7.test/');
    expect(runner.openSpace).toHaveBeenCalledWith(guest);
    expect(runner.run).toHaveBeenCalledWith('code');
    expect(guest.loadURL).not.toHaveBeenCalled();
    expect(guest.reload).not.toHaveBeenCalled();
    expect(events.map(({ type }) => type)).toEqual(['step', 'done']);
    expect(focusKeeper.stop).toHaveBeenCalled();
    expect(runner.close).toHaveBeenCalled();
    expect(bridge.endWork).toHaveBeenCalled();
    expect(bridge.leavePages).toHaveBeenCalled();
    ai.closeAll();
  });

  it('works in the tab the user looks at with the next message, in the same conversation', async () => {
    const { ai, agent, agents, addGuest, runInTurn, runner } = setup();
    addGuest(7);
    const second = addGuest(8);
    runInTurn();
    await ai.send('w', 'a', 7);
    runInTurn();
    await ai.send('w', 'b', 8);
    expect(runner.openSpace).toHaveBeenLastCalledWith(second);
    expect(agents.start).toHaveBeenCalledTimes(1);
    expect(agent.prompt.mock.lastCall?.[0]).toContain('That tab is p1. It is another tab than before.');
    ai.closeAll();
  });

  it('works on with the same gate after a new chat, while the gate is still on the page', async () => {
    const { ai, addGuest, bridge, gate, runInTurn, runner } = setup();
    addGuest(7);
    let leave: () => void = () => undefined;
    bridge.leavePages.mockReturnValue(new Promise(resolve => { leave = resolve; }));
    runInTurn();
    await ai.send('w', 'a', 7);
    await ai.close('w');
    runInTurn();
    await ai.send('w', 'b', 7);
    leave();
    expect(createGate).toHaveBeenCalledTimes(1);
    expect(gate.startConversation).toHaveBeenCalledTimes(2);
    expect(runner.run).toHaveBeenCalledTimes(2);
    ai.closeAll();
  });

  it('ends a turn although the page never answers', async () => {
    jest.useFakeTimers();
    const { ai, addGuest, bridge, events } = setup();
    addGuest(7);
    bridge.prepare.mockReturnValueOnce(new Promise(() => undefined));
    const sending = ai.send('w', 'a', 7);
    await jest.advanceTimersByTimeAsync(20_000);
    await sending;
    expect(events).toEqual([{ type: 'done' }]);
    ai.closeAll();
    jest.useRealTimers();
  });

  it.each([['no tab', null, () => undefined], ['no guest page', 1, (guest: Electron.WebContents) => Object.assign(guest, { getType: () => 'window' })]])('says so when there is %s', async (_, guestId, change) => {
      const { ai, addGuest, runInTurn, runner } = setup();
      change(addGuest(1));
      const answer = runInTurn();
      await ai.send('w', 'read', guestId);
      expect(await answer).toMatchObject({ isError: true, text: expect.stringContaining('The tab is gone') });
      expect(runner.run).not.toHaveBeenCalled();
      ai.closeAll();
    });

  it('opens another tab from the tab it works in, and only while it works', async () => {
    const { ai, addGuest, startTurn, openTab, lastOf } = setup();
    addGuest(7);
    const other = addGuest(8);
    const end = await startTurn(7);
    const opening = openTab();
    const { requestId, openerId } = lastOf('openTab') as { requestId: number; openerId: number };
    expect(openerId).toBe(7);
    ai.tabOpened('w', requestId, 8);
    expect(await opening).toBe(other);
    const refused = openTab();
    ai.tabOpened('w', (lastOf('openTab') as { requestId: number }).requestId, null);
    await expect(refused).rejects.toThrow('could not open another tab');
    ai.stop('w');
    await expect(openTab()).rejects.toThrow('Stopped by the user');
    await end();
    ai.closeAll();
  });

  it('asks the user, and gives the gate the answer', async () => {
    const { ai, addGuest, events, lastOf, runInTurn } = setup();
    addGuest(7);
    runInTurn();
    await ai.send('w', 'send it', 7);
    const { confirm } = (createGate as jest.Mock).mock.calls[0][0];
    const answered = confirm({ kind: 'action' });
    const { ask } = lastOf('ask') as { ask: { id: number } };
    ai.answer('w', ask.id + 1, true);
    ai.answer('w', ask.id, false);
    expect(await answered).toBe(false);
    expect(events[events.length - 1]).toEqual({ type: 'askClosed', askId: ask.id, allowed: false });
    ai.closeAll();
  });

  it('stops: refuses the open question, and holds what comes after', async () => {
    const { ai, agent, addGuest, gate, runner, startTurn, lastOf } = setup();
    addGuest(7);
    const end = await startTurn(7);
    const answered = (createGate as jest.Mock).mock.calls[0][0].confirm({ kind: 'action' });
    ai.stop('w');
    expect(await answered).toBe(false);
    await settle();
    expect(agent.interrupt).toHaveBeenCalled();
    expect(gate.stop).toHaveBeenCalled();
    expect(runner.stop).toHaveBeenCalled();
    await end({ stopped: true });
    expect(lastOf('done')).toEqual({ type: 'done', stopped: true });
    ai.closeAll();
  });

  it('starts an AI program that ended again with what was said', async () => {
    const { ai, agent, agents, say } = setup();
    agent.prompt.mockImplementationOnce(async () => {
      say('It is 3.');
      return {};
    });
    await ai.send('w', 'How many?', null);
    agent.isRunning.mockReturnValue(false);
    await ai.send('w', 'And now?', null);
    expect(agents.start).toHaveBeenCalledTimes(2);
    expect(agent.prompt.mock.lastCall?.[0]).toContain('User: How many?\n\nYou: It is 3.');
    ai.closeAll();
  });

  it('leaves the tab to the user when the conversation ends', async () => {
    const { ai, agent, addGuest, gate, bridge, startTurn } = setup();
    addGuest(7);
    const end = await startTurn(7);
    await ai.close('w');
    expect(agent.close).toHaveBeenCalled();
    expect(gate.stop).toHaveBeenCalled();
    expect(bridge.leavePages).toHaveBeenCalled();
    await end();
    ai.closeAll();
  });

  it('starts no program for a conversation that was closed while it was checked', async () => {
    const { ai, agents, agent, events } = setup();
    let answer: (problem: null) => void = () => undefined;
    agents.check.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
    const first = ai.send('w', 'a', null);
    await ai.close('w');
    answer(null);
    await first;
    expect(agents.start).not.toHaveBeenCalled();

    let started: () => void = () => undefined;
    agents.start.mockImplementationOnce(() => new Promise(resolve => { started = () => resolve(agent); }));
    const second = ai.send('w', 'a', null);
    await settle();
    ai.closeAll();
    started();
    await second;
    expect(agent.close).toHaveBeenCalledTimes(1);
    expect(agent.prompt).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('makes the browser part again when it ended', async () => {
    const { ai, addGuest, agent, runner, tool } = setup();
    addGuest(7);
    agent.prompt.mockImplementationOnce(async () => {
      await tool().run({ intent: '', code: 'x' });
      runner.isUsable.mockReturnValueOnce(false);
      await tool().run({ intent: '', code: 'y' });
      return {};
    });
    await ai.send('w', 'a', 7);
    expect(createScriptRunner).toHaveBeenCalledTimes(2);
    expect(runner.run).toHaveBeenLastCalledWith('y');
    ai.closeAll();
  });

  it('tells the panel what did not leave, and loads the page again only when the user says so', async () => {
    const { ai, addGuest, events } = setup();
    const guest = addGuest(7);
    await ai.send('w', 'a', 7);
    const { onRefusedAfterwards, onUnheld } = (createGate as jest.Mock).mock.calls[0][0];
    onRefusedAfterwards({ guest }, false);
    onUnheld('stopped', { guest }, 'pay');
    expect(events.slice(-2)).toEqual([{ type: 'notSent', guestId: 7 }, { type: 'unheld', what: 'stopped', guestId: 7, content: 'pay' }]);
    expect(guest.reload).not.toHaveBeenCalled();
    ai.reload('w', 7);
    expect(guest.reload).toHaveBeenCalledTimes(1);
    const leaving = { preventDefault: jest.fn() };
    guest.emit('will-prevent-unload', leaving as never);
    expect(leaving.preventDefault).toHaveBeenCalled();
    guest.emit('did-stop-loading');
    expect(guest.listenerCount('will-prevent-unload')).toBe(0);
    ai.closeAll();
  });

  it('closes a new tab whose address the user refused, and tells it about the page that opened it', async () => {
    const { ai, addGuest, events } = setup();
    const guest = addGuest(7);
    const blank = Object.assign(addGuest(8), { getURL: () => '' });
    await ai.send('w', 'a', 7);
    (createGate as jest.Mock).mock.calls[0][0].onRefusedAfterwards({ guest: blank, opener: { guest } }, true);
    expect(events.slice(-2)).toEqual([{ type: 'notSent', guestId: 7 }, { type: 'closeTab', guestId: 8 }]);
    blank.emit('destroyed');
    ai.closeAll();
  });

  it('is only the AI that owns new windows of a tab while it works there', async () => {
    const { ai, addGuest, startTurn } = setup();
    const guest = addGuest(7);
    expect(ai.isAiPage(guest)).toBe(false);
    const end = await startTurn(7);
    expect(ai.isAiPage(guest)).toBe(true);
    const popup = Object.assign(new EventEmitter(), { webContents: addGuest(8), showInactive: jest.fn() });
    ai.popupOpened(guest, popup as unknown as Electron.BrowserWindow);
    await end();
    expect(popup.showInactive).toHaveBeenCalledTimes(1);
    expect(ai.isAiPage(guest)).toBe(false);
    ai.closeAll();
  });

  it('says nothing about a conversation that was closed', async () => {
    const { ai, agent, events, say } = setup();
    let endTurn: (result: object) => void = () => undefined;
    agent.prompt.mockImplementationOnce(() => new Promise(resolve => { endTurn = resolve; }));
    const sending = ai.send('w', 'a', null);
    await settle();
    await ai.close('w');
    say('late');
    endTurn({});
    await sending;
    expect(events).toEqual([]);
    ai.closeAll();
  });
});
