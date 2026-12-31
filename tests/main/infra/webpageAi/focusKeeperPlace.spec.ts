/**
 * @jest-environment jsdom
 */
/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createFocusKeeper } from '@/infra/webpageAi/focusKeeper';
import { EventEmitter } from 'node:events';

jest.mock('electron', () => ({ webContents: { fromId: () => undefined, getAllWebContents: () => [] }, BrowserWindow: { fromWebContents: () => null } }));

const aiId = 3;
type Place = Record<'remember' | 'restore' | 'look', (ids: number[] | null) => unknown> & {
  choose: (id: number) => void; clicked: (at: number) => Promise<boolean>; settle: () => void; forget: () => void;
};

async function setup() {
  document.body.innerHTML = '<textarea id="note"></textarea><textarea id="other"></textarea><webview id="ai" tabindex="0"></webview><webview id="page" tabindex="0"></webview><button id="button"></button>';
  const byId = (id: string) => document.getElementById(id) as HTMLElement;
  Object.assign(byId('ai'), { getWebContentsId: () => aiId });
  Object.assign(byId('page'), { getWebContentsId: () => 2 });
  let code = '';
  const app = Object.assign(new EventEmitter(), { id: 1, isDestroyed: () => false, executeJavaScript: async (script: string) => { code = script; } });
  await createFocusKeeper(app as unknown as Electron.WebContents).start();
  const place = window.eval(code.slice(0, code.lastIndexOf('.remember('))) as Place;
  const type = (key: string, more = {}) => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...more }));
  return { place, byId, type };
}

describe('the place of the user in the page of the app', () => {
  let place: Place | undefined;
  afterEach(() => place?.forget());

  it('tells which page has the focus, and gives it back', async () => {
    const { byId, ...rest } = await setup();
    place = rest.place;
    byId('page').focus();
    expect(place.remember(null)).toBe(2);
    byId('ai').focus();
    expect(place.look([aiId])).toBe('lost');
    place.restore([aiId]);
    expect(document.activeElement).toBe(byId('page'));
    byId('note').focus();
    expect(place.look([aiId])).toBe('gone');
    expect(place.remember(null)).toBe(0);
  });

  it('does not take nothing, or the page of the AI, for the place of the user while the focus is on its way back', async () => {
    const { byId, ...rest } = await setup();
    place = rest.place;
    byId('note').focus();
    place.remember(null);
    byId('note').blur();
    expect(place.remember([aiId])).toBe(0);
    expect(document.activeElement).toBe(byId('note'));
    byId('ai').focus();
    expect(place.remember([aiId])).toBe(0);
    expect(document.activeElement).toBe(byId('note'));
    byId('other').focus();
    place.remember([aiId]);
    byId('other').blur();
    place.restore([aiId]);
    expect(document.activeElement).toBe(byId('other'));
  });

  it.each(['nothing', 'the page of the AI'])('sends a letter that comes to %s to the place of the user, but no shortcut', async where => {
    const { byId, type, ...rest } = await setup();
    place = rest.place;
    const lose = () => (where === 'nothing' ? (document.activeElement as HTMLElement).blur() : byId('ai').focus());
    byId('note').focus();
    place.remember(null);
    lose();
    type('a');
    expect(document.activeElement).not.toBe(byId('note'));
    place.restore([aiId]);
    lose();
    type('Tab');
    type('v', { ctrlKey: true });
    expect(document.activeElement).not.toBe(byId('note'));
    type('a');
    expect(document.activeElement).toBe(byId('note'));
  });

  it('follows the user to where they click', async () => {
    const { byId, type, ...rest } = await setup();
    place = rest.place;
    byId('note').focus();
    place.remember(null);
    const click = (id: string) => byId(id).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    const clicked = place.clicked(Date.now());
    click('other');
    byId('note').focus();
    expect(await clicked).toBe(true);
    expect(place.look([aiId])).toBe('lost');
    type('a');
    expect(document.activeElement).toBe(byId('other'));
    byId('note').focus();
    place.restore([aiId]);
    expect(document.activeElement).toBe(byId('other'));
    place.choose(2);
    expect(place.look([aiId])).toBe('lost');
    place.restore([aiId]);
    expect(document.activeElement).toBe(byId('page'));
    place.settle();
    byId('other').focus();
    expect(place.look([aiId])).toBe('gone');
    click('button');
    byId('button').focus();
    await new Promise(resolve => setTimeout(resolve));
    expect(await place.clicked(0)).toBe(false);
    byId('note').focus();
    expect(place.look([aiId])).toBe('gone');
  });

  it('gives nothing back when the place is gone', async () => {
    const { byId, ...rest } = await setup();
    place = rest.place;
    byId('note').focus();
    place.remember(null);
    byId('note').remove();
    byId('ai').focus();
    expect(place.look([aiId])).toBe('gone');
    place.restore([aiId]);
    expect(document.activeElement).toBe(document.body);
  });
});
