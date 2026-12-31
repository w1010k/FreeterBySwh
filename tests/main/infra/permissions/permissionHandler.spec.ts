/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const mockSetRequestHandler = jest.fn();
const mockSetCheckHandler = jest.fn();
jest.mock('electron', () => ({
  app: { on: () => undefined },
  session: {
    defaultSession: {
      setPermissionRequestHandler: (h: unknown) => mockSetRequestHandler(h),
      setPermissionCheckHandler: (h: unknown) => mockSetCheckHandler(h)
    }
  },
}), { virtual: true });

import { permissionOrigin, registerPermissionHandler } from '@/infra/permissions/permissionHandler';
import { permissionPolicy } from '@/infra/permissions/permissionPolicy';
import { SitePermissionDecision } from '@common/base/sitePermission';

const page = 'https://a.test/room';
const frame = { url: 'https://b.test/call', origin: 'https://b.test', frameTreeNodeId: 77, isDestroyed: () => false, detached: false };
const mainFrame = { url: page, origin: 'https://a.test', frameTreeNodeId: 5, isDestroyed: () => false, detached: false, framesInSubtree: [{ url: page, origin: 'https://a.test' }, frame] };
const guest = { id: 7, isDestroyed: () => false, mainFrame };
const appPage = { id: 1, isDestroyed: () => false, mainFrame: { url: 'freeter-file://freeter-app/', origin: 'null', framesInSubtree: [] } };

function setup(decision?: SitePermissionDecision) {
  const onExternalDenied = jest.fn();
  const sitePermissions = { request: jest.fn(), decisionOf: jest.fn(() => decision) };
  registerPermissionHandler({
    sitePermissions: sitePermissions as unknown as Parameters<typeof registerPermissionHandler>[0]['sitePermissions'],
    isAppPage: wc => wc.id === 1,
    onExternalDenied
  });
  const request = (wc: unknown, permission: string, details: object = {}) => {
    const callback = jest.fn();
    mockSetRequestHandler.mock.lastCall[0](wc, permission, callback, { isMainFrame: true, requestingUrl: page, ...details });
    return callback;
  };
  const check = (wc: unknown, permission: string, details: object = {}, origin = 'https://a.test/') =>
    mockSetCheckHandler.mock.lastCall[0](wc, permission, origin, { isMainFrame: true, ...details });
  return { request, check, onExternalDenied, sitePermissions };
}

describe('permissionPolicy()', () => {
  it('asks for what reveals the user, keeps everyday permissions, and refuses names it does not know', () => {
    expect(['media', 'geolocation', 'geolocation-approximate', 'clipboard-read'].map(permissionPolicy)).toEqual(['ask', 'ask', 'ask', 'ask']);
    expect(['notifications', 'fullscreen', 'clipboard-sanitized-write', 'storage-access'].map(permissionPolicy)).toEqual(['allow', 'allow', 'allow', 'allow']);
    expect(['display-capture', 'usb', 'unknown', 'made-up', 'constructor', '__proto__'].map(permissionPolicy)).toEqual(Array(6).fill('deny'));
  });
});

describe('permissionOrigin()', () => {
  it('knows web pages and local files only', () => {
    expect(permissionOrigin('https://a.test/x?y')).toBe('https://a.test');
    expect(permissionOrigin('blob:https://a.test/1')).toBe('https://a.test');
    expect(permissionOrigin('file:///C:/a.html')).toBe('file://');
    expect(['data:text/html,x', 'about:blank', 'null', '', undefined].map(permissionOrigin)).toEqual([null, null, null, null, null]);
  });
});

describe('permission request handler', () => {
  it('opens web and mail links only, and reports an app link so the widget can show it', () => {
    const { request, onExternalDenied } = setup();

    expect(request(guest, 'openExternal', { externalURL: 'https://freeter.io/' })).toHaveBeenCalledWith(true);
    expect(request(guest, 'openExternal', { externalURL: 'mailto:someone@example.com' })).toHaveBeenCalledWith(true);
    expect(request(guest, 'openExternal')).toHaveBeenCalledWith(false);
    expect(onExternalDenied).not.toHaveBeenCalled();
    expect(request(guest, 'openExternal', { externalURL: 'zoommtg://zoom.us/j/1' })).toHaveBeenCalledWith(false);
    expect(onExternalDenied).toHaveBeenCalledWith(guest, 'zoommtg://zoom.us/j/1');
  });

  it('allows and refuses by the table without asking', () => {
    const { request, sitePermissions } = setup();

    expect(request(guest, 'notifications')).toHaveBeenCalledWith(true);
    expect(request(guest, 'display-capture', { mediaTypes: ['video'] })).toHaveBeenCalledWith(false);
    expect(request(appPage, 'media', { mediaTypes: ['video'] })).toHaveBeenCalledWith(true);
    expect(sitePermissions.request).not.toHaveBeenCalled();
  });

  it('asks for the camera, the microphone and the location, for the page that asks', () => {
    const { request, sitePermissions } = setup();

    const callback = request(guest, 'media', { mediaTypes: ['audio', 'video'], securityOrigin: 'https://a.test/' });
    expect(callback).not.toHaveBeenCalled();
    expect(sitePermissions.request).toHaveBeenLastCalledWith(7, { origin: 'https://a.test', kinds: ['camera', 'microphone'], frameId: 5, isGone: expect.any(Function) }, callback);
    request(guest, 'geolocation', { isMainFrame: false, requestingUrl: frame.url });
    expect(sitePermissions.request).toHaveBeenLastCalledWith(7, { origin: 'https://b.test', kinds: ['location'], frameId: 77, isGone: expect.any(Function) }, expect.any(Function));
  });

  it('does not guess between frames with the same address', () => {
    const { request, sitePermissions } = setup();
    const srcdoc = { url: 'about:srcdoc', origin: 'https://a.test', frameTreeNodeId: 8, isDestroyed: () => false, detached: false };
    const withFrames = (...frames: object[]) => ({ ...guest, mainFrame: { ...mainFrame, framesInSubtree: frames } });
    const details = { isMainFrame: false, requestingUrl: 'about:srcdoc' };

    expect(request(withFrames(srcdoc, { ...srcdoc, origin: 'null' }), 'geolocation', details)).toHaveBeenCalledWith(false);
    expect(request(withFrames(), 'geolocation', details)).toHaveBeenCalledWith(false);
    expect(sitePermissions.request).not.toHaveBeenCalled();
    request(withFrames(srcdoc, { ...srcdoc, frameTreeNodeId: 9 }), 'geolocation', details);
    expect(sitePermissions.request).toHaveBeenLastCalledWith(7, expect.objectContaining({ origin: 'https://a.test', frameId: undefined }), expect.any(Function));
    request(withFrames(srcdoc, { ...srcdoc, origin: 'null' }), 'media', { ...details, mediaTypes: ['video'], securityOrigin: 'https://a.test/' });
    expect(sitePermissions.request).toHaveBeenLastCalledWith(7, expect.objectContaining({ origin: 'https://a.test', kinds: ['camera'] }), expect.any(Function));
  });

  it('refuses a page without an origin', () => {
    const { request, sitePermissions } = setup();
    const dataPage = { ...guest, mainFrame: { ...mainFrame, url: 'data:text/html,x', origin: 'null' } };

    expect(request(dataPage, 'geolocation', { requestingUrl: 'data:text/html,x' })).toHaveBeenCalledWith(false);
    expect(sitePermissions.request).not.toHaveBeenCalled();
  });
});

describe('a page or frame that is gone', () => {
  const thrower = (names: string[], rest: object = {}) => names.reduce((frame, name) => Object.defineProperty(frame, name, {
    enumerable: true, get: () => { throw new Error('Render frame was disposed before WebFrameMain could be accessed'); }
  }), { ...rest });
  const gone = thrower(['url', 'origin', 'frameTreeNodeId', 'framesInSubtree', 'detached']);
  const pageOf = (frameOfPage: object) => ({ ...guest, mainFrame: frameOfPage });

  it('gets no permission, and does not throw', () => {
    const { request, check, sitePermissions } = setup();
    for (const wc of [pageOf(gone), { ...guest, isDestroyed: () => true }, thrower(['mainFrame'], guest)]) {
      expect(request(wc, 'geolocation')).toHaveBeenCalledWith(false);
      expect(request(wc, 'media', { isMainFrame: false, mediaTypes: ['video'], securityOrigin: 'https://a.test/' })).toHaveBeenCalledWith(false);
      expect(check(wc, 'geolocation')).toBe(false);
    }
    expect(sitePermissions.request).not.toHaveBeenCalled();
  });

  it('does not keep another frame from asking, and its request is over once it goes', () => {
    const { request, sitePermissions } = setup();
    let isGone = false;
    const asking = { ...frame, isDestroyed: () => { if (isGone) { throw new Error('disposed'); } return false; } };
    request(pageOf({ ...mainFrame, framesInSubtree: [gone, asking] }), 'geolocation', { isMainFrame: false, requestingUrl: frame.url });
    const asked = sitePermissions.request.mock.lastCall as unknown as [number, { origin: string; isGone: () => boolean }];
    expect(asked[1].origin).toBe('https://b.test');
    expect(asked[1].isGone()).toBe(false);
    isGone = true;
    expect(asked[1].isGone()).toBe(true);
  });
});

describe('permission check handler', () => {
  const camera = { mediaType: 'video' };
  const listing = { mediaType: 'video', securityOrigin: 'https://a.test/' };

  it('says granted while nothing is decided, since a page that reads "denied" does not ask, but hides the device names', () => {
    const { check } = setup();
    expect([check(guest, 'media', camera), check(guest, 'geolocation'), check(guest, 'media', listing)]).toEqual([true, true, false]);
  });

  it('follows the decision', () => {
    const allowed = setup('allow').check;
    expect([allowed(guest, 'media', camera), allowed(guest, 'media', listing)]).toEqual([true, true]);
    const blocked = setup('block').check;
    expect([blocked(guest, 'media', camera), blocked(guest, 'media', {}), blocked(guest, 'geolocation')]).toEqual([false, false, false]);
  });

  it('answers the rest by the table, and keeps the app page as it was', () => {
    const { check } = setup();
    expect([check(guest, 'notifications'), check(null, 'notifications'), check(guest, 'hid'), check(guest, 'made-up')]).toEqual([true, true, false, false]);
    expect([check(appPage, 'clipboard-read'), check(appPage, 'deprecated-sync-clipboard-read')]).toEqual([true, false]);
  });
});
