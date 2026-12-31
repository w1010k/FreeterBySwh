/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createRequestHolder } from '@/infra/webpageAi/requestHolder';
import { EventEmitter } from 'node:events';

type Listener = (request: { webContentsId?: number }, callback: (answer: { cancel?: boolean }) => void) => void;

function setup() {
  const onBeforeRequest = jest.fn<void, [Listener | null]>();
  const session = { webRequest: { onBeforeRequest } };
  const page = (id: number) => Object.assign(new EventEmitter(), { id, session }) as unknown as Electron.WebContents;
  const request = (webContentsId?: number) => new Promise(resolve => onBeforeRequest.mock.lastCall?.[0]?.({ webContentsId }, resolve));
  return { onBeforeRequest, page, request, holder: createRequestHolder() };
}

describe('createRequestHolder()', () => {
  it('holds the requests of the AI pages only', async () => {
    const { holder, page, request } = setup();
    const decide = jest.fn(async () => false);
    const decideOther = jest.fn(() => true as const);
    holder.add(page(1), decide, decideOther);
    expect(await request(1)).toEqual({ cancel: true });
    expect(await request(2)).toEqual({});
    expect(await request()).toEqual({});
    expect(decide).toHaveBeenCalledTimes(1);
    expect(decideOther).toHaveBeenCalledTimes(2);
  });

  it('cancels a request that cannot be judged', async () => {
    const { holder, page, request } = setup();
    holder.add(page(1), () => Promise.reject(new Error('x')), () => true);
    expect(await request(1)).toEqual({ cancel: true });
  });

  it('lets a page of the AI answer for another tab, and asks nobody once that page is free', async () => {
    const { holder, page, request } = setup();
    const [first, second] = [page(1), page(2)];
    holder.add(first, async () => true, () => Promise.resolve(false));
    holder.add(second, async () => true, () => true);
    expect(await request(3)).toEqual({ cancel: true });
    holder.remove(first);
    expect(await request(3)).toEqual({});
    expect(first.listenerCount('destroyed')).toBe(0);
  });

  it('listens to a session only while an AI page is there', () => {
    const { holder, page, onBeforeRequest } = setup();
    const [first, second] = [page(1), page(2)];
    holder.add(first, async () => true, () => true);
    holder.add(second, async () => true, () => true);
    expect(onBeforeRequest).toHaveBeenCalledTimes(1);
    holder.remove(first);
    expect(onBeforeRequest).toHaveBeenCalledTimes(1);
    second.emit('destroyed');
    expect(onBeforeRequest).toHaveBeenLastCalledWith(null);
  });
});
