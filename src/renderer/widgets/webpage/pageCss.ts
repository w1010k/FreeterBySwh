/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export type StyledPage = Pick<Electron.WebviewTag, 'insertCSS' | 'removeInsertedCSS'>;

export interface PageCss {
  /** Shows the page with this CSS in place of the last one. */
  set: (page: StyledPage, css: string) => void;
  /** Call on every dom-ready. CSS set while the page was loading may already be in it: it is replaced, not added to. */
  pageReady: (page: StyledPage, css: string) => void;
}

/**
 * Keeps one piece of user CSS in a page. Electron inserts CSS asynchronously and returns the key to remove it only then,
 * so changes run one after another: each one knows the key of the CSS it replaces, and none is left behind. A new page
 * drops what waits for the page before it, which may never answer. The old CSS is removed before the new one is sent:
 * the keys start at 1 again in each process of the page, so later the old key could be that of the new CSS.
 */
export function createPageCss(): PageCss {
  let inserted: { key: string; css: string } | null = null;
  let wanted = '';
  let pageNumber = 0;
  let queue = Promise.resolve();

  const update = (page: StyledPage) => {
    const thisPage = pageNumber;
    queue = queue.then(async () => {
      if (thisPage !== pageNumber || (inserted?.css ?? '') === wanted) {
        return;
      }
      const css = wanted;
      const old = inserted;
      const key = css === '' ? '' : await page.insertCSS(css);
      if (thisPage !== pageNumber) {
        queue = queue.then(() => (inserted?.key === key ? undefined : page.removeInsertedCSS(key))).catch(() => undefined);
        return;
      }
      inserted = css === '' ? null : { key, css };
      if (old) {
        await page.removeInsertedCSS(old.key);
      }
    }).catch(() => undefined);
  };

  return {
    set: (page, css) => {
      wanted = css.trim() === '' ? '' : css;
      update(page);
    },
    pageReady: (page, css) => {
      wanted = css.trim() === '' ? '' : css;
      pageNumber++;
      if (inserted) {
        page.removeInsertedCSS(inserted.key).catch(() => undefined);
      }
      inserted = null;
      queue = Promise.resolve();
      update(page);
    }
  };
}
