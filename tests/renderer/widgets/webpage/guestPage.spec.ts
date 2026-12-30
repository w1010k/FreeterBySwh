/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { renderHook } from '@testing-library/react';
import { GuestPageHandlers, injectGuestScripts, NOTIFICATION_CLICK_MARKER, useGuestPage } from '@/widgets/webpage/guestPage';
import { WEBPAGE_FIND_EVENT } from '@/widgets/webpage/findEvents';
import { WEBPAGE_GO_HOME_EVENT } from '@/widgets/webpage/homeEvents';
import { TRANSLATE_MUTATION_MARKER } from '@/widgets/webpage/translate';
import { WEBPAGE_WINDOW_BLOCKED_EVENT } from '@/widgets/webpage/windowBlockedEvents';
import { WEBPAGE_ZOOM_EVENT } from '@/widgets/webpage/zoomEvents';

const zoomMarker = '__FREETER_WEBPAGE_ZOOM_WHEEL__';

function setup({ isReady = true, getWebContentsId = () => 7 }: { isReady?: boolean; getWebContentsId?: () => number } = {}) {
  const webviewEl = Object.assign(document.createElement('div'), { getWebContentsId }) as unknown as Electron.WebviewTag;
  const makeHandlers = (): jest.MockedObject<GuestPageHandlers> => ({
    onZoom: jest.fn(), onGoHome: jest.fn(), onFind: jest.fn(), onWindowBlocked: jest.fn(),
    onNotificationClick: jest.fn(), onNewTab: jest.fn(), onTextChange: jest.fn(),
  });
  const handlers = makeHandlers();
  const ref = { current: webviewEl };
  const hook = renderHook((props: { isReady: boolean; handlers: GuestPageHandlers }) => useGuestPage(ref, props.isReady, props.handlers), {
    initialProps: { isReady, handlers }
  });
  const log = (message: string) => { webviewEl.dispatchEvent(Object.assign(new Event('console-message'), { message })); };
  const send = (type: string, detail: unknown) => { window.dispatchEvent(new CustomEvent(type, { detail })); };
  const calls = (of = handlers) => Object.fromEntries(
    Object.entries(of).filter(([, fn]) => fn.mock.calls.length > 0).map(([name, fn]) => [name, fn.mock.calls])
  );
  return { ...hook, handlers, makeHandlers, log, send, calls, webviewEl };
}

describe('useGuestPage()', () => {
  it('turns window events for this webview into calls', () => {
    const { send, calls } = setup();
    const blocked = { webContentsId: 7, url: 'zoommtg://x', reason: 'scheme' };
    send(WEBPAGE_ZOOM_EVENT, { webContentsId: 7, direction: 'reset' });
    send(WEBPAGE_GO_HOME_EVENT, { webContentsId: 7 });
    send(WEBPAGE_FIND_EVENT, { webContentsId: 7 });
    send(WEBPAGE_WINDOW_BLOCKED_EVENT, blocked);
    expect(calls()).toEqual({ onZoom: [['reset']], onGoHome: [[]], onFind: [[]], onWindowBlocked: [[blocked]] });
  });

  it('ignores window events for another webview, without a detail, before the page is ready, and after unmount', () => {
    const { send, calls, rerender, handlers, unmount } = setup({ isReady: false });
    send(WEBPAGE_FIND_EVENT, { webContentsId: 7 });
    rerender({ isReady: true, handlers });
    send(WEBPAGE_FIND_EVENT, { webContentsId: 8 });
    send(WEBPAGE_FIND_EVENT, null);
    unmount();
    send(WEBPAGE_FIND_EVENT, { webContentsId: 7 });
    expect(calls()).toEqual({});
  });

  it('listens to nothing when the webview was detached', () => {
    const { send, calls } = setup({ getWebContentsId: () => { throw new Error('detached'); } });
    send(WEBPAGE_FIND_EVENT, { webContentsId: 7 });
    expect(calls()).toEqual({});
  });

  it('turns marked console messages into calls and ignores the rest', () => {
    const { log, calls } = setup({ isReady: false });
    log(`${zoomMarker} -120`);
    log(`${zoomMarker} 120`);
    log(`${zoomMarker} 0`);
    log(`${zoomMarker} text`);
    log(NOTIFICATION_CLICK_MARKER);
    log(TRANSLATE_MUTATION_MARKER);
    log('hello');
    log('');
    expect(calls()).toEqual({ onZoom: [['in'], ['out']], onNotificationClick: [[]], onTextChange: [[]] });
  });

  it('calls the handlers of the latest render', () => {
    const { send, log, rerender, calls, makeHandlers } = setup();
    const latest = makeHandlers();
    rerender({ isReady: true, handlers: latest });
    send(WEBPAGE_GO_HOME_EVENT, { webContentsId: 7 });
    log(NOTIFICATION_CLICK_MARKER);
    expect(calls()).toEqual({});
    expect(calls(latest)).toEqual({ onGoHome: [[]], onNotificationClick: [[]] });
  });

  it('injectGuestScripts() runs scripts that log the markers, and swallows a failure', async () => {
    const executeJavaScript = jest.fn().mockRejectedValue(new Error('gone'));
    injectGuestScripts({ executeJavaScript } as unknown as Electron.WebviewTag);
    await Promise.resolve();
    const scripts = executeJavaScript.mock.calls.map(([js]) => js).join();
    expect(scripts).toContain(zoomMarker);
    expect(scripts).toContain(NOTIFICATION_CLICK_MARKER);
  });
});
