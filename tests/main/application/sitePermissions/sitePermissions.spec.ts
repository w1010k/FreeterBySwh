/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSiteDecisions } from '@/application/sitePermissions/siteDecisions';
import { createSitePermissions } from '@/application/sitePermissions/sitePermissions';
import { SitePermissionAnswer, SitePermissionQuestion, WebpagePermissions } from '@common/base/sitePermission';

const A = 'https://a.test';
const B = 'https://b.test';

async function setup() {
  let time = 1000;
  const session = { key: {}, isPersistent: true };
  const shown = new Map<number, WebpagePermissions>();
  const publish = jest.fn((guestId: number, permissions: WebpagePermissions) => { shown.set(guestId, permissions); });
  const dialogs: { pageId: number; question: SitePermissionQuestion; signal: AbortSignal; answer: (a: SitePermissionAnswer) => void }[] = [];
  const decisions = await createSiteDecisions({ getJson: async () => undefined, setJson: async () => undefined }, () => undefined);
  const permissions = createSitePermissions({
    decisions,
    publish,
    askInPopup: (pageId, question, signal) => new Promise(answer => { dialogs.push({ pageId, question, signal, answer }); }),
    now: () => time
  });
  const top = new Map<number, string>();
  const addPage = (id: number, origin: string, guestId = id) => {
    top.set(id, origin);
    permissions.addPage({ id, guestId, session, topOrigin: () => top.get(id) ?? '' });
  };
  const request = (pageId: number, kinds: SitePermissionQuestion['kinds'], origin = top.get(pageId)!, frameId?: number, isGone?: () => boolean) => {
    const callback = jest.fn();
    permissions.request(pageId, { origin, kinds, frameId, isGone }, callback);
    return callback;
  };
  const question = (guestId: number) => shown.get(guestId)?.question ?? null;
  const answer = (guestId: number, a: SitePermissionAnswer) => permissions.answer(guestId, question(guestId)?.id, a);
  return {
    permissions, publish, shown, dialogs, addPage, request, question, answer,
    moveTo: (id: number, origin: string) => { top.set(id, origin); permissions.pageMoved(id); },
    advance: (ms: number) => { time += ms; }
  };
}

describe('createSitePermissions()', () => {
  it('holds a request until the user allows it, and does not ask again', async () => {
    const { addPage, request, question, answer } = await setup();
    addPage(1, A);
    const first = request(1, ['camera', 'microphone']);

    expect(first).not.toHaveBeenCalled();
    expect(question(1)).toEqual({ id: expect.any(Number), origin: A, topOrigin: A, kinds: ['camera', 'microphone'] });
    answer(1, 'allow');
    expect(first.mock.calls).toEqual([[true]]);
    expect(question(1)).toBeNull();
    expect(request(1, ['camera'])).toHaveBeenCalledWith(true);
  });

  it('remembers a block, and refuses a request with one blocked part without asking', async () => {
    const { addPage, request, question, answer } = await setup();
    addPage(1, A);
    const first = request(1, ['camera']);
    answer(1, 'block');

    expect(first.mock.calls).toEqual([[false]]);
    expect(request(1, ['camera', 'microphone'])).toHaveBeenCalledWith(false);
    expect(question(1)).toBeNull();
  });

  it('asks only for the part that is not decided', async () => {
    const { addPage, request, question, answer } = await setup();
    addPage(1, A);
    request(1, ['camera']);
    answer(1, 'allow');
    const both = request(1, ['camera', 'microphone']);

    expect(question(1)?.kinds).toEqual(['microphone']);
    answer(1, 'allow');
    expect(both).toHaveBeenCalledWith(true);
  });

  it('refuses this time only on "not now", and stays quiet for a moment', async () => {
    const { addPage, request, question, answer, advance } = await setup();
    addPage(1, A);
    const first = request(1, ['camera']);
    const second = request(1, ['location']);
    answer(1, 'dismiss');

    expect([first.mock.calls, second.mock.calls]).toEqual([[[false]], [[false]]]);
    expect(request(1, ['camera'])).toHaveBeenCalledWith(false);
    expect(question(1)).toBeNull();
    advance(3000);
    request(1, ['camera']);
    expect(question(1)).not.toBeNull();
  });

  it('refuses and forgets the requests of a page that moves on, closes, or of a frame that moves on', async () => {
    const { permissions, addPage, request, question, moveTo } = await setup();
    addPage(1, A);
    const inFrame = request(1, ['camera'], B, 77);
    const inPage = request(1, ['location'], A, 5);
    permissions.pageMoved(1, 77);
    expect(inFrame).toHaveBeenCalledWith(false);
    expect(inPage).not.toHaveBeenCalled();
    expect(question(1)?.kinds).toEqual(['location']);

    moveTo(1, B);
    expect(inPage).toHaveBeenCalledWith(false);
    expect(question(1)).toBeNull();

    moveTo(1, A);
    const last = request(1, ['location']);
    expect(last).not.toHaveBeenCalled();
    permissions.removePage(1);
    expect(last.mock.calls).toEqual([[false]]);
    expect(question(1)).toBeNull();
  });

  it('settles the same question of other tabs with one answer', async () => {
    const { addPage, request, question, answer } = await setup();
    addPage(1, A);
    addPage(2, A);
    const one = request(1, ['camera']);
    const two = request(2, ['camera', 'microphone']);
    answer(1, 'allow');

    expect(one).toHaveBeenCalledWith(true);
    expect(two).not.toHaveBeenCalled();
    expect(question(2)?.kinds).toEqual(['microphone']);
  });

  it('keeps an embedded page apart from the same site on its own', async () => {
    const { addPage, request, question, answer } = await setup();
    addPage(1, B);
    request(1, ['camera']);
    answer(1, 'allow');
    addPage(2, A);
    const embedded = request(2, ['camera'], B);

    expect(embedded).not.toHaveBeenCalled();
    expect(question(2)).toMatchObject({ origin: B, topOrigin: A });
  });

  it('asks over a popup in its own window, and closes the question when the popup moves on', async () => {
    const { addPage, request, question, dialogs, moveTo } = await setup();
    addPage(1, A);
    addPage(9, B, 1);
    const first = request(9, ['camera']);

    expect(question(1)).toBeNull();
    expect(dialogs[0]).toMatchObject({ pageId: 9, question: { origin: B, topOrigin: B } });
    moveTo(9, B);
    expect(first).toHaveBeenCalledWith(false);
    expect(dialogs[0].signal.aborted).toBe(true);

    const second = request(9, ['camera']);
    dialogs[0].answer('allow');
    await Promise.resolve();
    expect(second).not.toHaveBeenCalled();
    dialogs[1].answer('allow');
    await new Promise(resolve => { setTimeout(resolve); });
    expect(second).toHaveBeenCalledWith(true);
  });

  it('ignores answers that are not for the open question, and bad values', async () => {
    const { permissions, addPage, request, question } = await setup();
    addPage(1, A);
    addPage(9, B, 1);
    const callback = request(1, ['camera']);
    const inPopup = request(9, ['camera']);
    const { id } = question(1)!;

    permissions.answer(1, id + 100, 'allow');
    permissions.answer(2, id, 'allow');
    permissions.answer(9, id + 1, 'allow');
    permissions.answer('1', id, 'allow');
    permissions.answer(1, id, 'yes');
    permissions.answer(1, undefined, 'allow');
    expect(callback).not.toHaveBeenCalled();
    expect(inPopup).not.toHaveBeenCalled();
  });

  it('lists the decisions of the page and of its popups, and changes only those', async () => {
    const { permissions, addPage, request, answer, shown, moveTo } = await setup();
    addPage(1, A);
    request(1, ['camera']);
    answer(1, 'block');
    const entry = { origin: A, topOrigin: A, decisions: { camera: 'block' } };
    expect(shown.get(1)).toEqual({ question: null, entries: [entry] });
    moveTo(1, B);
    expect(shown.get(1)?.entries).toEqual([]);
    addPage(9, A, 1);
    permissions.pageMoved(9);
    expect(shown.get(1)?.entries).toEqual([entry]);

    permissions.change(1, { origin: B, topOrigin: B }, 'camera', 'allow');
    permissions.change(1, entry, 'location', 'allow');
    permissions.change(1, entry, 'camera', 'yes');
    permissions.change(1, null, 'camera', 'allow');
    permissions.change(2, entry, 'camera', 'allow');
    expect(permissions.decisionOf(9, A, 'camera')).toBe('block');
    expect(permissions.decisionOf(1, B, 'camera')).toBeUndefined();
    expect(permissions.decisionOf(9, A, 'location')).toBeUndefined();

    permissions.change(1, entry, 'camera', 'allow');
    expect(permissions.decisionOf(9, A, 'camera')).toBe('allow');
    permissions.change(1, entry, 'camera', null);
    expect(permissions.decisionOf(9, A, 'camera')).toBeUndefined();
    expect(shown.get(1)?.entries).toEqual([]);
  });

  it('drops the question of a frame that was removed, without saving an answer to it', async () => {
    const { permissions, addPage, request, question } = await setup();
    addPage(1, A);
    let isGone = false;
    const removed = request(1, ['camera'], B, 77, () => isGone);
    const { id } = question(1)!;
    isGone = true;
    permissions.answer(1, id, 'allow');
    expect(removed.mock.calls).toEqual([[false]]);
    expect(question(1)).toBeNull();
    expect(permissions.decisionOf(1, B, 'camera')).toBeUndefined();

    isGone = false;
    const other = request(1, ['camera'], B, 78, () => isGone);
    isGone = true;
    request(1, ['location']);
    expect(other).toHaveBeenCalledWith(false);
    expect(question(1)?.origin).toBe(A);
  });

  it('still lists the decision of a popup after it closed, and tells the widget once when its webview is gone', async () => {
    const { permissions, addPage, request, dialogs, shown, publish } = await setup();
    addPage(1, A);
    addPage(9, B, 1);
    request(9, ['microphone']);
    dialogs[0].answer('block');
    await new Promise(resolve => { setTimeout(resolve); });
    permissions.removePage(9);
    const entry = { origin: B, topOrigin: B, decisions: { microphone: 'block' } };
    expect(shown.get(1)?.entries).toEqual([entry]);

    addPage(9, B, 1);
    publish.mockClear();
    permissions.removePage(1);
    permissions.removePage(9);
    expect(publish.mock.calls).toEqual([[1, { question: null, entries: [] }]]);
  });

  it('refuses pages it does not know, pages without an origin, and a flood of requests', async () => {
    const { addPage, request, publish } = await setup();
    expect(request(5, ['camera'], A)).toHaveBeenCalledWith(false);
    addPage(1, '');
    expect(request(1, ['camera'], A)).toHaveBeenCalledWith(false);
    expect(publish).not.toHaveBeenCalled();

    addPage(2, A);
    const callbacks = Array.from({ length: 21 }, () => request(2, ['camera']));
    expect(callbacks.map(callback => callback.mock.calls.length)).toEqual([...Array(20).fill(0), 1]);
    expect(request(2, ['camera'], B)).not.toHaveBeenCalled();
  });
});
