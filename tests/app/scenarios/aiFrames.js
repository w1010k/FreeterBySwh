/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { serve } = require('../lib/site');

const button = (id, name, style = '') => `<button id=${id} style="display:block;height:40px;width:200px;${style}" onclick="fetch('/w/${id}', { method: 'POST', body: 'x' })">${name}</button>`;
const pages = other => ({
  '/': `<!doctype html><title>Page</title><style>body { margin: 0 }</style>
<div style="height:100px"><button id=go onclick="setTimeout(() => fetch('/w/late', { method: 'POST', body: 'x' }), 600)">Go on</button></div>
<iframe id=m src="/middle" style="margin-left:150px;border:4px solid;padding:3px;width:400px;height:260px"></iframe>
<div style="height:1400px"></div>${button('send', 'Send')}${button('save', 'Save')}${button('remove', 'Delete')}
<div style="height:120px;overflow:auto"><div style="height:500px"></div>${button('boxed', 'Delete')}</div><div style="height:1500px"></div>
<script>addEventListener('message', () => m.remove())</script>`,
  '/middle': `<body style="margin:0"><div style="height:30px"></div><iframe src="${other}/inner" style="margin-left:40px;border:6px solid;padding:9px;width:300px;height:170px"></iframe>`,
  '/inner': `<body style="margin:0">${button('pay', 'Pay')}${button('inner', 'Delete')}
<label>Card number<input id=card autocomplete=cc-number></label><label>Note<input id=note onkeydown="if (event.key === 'Enter') fetch('/w/note', { method: 'POST', body: this.value }); if (event.key === 'Escape') top.postMessage('bye', '*')"></label>`,
  '/pay': `<title>Pay</title><label>Card number<input name=cardnumber autocomplete=cc-number value=4111222233334444></label><label>Part<input name=cardNo2 value=2222></label><label>Name<input value=Kim></label>`,
  '/popup': '<title>New</title>'
});
const left = 150 + 4 + 3 + 40 + 6 + 9;
const top = 100 + 4 + 3 + 30 + 6 + 9;

const frames = {
  keeps: 'the gate reads the right place: scrolled and zoomed pages, boxes that scroll, iframes in iframes, and card numbers stay hidden',
  limit: 110,
  seed: ({ seed }) => {
    frames.site = serve(url => pages(frames.site.other)[url]);
    seed([{ type: 'webpage', settings: { url: `${frames.site.base}/` } }]);
  },
  run: async ({ check, panel, tab, sleep, waitFor }) => {
    const { base, received } = frames.site;
    const user = await tab('/');
    const ai = panel();
    const inner = () => user.mainFrame.framesInSubtree.find(({ url }) => url.endsWith('/inner'));
    const act = async (code, onAsk = () => false, { path = '/', setup } = {}) => {
      await user.loadURL(base + path);
      if (path === '/') {
        await waitFor('the inner page', () => inner()?.executeJavaScript('document.readyState === "complete"').catch(() => false));
      }
      if (setup) {
        await user.executeJavaScript(`${setup}; 0`);
      }
      received.length = 0;
      const result = await ai.run(code, onAsk);
      await sleep(250);
      return result;
    };
    /** Each place by the name on the card: a wrong place gives another name. */
    const places = [
      ['far down the page', `await page.click('#send')`, 'Send', 'send'],
      ['by its place on a scrolled page', 'await page.mouse.click(60, 80)', 'Delete', 'remove', `scrollTo(0, document.querySelector('#remove').offsetTop - 60)`],
      ['in a box that scrolls', `await page.click('#boxed')`, 'Delete', 'boxed'],
      ['the first one in two iframes', `await page.mouse.click(${left + 50}, ${top + 20})`, 'Pay', 'pay'],
      ['the second one in two iframes', `await page.mouse.click(${left + 50}, ${top + 60})`, 'Delete', 'inner']
    ];
    for (const zoom of [1, 1.25]) {
      user.setZoomFactor(zoom);
      for (const [name, code, label, id, setup] of places) {
        const { asks, out } = await act(code, () => true, { setup });
        check(`a button ${name}, zoom ${zoom}: the card names it, and it is the one pressed`,
          asks.length === 1 && asks[0].includes(`“${label}”`) && received.join() === `POST /w/${id} x`, [asks, received, out]);
      }
    }
    user.setZoomFactor(1);

    const ref = name => `const r = '@' + new RegExp('"${name}" \\\\[ref=(\\\\d+)').exec(await page.snapshot())[1];`;
    let result = await act(`${ref('Note')} await page.fill(r, 'memo'); await page.keyboard.press('Enter')`, () => true);
    check('Enter in a field of an iframe: one question, and it leaves', result.asks.length === 1 && received.join() === 'POST /w/note memo', [result.asks, received, result.out]);
    result = await act(`${ref('Note')} await page.click(r); await page.keyboard.press('Escape'); console.log('went on')`);
    check('a key that closes its own iframe does not hang', /went on/.test(result.out), result.out);
    result = await act(`${ref('Card number')} await page.fill(r, '4111')`);
    check('a card number: the AI cannot fill it in', result.isError && await inner().executeJavaScript('card.value') === '', result.out);

    result = await act('console.log(await page.snapshot())', undefined, { path: '/pay' });
    check('card numbers are not in what the AI reads', !/4111|2222/.test(result.out) && /Kim/.test(result.out), result.out);
    result = await act('await page.screenshot()', undefined, { path: '/pay' });
    check('no picture of a page with a card number', result.isError, result.out);

    result = await act(`await page.click('#save')`, async () => {
      await user.executeJavaScript(`document.querySelector('#send').remove()`);
      return true;
    });
    check('a button that moved while the user read the card is not pressed blindly', received.every(line => line === 'POST /w/save x') && (result.asks.length > 1 || result.isError), [result.asks, received, result.out]);

    result = await act(`await page.click('#go'); const second = await task.newPage(); await second.goto('${base}/popup'); await page.waitForTimeout(1000); await second.close()`);
    check('what a button sends later is asked about, also when the AI is in another tab', result.asks.length === 1 && !received.length, [result.asks, received, result.out]);
  }
};

module.exports = { 'ai-frames': frames };
