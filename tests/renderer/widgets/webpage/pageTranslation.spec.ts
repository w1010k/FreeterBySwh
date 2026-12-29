/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPageTranslation } from '@/widgets/webpage/pageTranslation';
import { translateApplyJs, translateCollectJs, translateLogCaptureJs, translateRestoreJs } from '@/widgets/webpage/translate';

const settle = async () => { for (let i = 0; i < 20; i++) { await Promise.resolve(); } };

function setup(translateTexts: (texts: string[]) => Promise<string[]> = async texts => texts.map(t => `KO:${t}`)) {
  const batches: string[][] = [['Hello']];
  const page = {
    url: 'https://site.test/a',
    executeJavaScript: jest.fn(async (js: string): Promise<unknown> => (js === translateCollectJs ? batches.shift() ?? [] : undefined)),
    getURL: () => page.url,
    isLoading: jest.fn(() => false),
  };
  const onChange = jest.fn();
  const translate = jest.fn(translateTexts);
  const translation = createPageTranslation({ getPage: () => page, translateTexts: translate, onChange });
  return { translation, page, batches, translate, state: () => onChange.mock.calls.at(-1)?.[0] };
}

describe('createPageTranslation()', () => {
  it('translates until the page has no text left, and puts the page back when toggled off', async () => {
    const { translation, page, batches, translate, state } = setup();
    batches.push(['World']);
    translation.toggle();
    expect(state()).toEqual({ on: true, status: 'busy' });
    await settle();
    expect(translate.mock.calls).toEqual([[['Hello']], [['World']]]);
    expect(page.executeJavaScript).toHaveBeenCalledWith(translateApplyJs(['KO:Hello']));
    expect(state()).toEqual({ on: true, status: 'idle' });

    translation.toggle();
    expect(page.executeJavaScript).toHaveBeenLastCalledWith(translateRestoreJs);
    expect(state()).toEqual({ on: false, status: 'idle' });
  });

  it('translates new text without a status, and nothing while it is off', async () => {
    const { translation, batches, translate, state } = setup();
    translation.textChanged();
    await settle();
    expect(translate).not.toHaveBeenCalled();

    translation.toggle();
    await settle();
    batches.push(['Later']);
    translation.textChanged();
    expect(state()).toEqual({ on: true, status: 'idle' });
    await settle();
    expect(translate).toHaveBeenLastCalledWith(['Later']);
  });

  it('goes round once more for text reported while the last collect of a run is out', async () => {
    const { translation, page, translate } = setup();
    const collects: ((texts: string[]) => void)[] = [];
    page.executeJavaScript.mockImplementation(js => (
      js === translateCollectJs ? new Promise(resolve => { collects.push(resolve); }) : Promise.resolve(undefined)
    ));
    translation.toggle();
    collects.shift()!(['Hello']);
    await settle();
    translation.textChanged();
    translation.textChanged();
    collects.shift()!([]);
    await settle();
    expect(collects).toHaveLength(1);
    collects.shift()!(['Later']);
    await settle();
    expect(translate.mock.calls).toEqual([[['Hello']], [['Later']]]);
  });

  it('keeps console.log for the page on every dom-ready, and goes on after a load on the same site', async () => {
    const { translation, page, batches, translate } = setup();
    translation.pageReady();
    expect(page.executeJavaScript.mock.calls).toEqual([[translateLogCaptureJs]]);
    translation.toggle();
    await settle();
    page.url = 'https://site.test/b';
    batches.push(['Next page']);
    translation.pageReady();
    await settle();
    expect(translate).toHaveBeenLastCalledWith(['Next page']);
  });

  it('turns off, and sends nothing, on another site', async () => {
    const { translation, page, batches, translate, state } = setup();
    translation.toggle();
    await settle();
    page.url = 'https://intranet.test/';
    batches.push(['Secret']);
    translation.pageReady();
    await settle();
    expect(translate).toHaveBeenCalledTimes(1);
    expect(state()).toEqual({ on: false, status: 'idle' });
  });

  it('puts the page back and reports a failed request, unless the user turned translation off meanwhile', async () => {
    const failing = setup(async () => { throw new Error('429'); });
    failing.translation.toggle();
    await settle();
    expect(failing.page.executeJavaScript).toHaveBeenLastCalledWith(translateRestoreJs);
    expect(failing.state()).toEqual({ on: false, status: 'failed' });

    let fail!: (error: Error) => void;
    const cancelled = setup(() => new Promise((_resolve, reject) => { fail = reject; }));
    cancelled.translation.toggle();
    await settle();
    cancelled.translation.toggle();
    fail(new Error('429'));
    await settle();
    expect(cancelled.state()).toEqual({ on: false, status: 'idle' });
  });

  it.each([
    ['is not loading', () => false, 'failed'],
    ['is loading another page', () => true, 'idle'],
    ['is gone', () => { throw new Error('detached'); }, 'idle'],
  ])('a failed page script while the page %s ends as %3$s', async (_name, isLoading, status) => {
    const { translation, page, state } = setup();
    page.isLoading.mockImplementation(isLoading);
    page.executeJavaScript.mockImplementation(async js => {
      if (js === translateCollectJs) { throw new Error('script failed'); }
      return undefined;
    });
    translation.toggle();
    await settle();
    expect(state()).toEqual({ on: status !== 'failed', status });
  });
});
