/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createWebpageAiControllers } from '@/controllers/webpageAi';

describe('createWebpageAiControllers()', () => {
  it('passes on what the panel asks for, and takes only a real yes for an answer', async () => {
    const webpageAi = { send: jest.fn(), stop: jest.fn(), answer: jest.fn(), tabOpened: jest.fn(), reload: jest.fn(), close: jest.fn() };
    const [send, stop, answer, tabOpened, reload, close] = createWebpageAiControllers({ webpageAi });
    const event = {} as Parameters<typeof send.handle>[0];
    await send.handle(event, 'w', 'hi', 9);
    await stop.handle(event, 'w');
    await answer.handle(event, 'w', 3, true);
    await answer.handle(event, 'w', 4, 'yes' as unknown as boolean);
    await tabOpened.handle(event, 'w', 5, 9);
    await reload.handle(event, 'w', 9);
    await close.handle(event, 'w');
    expect(webpageAi.send).toHaveBeenCalledWith('w', 'hi', 9);
    expect(webpageAi.stop).toHaveBeenCalledWith('w');
    expect(webpageAi.answer.mock.calls).toEqual([['w', 3, true], ['w', 4, false]]);
    expect(webpageAi.tabOpened).toHaveBeenCalledWith('w', 5, 9);
    expect(webpageAi.reload).toHaveBeenCalledWith('w', 9);
    expect(webpageAi.close).toHaveBeenCalledWith('w');
  });
});
