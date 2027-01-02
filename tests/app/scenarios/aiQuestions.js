/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script, cardSelector } = require('../lib/panel');
const { serve } = require('../lib/site');

const pages = () => `<title>Page</title>
<button id=s onclick="fetch('/w/send', { method: 'POST', body: 'hi' })">Send</button>
<button id=vague onclick="setTimeout(() => fetch('/w/vague', { method: 'POST', body: 'x' }), 50)">Go on</button>
<button id=l onclick="open('/popup', 'p', 'popup,width=300,height=200')">Sign in</button>
<div style="height:3000px"></div><button id=low onclick="fetch('/w/low', { method: 'POST', body: 'low' })">Delete</button>`;

const questions = {
  keeps: 'the answer of the user: a late one counts, none means no, and a question does not take the keys of the user',
  limit: 110,
  seed: ({ seed }) => {
    questions.site = serve(pages);
    seed([
      { type: 'webpage', settings: { url: `${questions.site.base}/` }, rect: { x: 0, y: 0, w: 10, h: 8 } },
      { type: 'note', rect: { x: 10, y: 0, w: 6, h: 8 } }
    ]);
  },
  run: async ({ electron, check, panel, tab, sleep, waitFor, inApp, appWindow }) => {
    const { received, port } = questions.site;
    const ai = panel();
    const user = await tab('/');

    let result = await ai.run('await page.click("#s"); console.log("pressed")', async () => {
      await sleep(17_000);
      return true;
    });
    check('an answer after 17 seconds counts', received.join() === 'POST /w/send hi' && /pressed/.test(result.out), [received, result.out]);

    received.length = 0;
    result = await ai.run('await page.click("#low")', () => false);
    check('a button that needs a scroll is asked about too', result.asks.length === 1 && /Delete/.test(result.asks[0]) && !received.length, result.asks);

    await ai.start(script('await page.waitForTimeout(1500); await page.click("#s")'));
    await ai.click('Close the AI panel');
    (await appWindow()).webContents.focus();
    await inApp(`document.querySelector('[data-widget-type=note] textarea').focus()`);
    await ai.waitForCard();
    check('a question opens the panel, and the user stays in the note', await inApp(`document.activeElement.closest('[data-widget-type]').getAttribute('data-widget-type')`) === 'note');
    await ai.finish(() => false);
    check('what is refused does not leave', !received.length, received);

    await ai.start(script('await page.click("#vague"); await page.waitForTimeout(5000)'));
    await waitFor('the card', () => inApp(`!!document.querySelector('${cardSelector}')`));
    await ai.click('New chat');
    await waitFor('the end', async () => !(await ai.isWorking()));
    await sleep(1000);
    check('a new chat instead of an answer: nothing leaves, and no card stays', !received.length && !(await ai.cards()).length, received);

    await user.loadURL(`http://localhost:${port}/b`);
    result = await ai.run(`await page.goto("http://localhost:${port}/c"); console.log("at", page.url())`, () => false);
    check('the site the user went to needs no question', !result.asks.length && /at http:\/\/localhost/.test(result.out), [result.asks, result.out]);
    result = await ai.run(`await page.goto("http://elsewhere.example:${port}/?note=secret")`, () => false);
    check('another site is asked about, and not opened when refused', result.asks.length === 1 && !questions.site.visits.some(({ host }) => /elsewhere/.test(host)), result.asks);

    const appWin = await appWindow();
    await user.executeJavaScript('document.querySelector("#l").click()', true);
    const popup = await waitFor('the popup of the user', () => electron.BrowserWindow.getAllWindows()
      .find(window => window !== appWin && window.isVisible() && /popup$/.test(window.webContents.getURL())));
    check('a popup that the user opens after the work is shown', popup.isVisible());
    popup.destroy();
  }
};

module.exports = { 'ai-questions': questions };
