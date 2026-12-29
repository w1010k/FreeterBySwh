/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPageCss } from '@/widgets/webpage/pageCss';

const settle = async () => { for (let i = 0; i < 20; i++) { await Promise.resolve(); } };

/** A page that inserts CSS only when `finishInserts` is called. */
function setup() {
  const shown = new Map<string, string>();
  const waiting: (() => void)[] = [];
  let n = 0;
  const page = {
    insertCSS: jest.fn((css: string) => new Promise<string>(resolve => {
      waiting.push(() => { const key = `key${++n}`; shown.set(key, css); resolve(key); });
    })),
    removeInsertedCSS: jest.fn(async (key: string) => { shown.delete(key); }),
  };
  const finishInserts = async () => {
    await settle();
    while (waiting.length > 0) {
      waiting.shift()!();
      await settle();
    }
  };
  /** A new page; in another process the keys start again. */
  const navigate = (isNewProcess = false) => {
    shown.clear();
    if (isNewProcess) {
      n = 0;
    }
  };
  return { page, finishInserts, shown: () => [...shown.values()], navigate };
}

describe('createPageCss()', () => {
  it('leaves only the last CSS when it changes again before the first one was inserted', async () => {
    const { page, finishInserts, shown } = setup();
    const pageCss = createPageCss();
    pageCss.pageReady(page, 'a{}');
    await settle();
    pageCss.set(page, 'b{}');
    pageCss.set(page, 'c{}');
    await finishInserts();
    expect(shown()).toEqual(['c{}']);
    expect(page.insertCSS.mock.calls).toEqual([['a{}'], ['c{}']]);
  });

  it('does not insert the same CSS twice, and removes it when it becomes blank', async () => {
    const { page, finishInserts, shown } = setup();
    const pageCss = createPageCss();
    pageCss.pageReady(page, 'a{}');
    pageCss.set(page, 'a{}');
    await finishInserts();
    expect(page.insertCSS).toHaveBeenCalledTimes(1);
    pageCss.set(page, '  ');
    await finishInserts();
    expect(shown()).toEqual([]);
    expect(page.insertCSS).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('inserts the CSS again in a new page (new process: %s)', async isNewProcess => {
    const { page, finishInserts, shown, navigate } = setup();
    const pageCss = createPageCss();
    pageCss.pageReady(page, 'a{}');
    await finishInserts();
    navigate(isNewProcess);
    pageCss.pageReady(page, 'a{}');
    await finishInserts();
    expect(shown()).toEqual(['a{}']);
  });

  it.each(['before', 'after'])('can remove CSS set while the new page was loading, when its insert ended %s dom-ready', async when => {
    const { page, finishInserts, shown, navigate } = setup();
    const pageCss = createPageCss();
    pageCss.pageReady(page, 'a{}');
    await finishInserts();
    navigate();
    pageCss.set(page, 'b{}');
    await (when === 'before' ? finishInserts() : settle());
    pageCss.pageReady(page, 'b{}');
    await finishInserts();
    expect(shown()).toEqual(['b{}']);
    pageCss.set(page, 'c{}');
    await finishInserts();
    expect(shown()).toEqual(['c{}']);
    pageCss.set(page, '');
    await finishInserts();
    expect(shown()).toEqual([]);
  });

  it('keeps the CSS of a page in a new process when the old page answers late with the same key', async () => {
    const { page, finishInserts, shown, navigate } = setup();
    const pageCss = createPageCss();
    let answerOldPage!: (key: string) => void;
    page.insertCSS.mockImplementationOnce(() => new Promise(resolve => { answerOldPage = resolve; }));
    pageCss.pageReady(page, 'a{}');
    await settle();
    navigate(true);
    pageCss.pageReady(page, 'a{}');
    await settle();
    answerOldPage('key1');
    await finishInserts();
    expect(shown()).toEqual(['a{}']);
  });

  it('does not wait for an insert the old page never answered', async () => {
    const { page, finishInserts, shown } = setup();
    const pageCss = createPageCss();
    page.insertCSS.mockImplementationOnce(() => new Promise(() => undefined));
    pageCss.pageReady(page, 'a{}');
    await settle();
    pageCss.set(page, 'b{}');
    pageCss.pageReady(page, 'b{}');
    await finishInserts();
    expect(shown()).toEqual(['b{}']);
    expect(page.insertCSS.mock.calls).toEqual([['a{}'], ['b{}']]);
  });

  it('goes on after a failed insert', async () => {
    const { page, finishInserts, shown } = setup();
    const pageCss = createPageCss();
    page.insertCSS.mockRejectedValueOnce(new Error('gone'));
    pageCss.pageReady(page, 'a{}');
    await settle();
    pageCss.set(page, 'b{}');
    await finishInserts();
    expect(shown()).toEqual(['b{}']);
  });
});
