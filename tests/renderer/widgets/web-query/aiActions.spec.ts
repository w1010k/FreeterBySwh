/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { webQueryAiActions } from '@/widgets/web-query/aiActions';
import { fixtureEntry, fixtureSettings } from '@tests/widgets/web-query/fixtures';

const [query] = webQueryAiActions;

describe('webQueryAiActions', () => {
  it('query runs the widget query with the entry index (default 0)', async () => {
    const run = jest.fn(() => 'ok');
    await expect(Promise.resolve(query.run({ api: { query: run }, settings: {} }, { text: 'cats' }))).resolves.toEqual({ ok: true, value: null });
    expect(run).toHaveBeenCalledWith('cats', 0);
  });

  it('answers not_found for an entry the widget does not have, and not_ready without the api', async () => {
    await expect(Promise.resolve(query.run({ api: { query: () => 'not_configured' }, settings: {} }, { text: 'x', entry: 3 }))).resolves.toMatchObject({ code: 'not_found' });
    await expect(Promise.resolve(query.run({ api: { query: () => 'not_current' }, settings: {} }, { text: 'x' }))).resolves.toMatchObject({ code: 'not_ready' });
    await expect(Promise.resolve(query.run({ api: {}, settings: {} }, { text: 'x' }))).resolves.toMatchObject({ code: 'not_ready' });
  });

  it('parse needs non-empty text and a non-negative integer entry', () => {
    expect(query.parse({ text: '' })).toBeUndefined();
    expect(query.parse({ text: 'x', entry: -1 })).toBeUndefined();
    expect(query.parse({ text: 'x', entry: 1 })).toEqual({ text: 'x', entry: 1 });
  });

  it('describes the query with the entry description', () => {
    const settings = fixtureSettings({ entries: [fixtureEntry({ engine: '', descr: 'Docs search', url: 'https://d.test/?q=QUERY' })] });
    expect(query.describe({ text: 'cats' }, 'Search', settings)).toBe('Run query "cats" (Docs search) in web query widget "Search"');
  });

  it('names the built-in engine next to a user placeholder, since the placeholder can be any text', () => {
    const own = fixtureSettings({ entries: [fixtureEntry({ engine: 'goog', placeholder: 'Company wiki' })] });
    expect(query.describe({ text: 'cats' }, 'Search', own)).toBe('Run query "cats" (Company wiki, Google) in web query widget "Search"');
    const auto = fixtureSettings({ entries: [fixtureEntry({ engine: 'goog' })] });
    expect(query.describe({ text: 'cats' }, 'Search', auto)).toBe('Run query "cats" (Search Google) in web query widget "Search"');
  });
});
