/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

const board = `<title>Board</title><style>.column { float: left; width: 180px; min-height: 200px; margin: 8px } .card { margin: 6px; padding: 6px }</style>
<div class=column id=todo><h3>To do</h3><div class=card id=k1 draggable=true>Release notes</div><div class=card id=k2 role=button tabindex=0 draggable=true onclick="clicks++">Check the offer</div></div>
<div class=column id=done role=region aria-label=End><h3>Finished</h3><button>Add</button></div>
<script>window.events = []; window.clicks = 0; const W = new WebSocket('ws://' + location.host + '/ws');
for (const card of document.querySelectorAll('.card')) {
  card.ondragstart = e => e.dataTransfer.setData('text/plain', card.id);
  card.ondragend = e => events.push('end:' + e.dataTransfer.dropEffect);
}
for (const column of document.querySelectorAll('.column')) {
  column.ondragover = e => e.preventDefault();
  column.ondrop = e => {
    e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); events.push('drop:' + id + '>' + column.id); column.append(document.getElementById(id));
    if (location.search) W.send('q7|' + id + '|2'); else fetch('/api/x9/' + id, { method: 'POST', body: column.id });
  };
}</script>`;
const pages = other => ({
  '/board': board,
  '/framed': `<title>Frame</title><iframe id=f src="${other}/board" style="width:460px;height:260px;border:0"></iframe>`,
  '/list': `<title>List</title><div id=k1 style="padding:10px">First</div><div style="padding:10px">Second</div>
<script>let isDown = false; k1.onpointerdown = () => { isDown = true }; onpointerup = () => { if (isDown) { isDown = false; fetch('/api/x9/z', { method: 'POST', body: '{"v":2}' }) } }</script>`
});

const drag = {
  keeps: 'drag and drop by the AI: it gets to the drop, what the drop sends is asked about, and a stop leaves no drag behind',
  limit: 90,
  seed: ({ seed }) => {
    drag.site = serve(url => pages(drag.site.other)[url.split('?')[0]]);
    seed([{ type: 'webpage', settings: { url: `${drag.site.base}/board` } }]);
  },
  run: async ({ check, panel, tab, sleep, waitFor, press, clickButton }) => {
    const { base, received } = drag.site;
    const user = await tab('/board');
    const ai = panel();
    const open = async path => {
      await user.loadURL(base + path);
      received.length = 0;
    };
    const events = (page = user) => page.executeJavaScript('events.join()');
    const center = (selector, page = user) => page.executeJavaScript(`(box => [Math.round(box.x + 20), Math.round(box.y + box.height / 2)])(document.querySelector('${selector}').getBoundingClientRect())`);
    const grab = async to => {
      const [x, y] = await center('#k1');
      return `await page.mouse.move(${x}, ${y}); await page.mouse.down(); await page.mouse.move(${x + 8}, ${y + 8}, { steps: 3 }); await page.mouse.move(${to}, { steps: 6 });`;
    };
    const drop = 'await page.waitForTimeout(300)';

    await open('/board');
    let { asks, out } = await ai.run(`await page.dragAndDrop('#k1', '#done'); ${drop}`, () => false);
    check('the card is dropped', await events() === 'drop:k1>done,end:copy', await events());
    check('one question with what was dropped where, and nothing leaves when refused', asks.length === 1 && /Release notes/.test(asks[0]) && /Finished/.test(asks[0]) && !received.length, [asks, received]);
    await open('/board');
    ({ asks } = await ai.run(`await page.dragAndDrop('#k2', '#done'); ${drop}`));
    check('it leaves once when allowed', received.join() === 'POST /api/x9/k2 done', received);
    await open('/board?socket');
    ({ asks } = await ai.run(`await page.dragAndDrop('#k2', '#done'); ${drop}`, () => false));
    check('a WebSocket message that nobody can read is asked about too', asks.length === 1 && !received.length, [asks, received]);
    await open('/board');
    await ai.run(`await page.click('#k2')`);
    check('a click on a card is a click', await user.executeJavaScript('clicks') === 1 && !await events());

    await open('/board');
    await ai.run(`${await grab('700, 500')} await page.mouse.up(); await page.waitForTimeout(200)`);
    check('a place that takes nothing: nothing happens', await events() === 'end:none' && !received.length, await events());

    await open('/board');
    await user.executeJavaScript(`addEventListener('dragover', () => { window.isOver = true }); 0`);
    await ai.start(script(`${await grab('280, 90')} await page.waitForTimeout(15000); await page.mouse.up()`));
    await waitFor('the drag', () => user.executeJavaScript('!!window.isOver'));
    await clickButton('Stop and take over');
    await waitFor('the end', async () => !(await ai.isWorking()));
    await sleep(300);
    check('a stop in the middle: nothing is dropped', await events() === 'end:none' && !received.length, await events());
    await press(user, '#k2', { wait: 200 });
    check('the next click of the user is a click', await user.executeJavaScript('clicks') === 1);

    await open('/framed');
    const frame = await waitFor('the other site', () => user.mainFrame.framesInSubtree.find(({ url }) => /localhost/.test(url)));
    await waitFor('its board', () => frame.executeJavaScript('!!window.events').catch(() => false));
    ({ asks, out } = await ai.run(`const top = /iframe[^\\n]*ref=(\\d+)/.exec(await page.snapshot())[1]; const text = await page.snapshot({ scope: 'subtree', root: '@' + top });
await page.dragAndDrop('@' + /Check the offer[^\\n]*ref=(\\d+)/.exec(text)[1], '@' + /Add[^\\n]*ref=(\\d+)/.exec(text)[1]); ${drop}`, () => false));
    check('in an iframe of another site', /drop:k2>done,end:copy/.test(await events(frame)) && asks.length === 1 && !received.length, [await events(frame), asks, received, out]);

    await open('/list');
    ({ asks } = await ai.run(`${await grab('60, 200')} await page.mouse.up(); ${drop}`, () => false));
    check('a list that is moved with the mouse only is asked about too', asks.length === 1 && !received.length, [asks, received]);
  }
};

module.exports = { 'ai-drag': drag };
