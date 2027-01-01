/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ElementFacts } from '@/application/webpageAi/elementFacts';
import { AiPage, InputPlace } from '@/infra/webpageAi/aiPage';
import { createGate } from '@/infra/webpageAi/gate';
import { countUnholdable, guardNatives } from '@/infra/webpageAi/nativeGuard';
import { webContents } from 'electron';
import { EventEmitter } from 'node:events';
import { fixtureElementFacts } from '../../application/webpageAi/fixtures/elementFacts';

jest.mock('electron', () => ({ webContents: { getAllWebContents: jest.fn(() => []), fromId: jest.fn(), fromFrame: jest.fn((frame: { owner: unknown }) => frame.owner) } }));

jest.mock('@/infra/webpageAi/nativeGuard');

const site = 'https://app.test';
type Request = Electron.OnBeforeRequestListenerDetails;
const sendButton = fixtureElementFacts({ text: 'Send', name: 'Send', url: `${site}/room`, context: [{ label: 'Message', value: 'Hi', kind: 'text' }] });

interface Start { drafts?: string[]; startUrl?: string; isUsers?: boolean; isGuarded?: boolean; open?: number }
async function setup(facts: Partial<ElementFacts> = {}, { drafts = [], startUrl = `${site}/room`, isUsers = true, isGuarded = true, open = 0 }: Start = {}) {
  (guardNatives as jest.Mock).mockResolvedValue(isGuarded);
  (countUnholdable as jest.Mock).mockResolvedValue(open);
  let url = startUrl;
  let typed = drafts;
  let shown: ElementFacts = { ...sendButton, ...facts };
  let isSame = true;
  let around = { text: '', isItem: false, file: '' };
  let addsLine = false;
  let secrets = { some: false, shown: false };
  const commands: string[] = [];
  const sendCommand = jest.fn(async (method: string, params: Record<string, unknown>, _sessionId?: string) => {
    commands.push(method);
    switch (method) {
      case 'Page.getFrameTree': return { frameTree: { frame: { id: 'f', loaderId: 'l' } } };
      case 'Page.createIsolatedWorld': return { executionContextId: 9 };
      case 'DOM.getNodeForLocation':
        if (params.y !== 1001) {
          throw new Error('No node found at given location');
        }
        return { backendNodeId: 1, frameId: 'f' };
      case 'Page.getLayoutMetrics': return { cssLayoutViewport: { pageX: 0, pageY: 1000 } };
      case 'DOM.describeNode': return { node: { backendNodeId: 1 } };
      case 'DOM.resolveNode': return { object: { objectId: 'node' } };
      case 'Runtime.evaluate': return { result: { objectId: 'api' } };
      case 'Runtime.callFunctionOn': {
        const method = /this\.(\w+)/.exec(String(params.functionDeclaration))?.[1] ?? '';
        const values: Record<string, unknown> = { facts: shown, typed: [], same: isSame, filledSecrets: secrets, drafts: typed, around, hasNewLine: addsLine, placeName: 'Done' };
        return { result: { value: values[method] ?? null } };
      }
      default: return {};
    }
  });
  const guest = Object.assign(new EventEmitter(), {
    id: 7, debugger: { sendCommand }, session: {}, opener: null, getURL: () => url, getTitle: () => 'Team chat', isDestroyed: () => false, isFocused: () => false, stop: jest.fn()
  }) as unknown as Electron.WebContents;
  const page: AiPage = { guest, isUsers, targetId: 't', sessions: new Set(), children: new Map() };
  let decide: (request: Request) => Promise<boolean> = async () => true;
  let decideOther: (request: Request) => true | Promise<boolean> = () => true;
  const requests = {
    add: jest.fn((added: Electron.WebContents, decider: typeof decide, other: typeof decideOther) => {
      if (added === guest) {
        decide = decider;
        decideOther = other;
      }
    }),
    remove: jest.fn()
  };
  const confirm = jest.fn(async (_question: object) => true);
  const onRefusedAfterwards = jest.fn();
  const onUnheld = jest.fn();
  const gate = createGate({ requests, confirm, note: jest.fn(), onRefusedAfterwards, onUnheld });
  await gate.attach(page);
  gate.startTurn();
  const pressed = jest.fn();
  const run = jest.fn(async ({ isStillThere }: InputPlace = {}) => {
    await isStillThere?.();
    pressed();
    return { ran: true };
  });
  const command = (method: string, params: Record<string, unknown> = {}) => gate.around(page, method, params, undefined, run);
  const click = () => command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1, y: 1 });
  const requestOf = (text: string, more: object = {}) => ({
    id: 1, method: 'POST', url: `${site}/api/messages`, resourceType: 'xhr', uploadData: [{ bytes: Buffer.from(JSON.stringify({ text })), type: 'rawData' }], ...more
  }) as unknown as Request;
  const post = (text: string) => decide(requestOf(text));
  const get = (path: string, resourceType: string, id = 1) => decide({ id, method: 'GET', url: site + path, resourceType } as unknown as Request);
  const postTo = (path: string, more: object = {}) => decide(requestOf('', { url: site + path, ...more }));
  const postElsewhere = (text: string, more: object) => decideOther(requestOf(text, more));
  const startWay = () => guest.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, initiator: {} } as never);
  const goTo = (next: string) => {
    startWay();
    url = next;
    guest.emit('did-navigate', {} as never, next, 200, 'OK');
  };
  const type = (...texts: string[]) => { typed = texts; };
  const told = (news: object, sessionId?: string) => {
    const { name } = sendCommand.mock.calls.find(([method]) => method === 'Runtime.addBinding')?.[1] as { name: string };
    gate.onEvent(page, 'Runtime.bindingCalled', { name, payload: JSON.stringify(news), executionContextId: 1 }, sessionId);
  };
  const leave = async () => {
    const isFree = await gate.waitUntilFree(page);
    if (isFree) {
      await gate.takeOff(page);
    }
    return isFree;
  };
  const sent = (sessionId: string) => sendCommand.mock.calls.filter(([, , to]) => to === sessionId);
  const evaluated = () => sendCommand.mock.calls.filter(([method]) => method === 'Runtime.evaluate').map(([, params]) => String(params.expression));
  const show = (more: Partial<ElementFacts>) => { shown = { ...shown, ...more }; };
  const surround = (text: string, isItem = true, file = '') => { around = { text, isItem, file }; };
  const enterAddsLine = () => { addsLine = true; };
  const replace = () => { isSame = false; };
  const fillSecrets = (more: Partial<typeof secrets>) => { secrets = { ...secrets, ...more }; };
  return {
    replace, surround, enterAddsLine, fillSecrets, pressed, requests, gate, page, confirm, run, command, click, post, postTo, sent, get, postElsewhere,
    commands, onRefusedAfterwards, onUnheld, show, startWay, goTo, type, told, evaluated, leave
  };
}

describe('createGate()', () => {
  it('asks before a button that sends, with the values of the page', async () => {
    const { click, confirm, run } = await setup();
    await click();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'action', target: 'Send', page: `${site}/room`, fields: [{ label: 'Message', value: 'Hi', kind: 'text' }], changed: false
    }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does nothing after a refusal until the user says something new', async () => {
    const { gate, click, confirm, run, post } = await setup();
    confirm.mockResolvedValueOnce(false);
    await expect(click()).rejects.toThrow('The user refused');
    await expect(click()).rejects.toThrow('The user refused');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    gate.startTurn();
    await click();
    expect(await post('Hi')).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('asks again when the page changed while the user was asked', async () => {
    const { click, confirm, show } = await setup();
    confirm.mockImplementationOnce(async () => {
      show({ context: [{ label: 'Message', value: 'Pay Bob', kind: 'text' }] });
      return true;
    });
    await click();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ changed: true, fields: [{ label: 'Message', value: 'Pay Bob', kind: 'text' }] }));
  });

  it('holds what a harmless looking button sends, and drops it when the user refuses', async () => {
    const { click, confirm, post, onRefusedAfterwards, page } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    expect(await post('Hello')).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'outgoing', target: 'Continue', sends: [{ method: 'POST', to: `${site}/api/messages`, data: '{"text":"Hello"}' }]
    }));
    expect(onRefusedAfterwards).toHaveBeenCalledWith(page, false);
  });

  it.each([
    ['the SDK picks from a list', 'Runtime.callFunctionOn', { functionDeclaration: 'function selectOptionsForAction(choices) {}', objectId: 'node' }],
    ['the SDK sets a date', 'Runtime.callFunctionOn', { functionDeclaration: 'function fillPreparation(value, clearFirst) {}', objectId: 'node' }],
    ['the focus moves', 'Runtime.callFunctionOn', { functionDeclaration: 'function focusElementForAction() {}', objectId: 'node' }],
    ['the mouse moves', 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }]
  ])('holds what the page sends when %s', async (_, method, params) => {
    const { command, confirm, post, run } = await setup({ tag: 'select', text: 'a b', name: 'Status', picks: true, context: [] });
    await command(method, params);
    expect(run).toHaveBeenCalledTimes(1);
    confirm.mockResolvedValueOnce(false);
    expect(await post('Hello')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('presses nothing that it cannot read', async () => {
    const { command, run } = await setup();
    await expect(command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1, y: 5000 })).rejects.toThrow('nothing to press');
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1, y: 5000 });
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    ['mouse', 'Input.dispatchMouseEvent', { type: 'mousePressed', x: 1, y: 1 }], ['Enter key', 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter' }]
  ])('does not press the %s when something else is there after the answer', async (_, method, params) => {
    const { command, confirm, replace, pressed, post } = await setup({ editable: method.includes('Key') });
    confirm.mockImplementationOnce(async () => {
      replace();
      return true;
    });
    await expect(command(method, params)).rejects.toThrow('The page changed');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(pressed).not.toHaveBeenCalled();
    expect(await post('from the page')).toBe(true);
  });

  it('remembers what was done on a page while the AI works on another one', async () => {
    const { gate, click, confirm, post, page, run } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    const other: AiPage = { ...page, isUsers: false, guest: Object.assign(new EventEmitter(), page.guest, { id: 8 }) as unknown as Electron.WebContents };
    await gate.attach(other);
    await gate.around(other, 'Page.navigate', { url: `${site}/other` }, undefined, run);
    confirm.mockResolvedValueOnce(false);
    expect(await post('Hello')).toBe(false);
  });

  it('takes no picture of a filled card field, and reads nothing with code while a password is filled in', async () => {
    const { gate, page, command, fillSecrets } = await setup();
    fillSecrets({ some: true });
    await expect(gate.evaluate(page, '() => 1', true, [])).rejects.toThrow('password or card field');
    await command('Page.captureScreenshot');
    fillSecrets({ shown: true });
    await expect(command('Page.captureScreenshot')).rejects.toThrow('Pictures are off');
  });

  it('lets go what the page sends without the AI', async () => {
    const { gate, page, post, confirm, click } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    expect(await post('from the page')).toBe(true);
    await click();
    gate.usedByUser(page);
    expect(await post('from the user')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('leaves passwords, files and the clipboard to the user', async () => {
    const { command, run } = await setup({ tag: 'input', secret: true, editable: true });
    await expect(command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a' })).rejects.toThrow('password');
    await expect(command('Input.insertText', { text: 'a' })).rejects.toThrow();
    await expect(command('DOM.setFileInputFiles')).rejects.toThrow('Files');
    expect(run).not.toHaveBeenCalled();
    const text = await setup({ tag: 'input', editable: true });
    await expect(text.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', modifiers: 2 })).rejects.toThrow('clipboard');
  });

  it('asks once before another site opens, with the whole address', async () => {
    const { command, confirm, gate } = await setup();
    gate.allowOrigin('https://known.test/x');
    await command('Page.navigate', { url: `${site}/other` });
    await command('Page.navigate', { url: 'https://known.test/y' });
    expect(confirm).not.toHaveBeenCalled();
    await command('Page.navigate', { url: 'https://evil.test/?q=secret' });
    await command('Page.navigate', { url: 'https://evil.test/2' });
    expect(confirm.mock.calls).toEqual([[expect.objectContaining({ kind: 'visit', page: 'https://evil.test/?q=secret' })]]);
    await command('Page.navigate', { url: `${site}/orders/3/delete` });
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'visit', page: `${site}/orders/3/delete` }));
    await expect(command('Page.navigate', { url: 'file:///C:/secret.txt' })).rejects.toThrow('Only http');
  });

  it('asks before it says OK to a question of the page', async () => {
    const { gate, page, command, confirm, commands, run } = await setup();
    gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'Delete all?' });
    confirm.mockResolvedValueOnce(false);
    await expect(command('Page.handleJavaScriptDialog', { accept: true })).rejects.toThrow('refused');
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'dialog', dialog: 'Delete all?' }));
    expect(commands).toContain('Page.handleJavaScriptDialog');
    expect(run).not.toHaveBeenCalled();
  });

  it('leaves a page only when nothing of the AI waits there, also when the user goes on in it', async () => {
    const { leave, gate, page, click, post, confirm, requests } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    let answer: (isAllowed: boolean) => void = () => undefined;
    confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    await click();
    const held = post('Hello');
    const leaving = leave();
    gate.usedByUser(page);
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(requests.remove).not.toHaveBeenCalled();
    answer(false);
    expect(await held).toBe(false);
    expect(await leaving).toBe(true);
    expect(requests.remove).toHaveBeenCalledWith(page.guest);
  });

  it('leaves at once after it only typed, and takes its hook out of the page', async () => {
    const { leave, gate, page, command, requests, evaluated } = await setup({ tag: 'textarea', editable: true, text: '', name: 'Message' });
    gate.onEvent(page, 'Runtime.executionContextCreated', { context: { id: 3, auxData: { isDefault: true } } });
    await command('Input.insertText', { text: 'Hi' });
    await leave();
    expect(requests.remove).toHaveBeenCalledWith(page.guest);
    expect(evaluated().pop()).toContain('"remove"');
  });

  it('stays for what a click does later, although the AI typed after it', async () => {
    const { leave, gate, page, click, command, show, requests } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    show({ tag: 'textarea', editable: true, text: '', name: 'Message' });
    await command('Input.insertText', { text: 'Hi' });
    const leaving = leave();
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(requests.remove).not.toHaveBeenCalled();
    gate.usedByUser(page);
    expect(await leaving).toBe(true);
  });

  it.each([
    ['an address', 'Page.navigate', { url: `${site}/go` }], ['a reload', 'Page.reload', {}], ['a click', 'Input.dispatchMouseEvent', { type: 'mousePressed', x: 1, y: 1 }]
  ])('stays for where the page that the AI opened with %s goes on to by itself, until the user touches it', async (_, method, params) => {
    const { leave, gate, page, command, get, goTo, confirm, requests } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await command(method, params);
    goTo(`${site}/go`);
    const leaving = leave();
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(requests.remove).not.toHaveBeenCalled();
    expect(await get('/item/3', 'mainFrame', 2)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    expect(await get('/item/delete?id=3', 'mainFrame', 3)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    gate.usedByUser(page);
    expect(await leaving).toBe(true);
    expect(requests.remove).toHaveBeenCalledWith(page.guest);
  });

  it('stays on a page that the AI opened no longer than what it does by itself may be the AI\'s', async () => {
    const { leave, command, goTo, requests } = await setup();
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    const leaving = leave();
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(requests.remove).not.toHaveBeenCalled();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 10_000);
    expect(await leaving).toBe(true);
    clock.mockRestore();
  });

  it.each([
    ['the user opened', async () => undefined],
    ['the user let the AI open, so where it leads on to is not asked about', async (command: (method: string, params: object) => Promise<unknown>) => { await command('Page.navigate', { url: `${site}/boardDelete.do?no=3` }); }]
  ])('leaves at once a page that %s', async (_, open) => {
    const { leave, command, goTo, requests } = await setup();
    await open(command as never);
    goTo(`${site}/boardDelete.do?no=3`);
    const leaving = leave();
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(requests.remove).toHaveBeenCalledTimes(1);
    expect(await leaving).toBe(true);
  });

  it('stays when the AI comes back before it has left', async () => {
    const { leave, gate, page, click, requests } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    const leaving = leave();
    await gate.attach(page);
    expect(await leaving).toBe(false);
    expect(requests.remove).not.toHaveBeenCalled();
  });

  it('forgets a refusal of the message before when a question of it is answered late', async () => {
    const { gate, click, post, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    let answer: (isAllowed: boolean) => void = () => undefined;
    confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    await click();
    const held = post('Hello');
    await new Promise(resolve => setTimeout(resolve, 200));
    gate.startTurn();
    answer(false);
    expect(await held).toBe(false);
    await expect(click()).resolves.toEqual({ ran: true });
  });

  it.each([['another page', 'Page.navigate', { url: `${site}/other` }], ['a reload', 'Page.reload', {}]])('does not leave the text of the user for %s, unless it is gone from there', async (_, method, params) => {
      const { command, run, type } = await setup({}, { drafts: ['half a letter'] });
      await expect(command(method, params)).rejects.toThrow('typed');
      type('half a letter, and what the AI added');
      await expect(command(method, params)).rejects.toThrow('typed');
      expect(run).not.toHaveBeenCalled();
      type('');
      await command(method, params);
      expect(run).toHaveBeenCalledTimes(1);
    });

  it('keeps a link from taking the page away while the text of the user is there', async () => {
    const { click, page, gate } = await setup({ text: 'Next', name: 'Next', context: [] }, { drafts: ['half a letter'] });
    const goAway = () => {
      const event = { preventDefault: jest.fn() };
      page.guest.emit('will-navigate', event as never, `${site}/other` as never, false as never, true as never, 1, 1);
      return event.preventDefault.mock.calls.length;
    };
    expect(goAway()).toBe(0);
    await click();
    expect(goAway()).toBe(1);
    expect(gate.takeNews()).toEqual([expect.stringContaining('typed')]);
    expect(gate.takeNews()).toEqual([]);
  });

  it('opens a first site without a question from an empty tab, but not an address that does something, and asks for the next', async () => {
    const { command, confirm, goTo } = await setup({}, { startUrl: 'about:blank' });
    await command('Page.navigate', { url: 'https://first.test/' });
    expect(confirm).not.toHaveBeenCalled();
    await command('Page.navigate', { url: 'https://first.test/orders/3/delete' });
    expect(confirm).toHaveBeenCalledTimes(1);
    goTo('https://first.test/');
    await command('Page.navigate', { url: 'https://second.test/' });
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it.each(['mainFrame', 'subFrame', 'script', 'image', 'stylesheet', 'xhr'])('asks before a %s whose address says that it deletes something', async type => {
    const { page, click, get, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    expect(await get('/item/delete?id=3', type)).toBe(true);
    await click();
    expect(await get('/item/3', type)).toBe(true);
    expect(await get('/img/delete.png', type)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    expect(await get('/item/delete?id=4', type)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', sends: [{ method: 'GET', to: `${site}/item/delete?id=4`, data: '' }] }));
    expect((page.guest.stop as jest.Mock).mock.calls).toHaveLength(type === 'mainFrame' ? 1 : 0);
  });

  it('asks once for an address that the AI opens, also when it leads on, but not for another one that a new site leads to', async () => {
    const { command, confirm, get, goTo } = await setup();
    await command('Page.navigate', { url: `${site}/boardDelete.do?no=3` });
    expect(await get('/boardDelete.do?no=3', 'mainFrame')).toBe(true);
    expect(await get('/board/delete_ok.do?no=3', 'mainFrame')).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    goTo(`${site}/board`);
    await command('Page.navigate', { url: `${site}/go/3` });
    expect(await get('/go/3', 'mainFrame', 2)).toBe(true);
    confirm.mockResolvedValueOnce(false);
    expect(await get('/item/delete?id=3', 'mainFrame', 2)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('asks once about what a page tries again and again after the same action', async () => {
    const { gate, click, confirm, get } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    confirm.mockResolvedValue(false);
    gate.startTurn();
    expect(await get('/item/delete?id=3', 'image')).toBe(false);
    expect(await get('/item/delete?id=3', 'image')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('asks where a page that the AI opened goes on to by itself, unless the way there was allowed', async () => {
    const { gate, page, command, confirm, get, goTo } = await setup();
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    expect(gate.isActing(page)).toBe(true);
    confirm.mockResolvedValueOnce(false);
    expect(await get('/item/delete?id=3', 'mainFrame')).toBe(false);
    gate.startTurn();
    await command('Page.navigate', { url: `${site}/boardDelete.do?no=3` });
    goTo(`${site}/boardDelete.do?no=3`);
    expect(await get('/board/delete_ok.do?no=3', 'mainFrame', 2)).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(2);
    gate.usedByUser(page);
    expect(gate.isActing(page)).toBe(false);
  });

  it.each([['a form', 'mainFrame'], ['a request', 'xhr']])('asks about %s that the page the AI opened sends by itself, only when its name says for sure that it cannot be undone', async (_, resourceType) => {
    const { gate, page, command, goTo, postTo, confirm } = await setup();
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    for (const path of ['/login.do', '/saml/acs', '/g/collect', '/api/sendHeartbeat', '/common/deleteSession.do', '/api/messages', '/x7']) {
      expect(await postTo(path, { resourceType })).toBe(true);
    }
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    expect(await postTo('/board/delete.do', { resourceType })).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', sends: [expect.objectContaining({ to: `${site}/board/delete.do` })] }));
    gate.startTurn();
    gate.usedByUser(page);
    expect(await postTo('/board/delete.do', { resourceType })).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    '/member/secession.do', '/api/checkout', '/api/transfers', '/mail/send.do', '/api/purchase', '/member/memberOut.do'
  ])('asks about %s after a click of the AI, though not when the page that it opened sends that by itself', async path => {
    const own = await setup();
    await own.command('Page.navigate', { url: `${site}/go` });
    own.goTo(`${site}/go`);
    expect(await own.postTo(path)).toBe(true);
    expect(own.confirm).not.toHaveBeenCalled();
    const { click, command, goTo, postTo, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    await click();
    confirm.mockResolvedValueOnce(false);
    expect(await postTo(path)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', target: 'Continue' }));
  });

  it('asks about that also when its name is known only from that list, and while the AI types on the page', async () => {
    const { command, goTo, postTo, confirm } = await setup({ tag: 'textarea', editable: true, text: '', name: 'Message' });
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    confirm.mockResolvedValue(false);
    expect(await postTo('/api/account/deactivate')).toBe(false);
    const typing = await setup({ tag: 'textarea', editable: true, text: '', name: 'Message' });
    await typing.command('Page.navigate', { url: `${site}/go` });
    typing.goTo(`${site}/go`);
    await typing.command('Input.insertText', { text: 'Hi' });
    typing.confirm.mockResolvedValue(false);
    expect(await typing.postTo('/api/messages')).toBe(true);
    expect(await typing.postTo('/appr/approve.do')).toBe(false);
  });

  it('does not count the time that the user reads the question: what was refused stays refused when the page tries again', async () => {
    const { gate, page, command, goTo, postTo, confirm } = await setup();
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    const opened = Date.now();
    const clock = jest.spyOn(Date, 'now');
    let second: Promise<boolean> | undefined;
    confirm.mockImplementationOnce(async () => {
      clock.mockReturnValue(opened + 15_000);
      second = postTo('/board/cancel.do');
      return false;
    });
    confirm.mockResolvedValue(false);
    expect(await postTo('/board/delete.do')).toBe(false);
    expect(await postTo('/board/delete.do')).toBe(false);
    expect(await second).toBe(false);
    clock.mockReturnValue(opened + 26_000);
    expect(await postTo('/board/delete.do')).toBe(true);
    gate.startTurn();
    confirm.mockImplementationOnce(async () => {
      expect(gate.isActing(page)).toBe(false);
      return false;
    });
    await expect(command('Page.navigate', { url: 'https://other.test/' })).rejects.toThrow('refused');
    clock.mockRestore();
  });

  it('asks about what the AI does next on a page that the user allowed, also after that page went on by itself', async () => {
    const { command, click, goTo, get, confirm, show } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await command('Page.navigate', { url: `${site}/boardDelete.do?no=3` });
    goTo(`${site}/boardDelete.do?no=3`);
    goTo(`${site}/list`);
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    expect(await get('/board/delete_ok.do?no=3', 'mainFrame', 2)).toBe(true);
    show({ url: `${site}/list` });
    await click();
    confirm.mockClear();
    confirm.mockResolvedValueOnce(false);
    expect(await get('/item/delete?id=4', 'mainFrame', 3)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('asks about what the page that the AI opened sends also after the mouse moved there, and refuses it without a question after a stop', async () => {
    const { gate, command, goTo, postTo, confirm } = await setup();
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    confirm.mockResolvedValueOnce(false);
    expect(await postTo('/api/account/deactivate')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    gate.startTurn();
    gate.stop();
    expect(await postTo('/api/account/deactivate', { id: 2 })).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  describe('on a page that the AI opened', () => {
    const openPage = async (facts: Partial<ElementFacts> = { text: 'Continue', name: 'Continue', context: [] }, path = '/go') => {
      const opened = await setup(facts);
      await opened.command('Page.navigate', { url: site + path });
      opened.goTo(site + path);
      return opened;
    };
    const hover = { type: 'mouseMoved', x: 1, y: 1 };

    it('asks about what comes after the AI typed, though the user allowed something that the page sent by itself', async () => {
      const { click, command, show, postTo, confirm } = await openPage();
      expect(await postTo('/board/delete.do')).toBe(true);
      await click();
      show({ tag: 'textarea', editable: true, text: '', name: 'Message' });
      await command('Input.insertText', { text: 'Hi' });
      confirm.mockClear();
      confirm.mockResolvedValueOnce(false);
      expect(await postTo('/item/remove.do')).toBe(false);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['did nothing there', null, {}], ['moved the mouse', 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }], ['typed', 'Input.insertText', { text: 'Hi' }]
    ])('asks once when the page asks with its own box first, after the AI %s', async (_, method, params) => {
      const { gate, page, command, postTo, confirm } = await openPage({ tag: 'textarea', editable: true, text: '', name: 'Message' });
      if (method) {
        await command(method, params);
      }
      await new Promise(resolve => setTimeout(resolve, 5));
      gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'Delete?' });
      await command('Page.handleJavaScriptDialog', { accept: true });
      expect(await postTo('/board/delete.do', { resourceType: 'mainFrame' })).toBe(true);
      expect(confirm.mock.calls).toEqual([[expect.objectContaining({ kind: 'dialog' })]]);
    });

    it.each([[false], [true]])('asks about a box of the page also after the user allowed something else that the page sent (the mouse moved there: %s)', async isHovered => {
      const { gate, page, command, postTo, confirm } = await openPage();
      if (isHovered) {
        await command('Input.dispatchMouseEvent', hover);
      }
      expect(await postTo('/board/delete.do')).toBe(true);
      gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'Transfer 500?' });
      confirm.mockResolvedValueOnce(false);
      await expect(command('Page.handleJavaScriptDialog', { accept: true })).rejects.toThrow('refused');
      expect(confirm).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['that the user allowed to open', '/boardDelete.do?no=1', 0], ['opened long before', '/go', 11_000], ['opened some time before', '/go', 6_000]
    ])('sends nothing that cannot be undone after the user refused in the box of a page %s', async (_, path, ms) => {
      const { gate, page, command, get, postTo, confirm, onRefusedAfterwards } = await openPage(undefined, path);
      const start = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(start + ms);
      gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'Delete?' });
      confirm.mockClear();
      confirm.mockResolvedValueOnce(false);
      await expect(command('Page.handleJavaScriptDialog', { accept: true })).rejects.toThrow('refused');
      clock.mockReturnValue(start + ms + 6_000);
      const answers = [await postTo('/board/delete.do'), await postTo('/board/delete.do', { id: 2, resourceType: 'mainFrame' }), await get('/item/delete?id=4', 'mainFrame', 5), await postTo('/login.do', { id: 3 })];
      expect(answers).toEqual([false, false, false, true]);
      expect(onRefusedAfterwards).toHaveBeenCalled();
      expect(confirm).toHaveBeenCalledTimes(1);
      gate.usedByUser(page);
      const ofUser = await postTo('/board/delete.do', { id: 4 });
      clock.mockRestore();
      expect(ofUser).toBe(true);
    });

    it('asks once about a save that the user allowed in the box of the page after the mouse moved there', async () => {
      const { gate, page, command, postTo, confirm } = await openPage();
      await command('Input.dispatchMouseEvent', hover);
      gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'Save?' });
      await command('Page.handleJavaScriptDialog', { accept: true });
      expect(await postTo('/board/save.do')).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('asks once about what the page does in two steps, though the AI typed there before', async () => {
      const { command, show, postTo, confirm } = await openPage();
      show({ tag: 'textarea', editable: true, text: '', name: 'Message' });
      await command('Input.insertText', { text: 'Hi' });
      await new Promise(resolve => setTimeout(resolve, 5));
      expect(await postTo('/board/delete.do')).toBe(true);
      expect(await postTo('/board/deleteFiles.do')).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it.each([['moves the mouse', async () => undefined], ['answers a box of the page', async (gate: ReturnType<typeof createGate>, page: AiPage, command: (method: string, params: object) => Promise<unknown>) => {
      gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'alert', message: 'Moving on' });
      await command('Page.handleJavaScriptDialog', { accept: true });
    }]])('counts the time anew for a page that opens when the AI %s long after its click', async (_, act) => {
      const { gate, page, click, command, goTo, postTo, confirm } = await openPage();
      await click();
      const start = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(start + 12_000);
      await command('Input.dispatchMouseEvent', hover);
      await act(gate, page, command as never);
      goTo(`${site}/next`);
      confirm.mockResolvedValue(false);
      const answer = await postTo('/board/delete.do');
      clock.mockRestore();
      expect(answer).toBe(false);
    });

    it('counts the time anew for a page that opens when the mouse moves, and keeps what the user said', async () => {
      const { command, goTo, postTo, confirm } = await openPage();
      const start = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(start + 9_000);
      await command('Input.dispatchMouseEvent', hover);
      goTo(`${site}/next`);
      clock.mockReturnValue(start + 11_000);
      confirm.mockResolvedValue(false);
      const answer = await postTo('/board/delete.do');
      clock.mockRestore();
      expect(answer).toBe(false);
    });

    it('does not ask again about a way that the user allowed because the mouse moved there', async () => {
      const { command, goTo, postTo, confirm } = await openPage({}, '/boardDelete.do?no=3');
      await command('Input.dispatchMouseEvent', hover);
      goTo(`${site}/step2`);
      expect(await postTo('/board/delete_ok.do')).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('presses nothing while the user reads a question about what the page sent', async () => {
      const { click, postTo, confirm, pressed } = await openPage();
      let answer: (isAllowed: boolean) => void = () => undefined;
      confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
      const held = postTo('/board/delete.do');
      await new Promise(resolve => setTimeout(resolve, 200));
      pressed.mockClear();
      const pressing = click();
      pressing.catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve, 200));
      expect(pressed).not.toHaveBeenCalled();
      answer(false);
      expect(await held).toBe(false);
      await expect(pressing).rejects.toThrow('refused');
      expect(pressed).not.toHaveBeenCalled();
    });
  });

  it('takes a page that goes on by itself long after the AI did something there for the user\'s, but not one that only loads slowly', async () => {
    const { gate, page, command, startWay, goTo, postTo, confirm } = await setup();
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start + 300_000);
    goTo(`${site}/room`);
    expect(gate.isActing(page)).toBe(false);
    expect(await postTo('/board/delete.do')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    clock.mockRestore();

    const slow = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await slow.click();
    slow.startWay();
    const slowClock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 15_000);
    slow.page.guest.emit('did-navigate', {} as never, `${site}/next`, 200, 'OK');
    expect(slow.gate.isActing(slow.page)).toBe(true);
    slowClock.mockRestore();
    startWay();
  });

  it('counts the time of two questions about one action until the last one is answered', async () => {
    const { gate, page, click, command, postTo, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now');
    const answers: ((isAllowed: boolean) => void)[] = [];
    confirm.mockImplementation(() => new Promise(resolve => { answers.push(resolve); }));
    const held = postTo('/x7');
    await new Promise(resolve => setTimeout(resolve, 200));
    gate.onEvent(page, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'Delete?' });
    const dialog = command('Page.handleJavaScriptDialog', { accept: true });
    dialog.catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(answers).toHaveLength(2);
    clock.mockReturnValue(start + 2_000);
    answers[0](true);
    await held;
    clock.mockReturnValue(start + 15_000);
    answers[1](false);
    await expect(dialog).rejects.toThrow('refused');
    confirm.mockResolvedValue(false);
    expect(await postTo('/x8')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(3);
    clock.mockRestore();
  });

  it('leaves a page in time while a question about another one stays open', async () => {
    const { gate, page, command, goTo, postTo, confirm, leave, run } = await setup();
    await command('Page.navigate', { url: `${site}/go` });
    goTo(`${site}/go`);
    const guest = Object.assign(new EventEmitter(), page.guest, { id: 8, getURL: () => `${site}/other` }) as unknown as Electron.WebContents;
    const other: AiPage = { ...page, isUsers: false, guest };
    await gate.attach(other);
    await gate.around(other, 'Page.navigate', { url: `${site}/other` }, undefined, run);
    guest.emit('did-navigate', {} as never, `${site}/other`, 200, 'OK');
    let answer: (isAllowed: boolean) => void = () => undefined;
    confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    const held = postTo('/board/delete.do');
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(confirm).toHaveBeenCalledTimes(1);
    const opened = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(opened + 9_000);
    expect(gate.isActing(other)).toBe(true);
    clock.mockReturnValue(opened + 10_001);
    expect(gate.isActing(other)).toBe(false);
    expect(gate.isActing(page)).toBe(true);
    expect(await gate.waitUntilFree(other)).toBe(true);
    expect(gate.askedMs()).toBeGreaterThan(9_000);
    clock.mockRestore();
    answer(false);
    expect(await held).toBe(false);
    gate.usedByUser(page);
    expect(await leave()).toBe(true);
  });

  it('stays after a click for as long as the user read the question more: what was refused does not leave after it', async () => {
    const { gate, page, click, postTo, confirm, requests, leave } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now');
    confirm.mockImplementationOnce(async () => {
      clock.mockReturnValue(start + 12_000);
      return false;
    });
    expect(await postTo('/x7')).toBe(false);
    expect(await postTo('/x7')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    const leaving = leave();
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(requests.remove).not.toHaveBeenCalled();
    clock.mockReturnValue(start + 24_000);
    expect(await leaving).toBe(true);
    expect(requests.remove).toHaveBeenCalledWith(page.guest);
    expect(gate.isAsking()).toBe(false);
    clock.mockRestore();
  });

  it('does not ask about what a page sends by itself when the user opened it, or allowed the way to it', async () => {
    const users = await setup();
    users.goTo(`${site}/go`);
    expect(await users.postTo('/board/delete.do')).toBe(true);
    expect(users.confirm).not.toHaveBeenCalled();
    const allowed = await setup();
    await allowed.command('Page.navigate', { url: `${site}/boardDelete.do?no=3` });
    allowed.goTo(`${site}/boardDelete.do?no=3`);
    expect(await allowed.postTo('/board/delete_ok.do', { resourceType: 'mainFrame' })).toBe(true);
    expect(allowed.confirm).toHaveBeenCalledTimes(1);
  });

  it('asks also when the page that the AI opened gets to such an address by way of another page, but not after the user touched it or 10 seconds', async () => {
    const openTwo = async () => {
      const opened = await setup();
      await opened.command('Page.navigate', { url: `${site}/go` });
      opened.goTo(`${site}/go`);
      opened.goTo(`${site}/second`);
      opened.goTo(`${site}/third`);
      opened.confirm.mockResolvedValue(false);
      return opened;
    };
    const first = await openTwo();
    expect(await first.get('/item/3', 'mainFrame')).toBe(true);
    expect(await first.get('/item/delete?id=3', 'mainFrame', 2)).toBe(false);
    expect(first.confirm).toHaveBeenCalledTimes(1);

    const touched = await openTwo();
    touched.gate.usedByUser(touched.page);
    touched.goTo(`${site}/fourth`);
    expect(await touched.get('/item/delete?id=3', 'mainFrame', 2)).toBe(true);

    const late = await openTwo();
    const opened = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(opened + 9_000);
    late.goTo(`${site}/fourth`);
    clock.mockReturnValue(opened + 10_001);
    expect(late.gate.isActing(late.page)).toBe(false);
    expect(await late.get('/item/delete?id=3', 'mainFrame', 2)).toBe(true);
    clock.mockRestore();
  });

  it('asks about a change that a click nobody understood makes after the AI typed', async () => {
    const { click, command, show, confirm, post } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    show({ tag: 'textarea', editable: true, text: '', name: 'Message' });
    await command('Input.insertText', { text: 'Hi' });
    confirm.mockResolvedValueOnce(false);
    expect(await post('from the click')).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', target: 'Continue' }));
  });

  it('lets an allowed address open only by the way that was allowed: not by what the AI does next', async () => {
    const { command, click, confirm, get } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await command('Page.navigate', { url: `${site}/boardDelete.do?no=3` });
    expect(await get('/boardDelete.do?no=3', 'mainFrame')).toBe(true);
    await click();
    confirm.mockResolvedValueOnce(false);
    expect(await get('/boardDelete.do?no=3', 'mainFrame', 2)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('keeps an answer for what the page still sends when the AI goes on to another page', async () => {
    const { command, click, confirm, post } = await setup();
    await click();
    await command('Page.navigate', { url: `${site}/other` });
    expect(await post('Hi')).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('asks about such an address after the AI only typed, too', async () => {
    const { command, confirm, get } = await setup({ tag: 'textarea', editable: true, text: '', name: 'Message' });
    await command('Input.insertText', { text: 'Hi' });
    confirm.mockResolvedValueOnce(false);
    expect(await get('/del.php?no=3', 'mainFrame')).toBe(false);
  });

  it('learns such an address when the page asks for it by itself again and again', async () => {
    const { click, confirm, get } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    for (const n of [1, 2, 3]) {
      expect(await get(`/event/send?e=alive&n=${n}`, 'image')).toBe(true);
    }
    await click();
    expect(await get('/event/send?e=alive&n=4', 'image')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    expect(await get('/event/send?e=paid&n=4', 'image')).toBe(false);
  });

  it('takes a way that neither the page nor the AI started for the user\'s', async () => {
    const { page, click, confirm, get } = await setup({ text: 'Continue', name: 'Continue', context: [] });
    await click();
    page.guest.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false, initiator: null } as never);
    expect(await get('/item/delete?id=3', 'mainFrame')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([['a function it cannot stop', { isGuarded: false }], ['a connection it cannot hold', { open: 1 }]])('asks before what it does not understand on a page with %s', async (_, start) => {
      const { click, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] }, start);
      await click();
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'action', reason: 'What this page sends cannot be held' }));
    });

  describe('a call of a function the page kept from before', () => {
    const captured = { captured: 4, channel: 'ws', url: 'wss://app.test/ws', text: '{"op":"pay"}', isStopped: false };

    it('is cut off after an action, and told to the user and the AI', async () => {
      const { gate, page, click, told, evaluated, onUnheld, commands } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      await click();
      told(captured);
      gate.onEvent(page, 'Debugger.paused', {});
      await new Promise(resolve => setTimeout(resolve));
      expect(evaluated().pop()).toContain('"drop",4');
      expect(commands.pop()).toBe('Debugger.resume');
      expect(onUnheld).toHaveBeenCalledWith('stopped', page, '{"op":"pay"}');
      expect(gate.takeNews()).toEqual([expect.stringContaining('stopped')]);
    });

    it('goes on when it is not from the AI, or the user allowed it', async () => {
      const { gate, page, click, told, evaluated, onUnheld, commands } = await setup();
      told(captured);
      gate.onEvent(page, 'Debugger.paused', {});
      await click();
      told(captured);
      gate.onEvent(page, 'Debugger.paused', {});
      await new Promise(resolve => setTimeout(resolve));
      expect(evaluated().some(expression => expression.includes('"drop"'))).toBe(false);
      expect(commands.filter(method => method === 'Debugger.resume')).toHaveLength(2);
      expect(onUnheld).not.toHaveBeenCalled();
    });
  });

  describe('what others of the same site send after an action', () => {
    const otherTab = (id: number, more: object = {}) => Object.assign(new EventEmitter(), { id, session: {}, opener: null, getURL: () => `${site}/two`, isDestroyed: () => false, isLoadingMainFrame: () => false, ...more });
    const setTabs = (...tabs: ReturnType<typeof otherTab>[]) => {
      (webContents.getAllWebContents as jest.Mock).mockReturnValue(tabs);
      (webContents.fromId as jest.Mock).mockImplementation(id => tabs.find(tab => tab.id === id));
    };
    const unclear = { method: 'POST', url: `${site}/x7`, uploadData: [{ bytes: Buffer.from('1'), type: 'rawData' }] };
    afterEach(() => setTabs());

    it('is asked about for a worker that tabs share', async () => {
      const { click, postElsewhere, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      expect(postElsewhere('', { ...unclear, referrer: `${site}/worker.js` })).toBe(true);
      await click();
      confirm.mockResolvedValueOnce(false);
      expect(await postElsewhere('', { ...unclear, url: `${site}/x8`, referrer: `${site}/worker.js` })).toBe(false);
      expect(postElsewhere('', { ...unclear, referrer: 'https://b.test/worker.js' })).toBe(true);
    });

    it('is asked about once for the socket of such a worker, also when the page came to the site later, and not once the user pressed something there', async () => {
      const { gate, page, click, told, confirm, goTo, commands, evaluated } = await setup({ text: 'Continue', name: 'Continue', context: [] }, { startUrl: 'about:blank' });
      const tab = otherTab(9, { session: page.guest.session });
      setTabs(tab);
      gate.onEvent(page, 'Target.targetCreated', { targetInfo: { type: 'shared_worker', targetId: 'w', url: `${site}/worker.js` } });
      expect(commands).not.toContain('Target.attachToTarget');
      goTo(`${site}/room`);
      expect(commands.filter(method => method === 'Target.attachToTarget')).toHaveLength(1);
      gate.onEvent(page, 'Target.attachedToTarget', { sessionId: 'S', targetInfo: { type: 'shared_worker', url: `${site}/worker.js` }, waitingForDebugger: false });
      await click();
      confirm.mockResolvedValueOnce(false);
      told({ id: 1, channel: 'ws', url: 'wss://app.test', text: '{"op":"delete"}' }, 'S');
      await new Promise(resolve => setTimeout(resolve, 200));
      expect(confirm).toHaveBeenCalledTimes(1);
      tab.emit('input-event', {}, { type: 'mouseDown' });
      told({ id: 2, channel: 'ws', url: 'wss://app.test', text: '{"op":"delete"}' }, 'S');
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(evaluated().pop()).toContain('"answer",2,true');
    });

    it('is asked about also when that worker starts again with the page, and it is not left standing still', async () => {
      const { gate, page, click, told, confirm, sent } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      const turn = () => new Promise(resolve => setTimeout(resolve, 20));
      gate.onEvent(page, 'Target.attachedToTarget', { sessionId: 'S', targetInfo: { type: 'shared_worker', url: `${site}/worker.js` }, waitingForDebugger: false });
      await turn();
      const before = sent('S').length;
      expect(gate.onEvent(page, 'Inspector.targetReloadedAfterCrash', {}, 'S')).toBe(true);
      await turn();
      const methods = sent('S').slice(before).map(([method]) => method);
      expect(methods).toContain('Runtime.addBinding');
      expect(methods.indexOf('Runtime.runIfWaitingForDebugger')).toBeGreaterThan(methods.lastIndexOf('Runtime.evaluate'));
      expect(methods.lastIndexOf('Runtime.evaluate')).toBeGreaterThan(-1);
      await click();
      confirm.mockResolvedValueOnce(false);
      told({ id: 1, channel: 'ws', url: 'wss://app.test', text: '{"op":"delete"}' }, 'S');
      await new Promise(resolve => setTimeout(resolve, 200));
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('does not give the answer about the worker before to a message of the one that started since', async () => {
      const { gate, page, click, told, confirm, evaluated } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      gate.onEvent(page, 'Target.attachedToTarget', { sessionId: 'S', targetInfo: { type: 'shared_worker', url: `${site}/worker.js` }, waitingForDebugger: false });
      await click();
      let answer: (isAllowed: boolean) => void = () => undefined;
      confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
      told({ id: 1, channel: 'ws', url: 'wss://app.test', text: '{"op":"delete"}' }, 'S');
      await wait(200);
      gate.onEvent(page, 'Inspector.targetReloadedAfterCrash', {}, 'S');
      await wait(20);
      answer(true);
      await wait(20);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(evaluated().filter(expression => expression.includes('"answer",1'))).toEqual([]);
      told({ id: 1, channel: 'ws', url: 'wss://app.test', text: '{"op":"delete"}' }, 'S');
      await wait(20);
      expect(evaluated().filter(expression => expression.includes('"answer",1,true'))).toHaveLength(1);
    });

    it('puts no hook into a worker that starts while the gate goes: nobody would answer it', async () => {
      const { gate, page, leave, sent } = await setup();
      gate.onEvent(page, 'Target.attachedToTarget', { sessionId: 'S', targetInfo: { type: 'shared_worker', url: `${site}/worker.js` }, waitingForDebugger: false });
      await new Promise(resolve => setTimeout(resolve, 20));
      const before = sent('S').length;
      const leaving = leave();
      gate.onEvent(page, 'Inspector.targetReloadedAfterCrash', {}, 'S');
      await leaving;
      gate.onEvent(page, 'Target.attachedToTarget', { sessionId: 'N', targetInfo: { type: 'worker', url: `${site}/new.js` }, waitingForDebugger: true });
      await new Promise(resolve => setTimeout(resolve, 20));
      const scripts = sent('S').slice(before).filter(([method]) => method === 'Runtime.evaluate').map(([, params]) => String(params.expression));
      expect(scripts.pop()).toContain('"remove"');
      expect(sent('S').slice(-1)[0][0]).toBe('Runtime.runIfWaitingForDebugger');
      expect(sent('N').map(([method]) => method)).toEqual(['Runtime.runIfWaitingForDebugger']);
    });

    it('leaves no such worker standing still when the gate goes, for the debugger does not free it', async () => {
      const { gate, page, leave, sent } = await setup();
      const isFreed = () => sent('S').slice(-1)[0][0] === 'Runtime.runIfWaitingForDebugger';
      gate.onEvent(page, 'Target.attachedToTarget', { sessionId: 'S', targetInfo: { type: 'shared_worker', url: `${site}/worker.js` }, waitingForDebugger: false });
      await new Promise(resolve => setTimeout(resolve, 20));
      const before = sent('S').length;
      await leave();
      expect(sent('S').length).toBeGreaterThan(before);
      expect(isFreed()).toBe(true);
      const left = sent('S').length;
      expect(gate.onEvent(page, 'Inspector.targetReloadedAfterCrash', {}, 'S')).toBe(true);
      expect(sent('S').length).toBe(left + 1);
      expect(isFreed()).toBe(true);
    });

    it('is asked about for another tab when it surely changes something, and not after the user pressed something there', async () => {
      const { page, click, postElsewhere, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      const tab = otherTab(9, { session: page.guest.session });
      setTabs(tab);
      const remove = { method: 'DELETE', webContentsId: 9 };
      await click();
      expect(postElsewhere('', { ...unclear, webContentsId: 9 })).toBe(true);
      confirm.mockResolvedValueOnce(false);
      expect(await postElsewhere('', remove)).toBe(false);
      tab.emit('input-event', {}, { type: 'mouseDown' });
      expect(postElsewhere('', remove)).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('is taken for the user\'s when it leaves another tab a moment after the user typed there, though the AI did something since', async () => {
      const { page, click, postElsewhere, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      const tab = otherTab(9, { session: page.guest.session });
      setTabs(tab);
      await click();
      tab.emit('input-event', {}, { type: 'keyDown' });
      await new Promise(resolve => setTimeout(resolve, 5));
      await click();
      expect(postElsewhere('', { method: 'DELETE', webContentsId: 9 })).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('is asked about for a window that the page opened', async () => {
      const { page, click, postElsewhere, confirm } = await setup({ text: 'Continue', name: 'Continue', context: [] });
      setTabs(otherTab(9, { session: page.guest.session, opener: { owner: page.guest } }));
      await click();
      confirm.mockResolvedValueOnce(false);
      expect(await postElsewhere('', { ...unclear, webContentsId: 9 })).toBe(false);
    });
  });

  it('stops a press that waited for its turn', async () => {
    const { gate, click, run, pressed } = await setup();
    run.mockImplementationOnce(async ({ isStillThere } = {}) => {
      gate.stop();
      await isStillThere?.();
      pressed();
      return { ran: true };
    });
    await expect(click()).rejects.toThrow('Stopped by the user');
    expect(pressed).not.toHaveBeenCalled();
  });

  it('lets the mouse go somewhere else when the user stops between the press and the release', async () => {
    const { gate, click, command, run } = await setup();
    await click();
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1, y: 1 });
    expect(run).toHaveBeenLastCalledWith({ sessionId: undefined, x: 0, y: 0 });
    await click();
    gate.stop();
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1, y: 1 });
    expect(run.mock.lastCall?.[0]?.x).toBeGreaterThan(10_000);
  });

  it('asks again for what comes long after the answer', async () => {
    const { click, confirm, post } = await setup();
    await click();
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 31_000);
    confirm.mockResolvedValueOnce(false);
    const answer = await post('Hello');
    clock.mockRestore();
    expect(answer).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('stops at once, and gives the page back to the user', async () => {
    const { leave, gate, page, click, post, requests } = await setup();
    gate.stop();
    await expect(click()).rejects.toThrow('Stopped by the user');
    await leave();
    expect(requests.remove).toHaveBeenCalledWith(page.guest);
    expect(await post('from the user')).toBe(true);
  });

  describe('what is around the target', () => {
    it('is shown with the question, and with what is held after the action', async () => {
      const first = await setup();
      first.surround('Kim 18,000');
      await first.click();
      const about = [{ label: 'Text around it', value: 'Kim 18,000', kind: 'long' }, { label: 'Page title', value: 'Team chat', kind: 'text' }];
      expect(first.confirm).toHaveBeenCalledWith(expect.objectContaining({ how: 'press', about }));

      const { click, surround, post, confirm } = await setup({ text: '', name: '', tag: 'img', context: [] });
      surround('report of May', true, 'x1.gif');
      await click();
      await post('Hello');
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
        kind: 'outgoing', target: '', about: expect.arrayContaining([{ label: 'Its picture', value: 'x1.gif', kind: 'text' }])
      }));
    });

    const changeWhileAsked = async (texts: string[], isItem = true) => {
      const { click, surround, confirm, pressed } = await setup();
      surround(texts[0], isItem);
      let i = 0;
      confirm.mockImplementation(async () => {
        i++;
        surround(texts[Math.min(i, texts.length - 1)], isItem);
        return true;
      });
      await click();
      expect(pressed).toHaveBeenCalledTimes(1);
      return confirm.mock.calls.length;
    };

    it('is asked about again when the button stands in another row by now, or the sum is another one', async () => {
      expect(await changeWhileAsked(['Kim 18,000', 'Lee 18,000'])).toBe(2);
      expect(await changeWhileAsked(['Kim 18,000', 'Kim 81,000'])).toBe(2);
      expect(await changeWhileAsked(['Order 1001', 'Order 1002', 'Order 1003', 'Order 1003'])).toBe(3);
      expect(await changeWhileAsked(['1시간 이용권', '3시간 이용권'])).toBe(2);
      expect(await changeWhileAsked(['30분 전신 마사지', '60분 전신 마사지'])).toBe(2);
      expect(await changeWhileAsked(['새 녹음 12분 30초', '새 녹음 45분 10초'])).toBe(2);
      expect(await changeWhileAsked(['새 녹음 00:12:30', '새 녹음 00:45:10'])).toBe(2);
    });

    it('is not pressed at all when it never stops changing', async () => {
      await expect(changeWhileAsked(['Samsung 70,000', 'Samsung 70,100', 'Samsung 70,200', 'Samsung 70,300'])).rejects.toThrow('keeps changing on the page');
    });

    it('is not asked about again for a time that passes, or what is no row', async () => {
      expect(await changeWhileAsked(['Kim 3초 전', 'Kim 15초 전'])).toBe(1);
      expect(await changeWhileAsked(['Lee just now', 'Lee 2 min ago'])).toBe(1);
      expect(await changeWhileAsked(['Sale 남은 시간 3분 12초', 'Sale 남은 시간 2분 58초'])).toBe(1);
      expect(await changeWhileAsked(['some chat', 'some chat, and more'], false)).toBe(1);
    });
  });

  describe('Enter in a document', () => {
    const document = { editable: true, isDocument: true, text: '', name: '', context: [] };
    const enter = { type: 'keyDown', key: 'Enter' };

    it('is typing once there is a new line: what was held meanwhile goes on', async () => {
      const { command, enterAddsLine, run, post, confirm } = await setup(document);
      enterAddsLine();
      let answer: Promise<boolean> | undefined;
      run.mockImplementationOnce(async () => {
        answer = post('the document');
        return { ran: true };
      });
      await command('Input.dispatchKeyEvent', enter);
      expect(await answer).toBe(true);
      expect(await post('the document later')).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('is asked about when there is none and something leaves', async () => {
      const { command, run, post, confirm } = await setup(document);
      let answer: Promise<boolean> | undefined;
      confirm.mockResolvedValueOnce(false);
      run.mockImplementationOnce(async () => {
        answer = post('a message');
        return { ran: true };
      });
      await command('Input.dispatchKeyEvent', enter);
      expect(await answer).toBe(false);
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', how: 'enter' }));
    });

    it('asks also while the page stands still until what it sends is answered', async () => {
      const { command, enterAddsLine, run, post, confirm } = await setup(document);
      enterAddsLine();
      run.mockImplementationOnce(async () => ({ ran: await post('saved before it goes on') }));
      expect(await command('Input.dispatchKeyEvent', enter)).toEqual({ ran: true });
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', how: 'enter' }));
    });

    it('is asked about before on a page whose messages cannot be held', async () => {
      const { command, confirm } = await setup(document, { open: 1 });
      await command('Input.dispatchKeyEvent', enter);
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'action', how: 'enter' }));
    });
  });

  it('asks about what leaves after a drop, with the place it was dropped on, and drops nothing after a stop', async () => {
    const { gate, command, click, post, confirm, run } = await setup({ role: 'tab', text: 'Report', name: 'Report', context: [] });
    await click();
    await command('Input.dispatchDragEvent', { type: 'drop', x: 1, y: 1 });
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    expect(await post('Hello')).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'outgoing', how: 'drop', target: 'Report', about: expect.arrayContaining([{ label: 'Dropped on', value: 'Done', kind: 'long' }])
    }));
    run.mockClear();
    gate.stop();
    await expect(command('Input.dispatchDragEvent', { type: 'drop', x: 1, y: 1 })).rejects.toThrow('Stopped by the user');
    expect(run).not.toHaveBeenCalled();
  });

  it('drops nothing when something else is at the place after the question', async () => {
    const { command, click, confirm, replace, pressed, post } = await setup({ role: 'tab', text: 'Weekly plan', name: 'Weekly plan', context: [] }, { open: 1 });
    await click();
    pressed.mockClear();
    confirm.mockImplementationOnce(async () => {
      replace();
      return true;
    });
    await expect(command('Input.dispatchDragEvent', { type: 'drop', x: 1, y: 1 })).rejects.toThrow('Nothing was dropped');
    expect(pressed).not.toHaveBeenCalled();
    confirm.mockClear();
    confirm.mockResolvedValueOnce(false);
    expect(await post('Hello')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('takes a press that ends far away for a drop, also without `draggable`', async () => {
    const facts = { role: 'tab', text: 'Weekly plan', name: 'Weekly plan', context: [] };
    const near = await setup(facts);
    await near.click();
    await near.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 4, y: 1 });
    expect(await near.post('Hello')).toBe(true);
    expect(near.confirm).toHaveBeenCalledTimes(1);

    const { click, command, post, confirm } = await setup(facts);
    await click();
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 200, y: 1 });
    confirm.mockResolvedValueOnce(false);
    expect(await post('Hello')).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', how: 'drop' }));
  });

  it('asks about a move with the mouse also when the press was allowed, or not understood', async () => {
    for (const text of ['결제', '가나다']) {
      const { click, command, post, confirm } = await setup({ text, name: text, context: [] });
      await click();
      await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 200, y: 1 });
      confirm.mockClear();
      confirm.mockResolvedValueOnce(false);
      expect(await post('Hello')).toBe(false);
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'outgoing', how: 'drop' }));
    }
  });

  it('does not take the choice of text in a field for a move', async () => {
    const { click, command, post, confirm } = await setup({ editable: true, tag: 'input', context: [] });
    await click();
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 200, y: 1 });
    expect(await post('Hello')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('reads the button when a picture drawn by its style is at the place', async () => {
    const { click, page, run } = await setup();
    const send = page.guest.debugger.sendCommand as jest.Mock;
    const answer = send.getMockImplementation() as (method: string, params: Record<string, unknown>) => Promise<unknown>;
    let owner: object | undefined = { objectId: 'button' };
    const read: unknown[] = [];
    send.mockImplementation(async (method, params) => {
      if (method === 'DOM.resolveNode') {
        return { object: { objectId: 'pseudo', className: 'CSSPseudoElement' } };
      }
      if (params.functionDeclaration === 'function () { return this.element; }') {
        return { result: owner };
      }
      if (/this\.facts/.test(String(params.functionDeclaration))) {
        read.push(params.arguments);
      }
      return answer(method, params);
    });
    await click();
    expect(read[0]).toEqual([{ objectId: 'button' }]);
    owner = undefined;
    run.mockClear();
    await expect(click()).rejects.toThrow('cannot be read');
    expect(run).not.toHaveBeenCalled();
  });
});
