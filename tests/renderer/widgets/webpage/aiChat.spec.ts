/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { act, renderHook } from '@testing-library/react';
import { applyAiEvent, clearAiChat, forgetAiChat, markAiStopping, openAiPanel, openAsk, retryAi, sayToAi, takeAiTabRequests, useAiChat } from '@/widgets/webpage/aiChat';
import { AiAsk, AiEvent } from '@common/base/webpageAi';

const ask: AiAsk = { id: 3, kind: 'action', reason: '', how: 'press', target: '', about: [], page: '', dialog: '', fields: [], sends: [], changed: false };

const end = jest.fn();

function setup() {
  openAiPanel('w', false);
  const { result } = renderHook(() => useAiChat('w'));
  return {
    chat: () => result.current,
    apply: (...events: AiEvent[]) => act(() => events.forEach(event => applyAiEvent('w', event))),
    change: (doChange: () => void) => act(doChange)
  };
}

describe('aiChat', () => {
  afterEach(() => forgetAiChat('w'));

  it('puts the scripts between two texts on one list', () => {
    const { chat, apply, change } = setup();
    change(() => sayToAi('w', 'go', end));
    apply({ type: 'step', text: 'a' }, { type: 'step', text: 'b' }, { type: 'text', text: 'found' }, { type: 'step', text: 'c' }, { type: 'done' });
    expect(chat().items).toMatchObject([
      { type: 'user', text: 'go' }, { type: 'steps', steps: ['a', 'b'] }, { type: 'text', text: 'found' }, { type: 'steps', steps: ['c'] }
    ]);
    expect(chat().isWorking).toBe(false);
  });

  it('opens the panel for a question, and keeps the answer on the card', () => {
    const { chat, apply } = setup();
    apply({ type: 'ask', ask });
    expect(chat().isOpen).toBe(true);
    expect(openAsk(chat())).toBe(ask);
    apply({ type: 'askClosed', askId: 3, allowed: false });
    expect(openAsk(chat())).toBeNull();
    expect(chat().items).toMatchObject([{ answer: 'refused' }]);
  });

  it('says how it ended', () => {
    const { chat, apply, change } = setup();
    change(() => { sayToAi('w', 'go', end); markAiStopping('w'); });
    expect(chat().isStopping).toBe(true);
    apply({ type: 'done', stopped: true });
    expect(chat()).toMatchObject({ isStopping: false, isWorking: false });
    apply({ type: 'done', error: 'Usage limit' });
    expect(chat().items.slice(1)).toMatchObject([{ type: 'note', text: 'Stopped' }, { type: 'error', text: 'Usage limit' }]);
  });

  it('sends the last message again after a setup problem', () => {
    const { chat, apply, change } = setup();
    change(() => sayToAi('w', 'go', end));
    apply({ type: 'setup', problem: 'notInstalled' }, { type: 'done' });
    expect(chat().setup).toBe('notInstalled');
    let text: string | null = null;
    change(() => { text = retryAi('w'); });
    expect(text).toBe('go');
    expect(chat()).toMatchObject({ setup: null, isWorking: true });
    expect(chat().items).toHaveLength(1);
  });

  it('gives each tab request once', () => {
    const { apply, change } = setup();
    apply({ type: 'openTab', requestId: 1, openerId: 5 }, { type: 'closeTab', guestId: 6 });
    let taken: unknown[] = [];
    change(() => { taken = [takeAiTabRequests('w'), takeAiTabRequests('w')]; });
    expect(taken).toEqual([{ tabRequests: [{ requestId: 1, openerId: 5 }], tabsToClose: [6] }, { tabRequests: [], tabsToClose: [] }]);
  });

  it('knows the tabs the AI works in, until it is done', () => {
    const { chat, apply } = setup();
    apply({ type: 'works', guestIds: [5, 6] });
    expect(chat().workingGuests).toEqual([5, 6]);
    apply({ type: 'works', guestIds: [] });
    expect(chat().workingGuests).toEqual([]);
  });

  it('says once that something did not leave, and opens the panel for what nobody could be asked about', () => {
    const { chat, apply } = setup();
    apply({ type: 'notSent', guestId: 5 }, { type: 'notSent', guestId: 5 });
    expect(chat()).toMatchObject({ items: [{ type: 'notSent', guestId: 5 }], isOpen: false });
    apply({ type: 'unheld', what: 'left', guestId: 5, content: 'pay' });
    expect(chat()).toMatchObject({ items: [{ type: 'notSent' }, { type: 'unheld', what: 'left', guestId: 5, content: 'pay' }], isOpen: true });
  });

  it('ends the conversation of a deleted widget, and drops the news that still come', () => {
    const { chat, apply, change } = setup();
    end.mockClear();
    change(() => sayToAi('w', 'go', end));
    change(() => forgetAiChat('w'));
    expect(end).toHaveBeenCalledTimes(1);
    apply({ type: 'ask', ask });
    expect(chat()).toMatchObject({ items: [], isOpen: false });
  });

  it('keeps the panel open for a new chat, and the chats of the widgets apart', () => {
    const { chat, change } = setup();
    change(() => { openAiPanel('w', true); sayToAi('w', 'go', end); sayToAi('other', 'x', end); clearAiChat('w'); });
    expect(chat()).toMatchObject({ isOpen: true, items: [], isWorking: false });
    forgetAiChat('other');
  });
});
