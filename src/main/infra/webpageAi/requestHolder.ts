/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Session, WebContents } from 'electron';

type Request = Electron.OnBeforeRequestListenerDetails;
/** Answers whether a request may leave. */
type Decide = (request: Request) => Promise<boolean>;
/** The same for a request of another tab, or of a worker that tabs share. True at once: it is none of the AI's business. */
type DecideOther = (request: Request) => true | Promise<boolean>;

interface Watched {
  pages: Set<WebContents>;
  others: Map<WebContents, DecideOther>;
}

/**
 * Holds the HTTP requests of the AI's tabs, and of what works for them. A session is shared with the user's tabs and takes one
 * listener, so the listener is there only while the AI has a tab. An error while judging blocks the request.
 */
export function createRequestHolder() {
  const decideById = new Map<number, Decide>();
  const stopById = new Map<number, () => void>();
  const watchedBySession = new Map<Session, Watched>();

  const remove = (page: WebContents): void => {
    const { id } = page;
    decideById.delete(id);
    stopById.get(id)?.();
    stopById.delete(id);
    for (const [session, { pages, others }] of watchedBySession) {
      others.delete(page);
      if (pages.delete(page) && pages.size === 0) {
        watchedBySession.delete(session);
        session.webRequest.onBeforeRequest(null);
      }
    }
  };

  const watch = (session: Session): Watched => {
    const watched: Watched = { pages: new Set(), others: new Map() };
    watchedBySession.set(session, watched);
    session.webRequest.onBeforeRequest((request, callback) => {
      const decide = request.webContentsId === undefined ? undefined : decideById.get(request.webContentsId);
      const answers = decide ? [decide(request)] : [...watched.others.values()].map(decideOther => decideOther(request)).filter(answer => answer !== true);
      if (answers.length === 0) {
        callback({});
      } else {
        Promise.all(answers).then(all => callback({ cancel: !all.every(Boolean) }), () => callback({ cancel: true }));
      }
    });
    return watched;
  };

  return {
    add: (page: WebContents, decide: Decide, decideOther: DecideOther): void => {
      decideById.set(page.id, decide);
      const { pages, others } = watchedBySession.get(page.session) ?? watch(page.session);
      pages.add(page);
      others.set(page, decideOther);
      const onDestroyed = () => remove(page);
      page.once('destroyed', onDestroyed);
      stopById.set(page.id, () => page.off('destroyed', onDestroyed));
    },
    remove
  };
}
export type RequestHolder = ReturnType<typeof createRequestHolder>;
