/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export type StyledPage = Pick<Electron.WebviewTag, 'insertCSS' | 'removeInsertedCSS'>;

export interface PageCss {
  /** Shows the page with this CSS in place of the last one. */
  set: (page: StyledPage, css: string) => void;
  /** Call on every dom-ready: a new page has none of the CSS inserted before. */
  pageReady: (page: StyledPage, css: string) => void;
}

/**
 * Keeps one piece of user CSS in a page. Electron inserts CSS asynchronously and returns the key to remove it only then,
 * so changes run one after another: each one knows the key of the CSS it replaces, and none is left behind.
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
      inserted = null;
      queue = Promise.resolve();
      update(page);
    }
  };
}
