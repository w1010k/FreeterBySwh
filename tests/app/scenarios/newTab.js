/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const fs = require('node:fs');
const path = require('node:path');
const { serve } = require('../lib/site');

const newTab = {
  keeps: 'the + of a Webpage widget: it is there on a narrow widget too, its empty tab does not flash white, and no page loads again',
  limit: 60,
  seed: ({ seed, dataDir }) => {
    newTab.site = serve(url => `<title>A title that is much too long for the header of a small widget ${url}</title><body style="background:#0a0">`);
    const { base } = newTab.site;
    seed([
      { type: 'webpage', settings: { url: `${base}/a` }, rect: { x: 0, y: 0, w: 3, h: 8 } },
      { type: 'webpage', name: 'Short', settings: { url: `${base}/b`, urlName: 'Short' }, rect: { x: 3, y: 0, w: 5, h: 8 } },
      { type: 'webpage', settings: { url: `${base}/c`, tabs: [{ url: `${base}/d`, name: '' }] }, rect: { x: 8, y: 0, w: 8, h: 8 } }
    ]);
    const file = path.join(dataDir, 'app');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    saved.obj.ui.appConfig = { uiTheme: 'dark' };
    fs.writeFileSync(file, JSON.stringify(saved));
  },
  run: async ({ check, tab, inApp, appWindow, waitFor }) => {
    const { visits } = newTab.site;
    await Promise.all(['/a', '/b', '/c', '/d'].map(tab));
    const widget = i => `document.querySelectorAll('[data-widget-type=webpage]')[${i}]`;
    const plus = i => `${widget(i)}.querySelector('[aria-label="New Tab"]')`;
    const { webContents } = await appWindow();
    const [left] = await inApp(`(box => [box.x])(${widget(0)}.getBoundingClientRect())`);
    webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(left + 60), y: 84 });
    for (const i of [0, 1, 2]) {
      check(`widget ${i + 1}: + is inside the widget`, await inApp(`(p => { const w = ${widget(i)}.getBoundingClientRect(), b = p.getBoundingClientRect(); return b.width > 0 && b.left >= w.left && b.right <= w.right })(${plus(i)})`));
    }

    const title = () => inApp(`${widget(1)}.children[0].innerText`);
    const before = await title();
    const area = await inApp(`(b => ({ x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), width: 8, height: 8 }))(${widget(1)}.getBoundingClientRect())`);
    const shade = async () => Math.min(...(await webContents.capturePage(area)).toBitmap().subarray(0, 3));
    await waitFor('the page to be drawn: until then it is white itself', async () => await shade() === 0);
    await inApp(`${plus(1)}.click()`);
    const shades = [];
    for (let i = 0; i < 14; i++) {
      shades.push(await shade());
    }
    check('the empty tab is never white in a dark theme', shades.every(shade => shade < 200), shades);
    await inApp(`${widget(1)}.querySelector('[title="Close New Tab"]').click()`);
    await waitFor('the title from before', async () => await title() === before);
    check('closed again: no page was loaded twice', ['/a', '/b', '/c', '/d'].every(url => visits.filter(visit => visit.url === url).length === 1), visits.map(({ url }) => url));
  }
};

module.exports = { 'new-tab': newTab };
