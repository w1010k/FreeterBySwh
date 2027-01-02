/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const fs = require('node:fs');
const path = require('node:path');

const fixturesDir = path.join(__dirname, '..', '..', 'renderer', 'data', 'fixtures', 'savedData');
const versions = fs.readdirSync(fixturesDir).map(name => Number(name.slice(1))).sort((a, b) => a - b);
const current = versions.at(-1);
/** The shelf has a note too, and stands before the workflow. */
const note = `[...document.querySelectorAll('[data-widget-type=note]')].find(n => (n.querySelector('textarea')?.value ?? n.innerText).includes('사과'))`;
/** A note with Markdown has both: the editor shows the text, and the hidden field has the one from before. */
const noteText = `(n => n.querySelector('[contenteditable]')?.innerText ?? n.querySelector('textarea').value)(${note})`;

/** Opens the data folder of one saved format in the real app, types in a note and quits. */
const openSavedData = ver => ({
  keeps: `the data of saved format ${ver}: the app opens it, shows it, and saves it again when it quits`,
  limit: 60,
  seed: ({ dataDir }) => fs.cpSync(path.join(fixturesDir, `v${ver}`), dataDir, { recursive: true }),
  run: async ({ dataDir, check, waitFor, inApp, appWindow, quit, press }) => {
    const before = JSON.parse(fs.readFileSync(path.join(dataDir, 'app'), 'utf8'));
    await waitFor('the note of the workflow', () => inApp(`!!${note}`));
    const look = () => inApp(`({
      widgets: [...document.querySelectorAll('[data-widget-type]')].map(w => w.getAttribute('data-widget-type')),
      text: ${noteText}, page: document.body.innerText, webviews: [...document.querySelectorAll('webview')].map(w => w.getAttribute('src') ?? '')
    })`);
    /** Each widget reads its own file, so they do not come up together. What does not come is for the checks below. */
    await waitFor('the list and the page', async () => {
      const { page, webviews } = await look();
      return webviews.length > 0 && (ver === 1 || page.includes('물 주기'));
    }, 10_000).catch(() => undefined);
    const shown = await look();
    const saved = before.obj.entities.workflows['wfl-1'].layout.map(({ widgetId }) => before.obj.entities.widgets[widgetId].type);
    check('every widget of the workflow is there, but for File Explorer, which the app has no more', saved.every(type => shown.widgets.includes(type) || type === 'file-explorer'), shown.widgets);
    check('the workflows are there', ['아침', '저녁'].every(name => shown.page.includes(name)));
    check('the note has its text', shown.text.includes(`사과 세 개와 우유 (v${ver})`), shown.text);
    check('the page opens its address', shown.webviews.some(src => src.startsWith('https://example.com/')), shown.webviews);
    if (ver > 1) {
      check('the to-do list has its items', shown.page.includes(`물 주기 (v${ver})`));
    }

    const page = (await appWindow()).webContents;
    page.focus();
    await press(page, `(${note}.querySelector('[contenteditable]') ?? ${note}.querySelector('textarea'))`, { wait: 200 });
    await page.insertText('덧붙임 ');
    await waitFor('the new text', () => inApp(`${noteText}.includes('덧붙임')`));
    await inApp(`document.querySelectorAll('[role=tab]').forEach(tab => tab.textContent === '저녁' && tab.click())`);
    await quit();
  },
  after: ({ dataDir, check }) => {
    const read = (...file) => fs.readFileSync(path.join(dataDir, ...file), 'utf8');
    const before = JSON.parse(fs.readFileSync(path.join(fixturesDir, `v${ver}`, 'app'), 'utf8'));
    const after = JSON.parse(read('app'));
    check('the app saved its state in the current format', after.ver === current, after.ver);
    check('no project, workflow or widget is lost', ['projects', 'workflows', 'widgets'].every(
      kind => Object.keys(after.obj.entities[kind]).sort().join() === Object.keys(before.obj.entities[kind]).sort().join()
    ));
    check('the change just before the end is saved', after.obj.entities.projects[`home-v${ver}`].currentWorkflowId === 'wfl-2');
    check('the text typed just before the end is saved', read('widgets', 'note-1', 'note').includes('덧붙임'), read('widgets', 'note-1', 'note'));
    check('the old file is kept aside', ver === current || JSON.parse(read(`app-old-v${ver}`)).ver === ver);
  }
});

module.exports = Object.fromEntries(versions.map(ver => [`saved-data-v${ver}`, openSavedData(ver)]));
