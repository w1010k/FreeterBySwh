/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPageCss } from '@/widgets/webpage/pageCss';

const settle = async () => { for (let i = 0; i < 20; i++) { await Promise.resolve(); } };

/** A page that inserts CSS only when `finishInsert` is called. */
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
  return { page, finishInserts, shown: () => [...shown.values()], navigate: () => shown.clear() };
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

  it('inserts the CSS again in a new page, without removing a key of the old one', async () => {
    const { page, finishInserts, shown, navigate } = setup();
    const pageCss = createPageCss();
    pageCss.pageReady(page, 'a{}');
    await finishInserts();
    navigate();
    pageCss.pageReady(page, 'a{}');
    await finishInserts();
    expect(shown()).toEqual(['a{}']);
    expect(page.removeInsertedCSS).not.toHaveBeenCalled();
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
