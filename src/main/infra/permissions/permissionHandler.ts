/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { SitePermissions } from '@/application/sitePermissions/sitePermissions';
import { askedKinds, permissionPolicy } from '@/infra/permissions/permissionPolicy';
import { readFrame } from '@/infra/utils/readFrame';
import { isAllowedExternalUrl } from '@common/helpers/isAllowedExternalUrl';
import { app, session as electronSession, Session, WebContents, WebFrameMain, webFrameMain } from 'electron';

/** The origin a permission belongs to. Null for a page without one (data:, a sandboxed frame), which gets no permission. */
export function permissionOrigin(url: string | undefined): string | null {
  if (!url || !URL.canParse(url)) {
    return null;
  }
  const { protocol, origin } = new URL(url);
  return protocol === 'file:' ? 'file://' : /^https?:/.test(origin) ? origin : null;
}

const mainFrameOf = (webContents: WebContents): WebFrameMain | null => readFrame(() => (webContents.isDestroyed() ? null : webContents.mainFrame));
/** Null for a page that is gone. */
const mainOriginOf = (webContents: WebContents): string | null => readFrame(() => mainFrameOf(webContents)?.origin ?? null);

/** '' for a page that is gone: no decision of the user belongs to it, and its requests are refused. */
function topOriginOf(webContents: WebContents): string {
  return permissionOrigin(mainOriginOf(webContents) ?? undefined) ?? '';
}

interface AskingFrame {
  origin: string;
  frameId: number;
  isGone: () => boolean;
}

/**
 * What a request needs of its frame, read at once. Null when the frame is gone. Electron does not tell which frame
 * asks: it is found by its address, and a request is refused when frames with that address have different origins
 * (srcdoc, sandbox). The camera and the microphone come with `securityOrigin`, which is exact.
 */
function askingFrame(frame: WebFrameMain): AskingFrame | null {
  return readFrame(() => ({
    origin: frame.origin,
    frameId: frame.frameTreeNodeId,
    isGone: () => readFrame(() => frame.isDestroyed() || frame.detached) ?? true
  }));
}

type Deps = {
  sitePermissions: SitePermissions;
  /** The app's own page may use everything. */
  isAppPage: (webContents: WebContents) => boolean;
  onExternalDenied: (webContents: WebContents, url: string) => void;
}

/**
 * Installs the handlers on the default session and on every session created
 * later. Webview partitions are created lazily when a webview first loads, so
 * this must run before any window or webview exists (same pattern as the
 * download manager). A session holds a single handler of each type: another
 * `setPermissionRequestHandler` call on the same session would replace this one.
 */
export function registerPermissionHandler({ sitePermissions, isAppPage, onExternalDenied }: Deps): void {
  const attach = (ses: Session) => {
    ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
      const policy = permissionPolicy(permission);
      if (policy === 'link') {
        const externalURL = 'externalURL' in details ? details.externalURL : undefined;
        const granted = isAllowedExternalUrl(externalURL ?? '');
        if (!granted && externalURL) {
          onExternalDenied(webContents, externalURL);
        }
        callback(granted);
      } else if (policy === 'allow' || isAppPage(webContents)) {
        callback(true);
      } else if (policy === 'deny') {
        callback(false);
      } else {
        const mainFrame = mainFrameOf(webContents);
        const all = (mainFrame && readFrame(() => (
          details.isMainFrame ? [mainFrame] : mainFrame.framesInSubtree.filter(frame => readFrame(() => frame.url) === details.requestingUrl)
        ))) ?? [];
        const frames = all.map(askingFrame).filter(frame => frame !== null);
        if (frames.length === 0) {
          callback(false);
          return;
        }
        const origins = 'securityOrigin' in details && details.securityOrigin ? [details.securityOrigin] : frames.map(frame => frame.origin);
        const [origin = null, ...others] = new Set(origins.map(permissionOrigin));
        if (origin === null || others.length > 0) {
          callback(false);
          return;
        }
        const kinds = askedKinds(permission, ('mediaTypes' in details && details.mediaTypes) || []);
        sitePermissions.request(webContents.id, {
          origin,
          kinds,
          frameId: frames.length === 1 ? frames[0].frameId : undefined,
          isGone: () => frames.every(frame => frame.isGone())
        }, callback);
      }
    });

    ses.setPermissionCheckHandler((webContents, permission, requestingOrigin, { mediaType, securityOrigin }) => {
      const policy = permissionPolicy(permission);
      if (policy === 'allow' || policy === 'link') {
        return true;
      }
      if (webContents && isAppPage(webContents)) {
        return permission !== 'deprecated-sync-clipboard-read';
      }
      if (policy === 'deny' || (webContents && mainOriginOf(webContents) === null)) {
        return false;
      }
      const origin = permissionOrigin(requestingOrigin);
      const mediaTypes = mediaType === 'video' || mediaType === 'audio' ? [mediaType] : ['video', 'audio'];
      const decisions = askedKinds(permission, mediaTypes).map(kind => (origin === null ? 'block' : sitePermissions.decisionOf(webContents?.id, origin, kind)));
      const listsDevices = permission === 'media' && securityOrigin !== undefined;
      return decisions.includes('allow') || (!listsDevices && decisions.includes(undefined));
    });
  };
  attach(electronSession.defaultSession);
  app.on('session-created', attach);
}

/** Follows a page of a Webpage widget (its webview, or an in-app popup of it), so its requests can be asked and end with it. */
export function trackPermissionPage(sitePermissions: SitePermissions, webContents: WebContents, guestId: number): void {
  const { id, session } = webContents;
  sitePermissions.addPage({
    id, guestId, session: { key: session, isPersistent: session.isPersistent() }, topOrigin: () => topOriginOf(webContents)
  });
  webContents.on('did-navigate', () => sitePermissions.pageMoved(id));
  webContents.on('did-frame-navigate', (_event, _url, _code, _text, isMainFrame, processId, routingId) => {
    const frameId = isMainFrame ? undefined : readFrame(() => webFrameMain.fromId(processId, routingId)?.frameTreeNodeId) ?? undefined;
    if (frameId !== undefined) {
      sitePermissions.pageMoved(id, frameId);
    }
  });
  webContents.on('render-process-gone', () => sitePermissions.pageMoved(id));
  webContents.on('destroyed', () => sitePermissions.removePage(id));
}
