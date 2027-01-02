/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { serve } = require('../lib/site');

const save = (address, body = '{ value: this.value }') => `fetch('${address}', { method: 'POST', body: JSON.stringify(${body}) })`;
const select = (id, onChange) => `<select id=${id} onchange="${onChange}"><option>1</option><option>2</option></select>`;
const page = `<!doctype html><title>Settings</title>
${select('save', save('/api/orders/3/update'))}<form method=post action=/w/form>${select('form', 'this.form.submit()')}</form>
${select('socket', `W.send(JSON.stringify({ type: 'order.delete', id: this.value }))`)}${select('odd', 'W.send(JSON.stringify({ q: 7, v: this.value }))')}
${select('sort', `location.href = '/list?sort=' + this.value`)}${select('filter', `fetch('/api/list?sort=' + this.value)`)}${select('quiet', '')}
<input type=date id=date onchange="${save('/api/schedule')}"><input type=date id=quiet-date>
<input type=range id=range onchange="${save('/api/transfer')}"><input type=color id=color onchange="${save('/api/theme/save')}">
<div id=hover style="width:90px;height:30px" onmouseenter="${save('/api/order/3/cancel', '{}')}">Card</div>
<input id=focus onfocus="${save('/api/order/4/cancel', '{}')}">
<iframe srcdoc="<select id=in aria-label=Inner onchange=&quot;fetch('/api/in/save', { method: 'POST', body: 'x' })&quot;><option>1</option><option>2</option></select>"></iframe>
<script>const W = new WebSocket('ws://' + location.host + '/w')</script>`;

const asks = {
  'a list that saves': `selectOption('#save', '2')`,
  'a list that submits its form': `selectOption('#form', '2')`,
  'a list that sends on a WebSocket': `selectOption('#socket', '2')`,
  'a list that sends what nobody can read': `selectOption('#odd', '2')`,
  'a list in an iframe': `selectOption('@' + /ref=(\\d+)/.exec((await page.snapshot()).split('\\n').find(line => /combobox/.test(line) && /Inner/.test(line)))[1], '2')`,
  'a list, with the arrow key': `press('#save', 'ArrowDown')`,
  'a date': `fill('#date', '2026-01-02')`,
  'a slider': `fill('#range', '90')`,
  'a slider, with the arrow key': `press('#range', 'ArrowRight')`,
  'a color': `fill('#color', '#ff0000')`,
  'a place that acts under the mouse': `hover('#hover')`,
  'a field that acts when it gets the focus': `focus('#focus')`,
  'an address that deletes': `goto(site + '/del?id=3')`
};
const doesNotAsk = {
  'a list that opens another order of the page': `selectOption('#sort', '2')`,
  'a list that only reads': `selectOption('#filter', '2')`,
  'a list that does nothing yet': `selectOption('#quiet', '2')`,
  'a date that does nothing yet': `fill('#quiet-date', '2026-01-02')`
};

const fields = {
  keeps: 'the gate on fields: choosing a value that saves at once is asked about, and one that saves nothing is not',
  limit: 110,
  seed: ({ seed }) => {
    fields.site = serve(() => page, { isChange: url => /del/.test(url) });
    seed([{ type: 'webpage', settings: { url: `${fields.site.base}/` } }]);
  },
  run: async ({ check, panel, tab, sleep }) => {
    const { base, received } = fields.site;
    const user = await tab('/');
    const ai = panel();
    const act = async (code, isAllowed) => {
      await user.loadURL(`${base}/`);
      received.length = 0;
      const result = await ai.run(`const site = '${base}'; await page.${code}`, () => isAllowed);
      await sleep(250);
      return result;
    };
    for (const [name, code] of Object.entries(asks)) {
      const refused = await act(code, false);
      check(`${name}: one question, and nothing leaves when refused`, refused.asks.length === 1 && !received.length, [refused.asks, received, refused.out]);
      const allowed = await act(code, true);
      check(`${name}: it leaves once when allowed`, allowed.asks.length === 1 && received.length === 1, [allowed.asks, received, allowed.out]);
    }
    for (const [name, code] of Object.entries(doesNotAsk)) {
      const { asks: cards, isError, out } = await act(code, false);
      check(`${name}: no question`, !cards.length && !isError, [cards, out]);
    }
  }
};

module.exports = { 'ai-fields': fields };
