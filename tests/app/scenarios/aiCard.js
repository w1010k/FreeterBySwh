/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { serve } = require('../lib/site');

const row = (...cells) => `<tr>${cells.map(cell => `<td>${cell}`).join('')}<td><button class=ok>승인</button> <button>반려</button></tr>`;
const pages = {
  '/rows': `<title>경비 승인</title><table>${row('박지우', '택시비', '32,000원')}${row('김하늘', '식대', '18,000원')}${row('김하늘', '식대', '81,000원')}</table>`,
  '/divs': `<title>승인함</title><style>.row { display: flex } .cell { width: 120px }</style><main>${[['박지우', '320,000원'], ['김하늘', '18,000원']]
    .map(([who, won]) => `<div class=row><div class=cell>${who}</div><div class=cell>${won}</div><div class=cell>대기 <button class=ok>승인</button></div></div>`).join('')}</main>`,
  '/icons': `<title>자료실</title><table><tr><td>205<td>신입사원 교육 자료<td><img src="/i/btn_x1.gif" width=20 height=20 onclick="if (confirm('정말 처리하시겠습니까?')) location.href = '/del.do?no=205'"></tr>
<tr><td>204<td>회의실 예약표<td><img src="/i/btn_x1.gif" width=20 height=20></tr></table>`,
  '/chat': `<title>메신저</title><div><div># 디자인</div><div><p>정하늘: 시안 올렸어요</p></div><div id=c contenteditable role=textbox style="min-height:40px">시안 2번으로 확정합니다</div></div>
<script>c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); fetch('/api/m', { method: 'POST', body: c.innerText }) } }</script>`,
  '/form': `<title>일정 편집</title><div><h2>일정</h2><label>제목 <input value="주간 회의"></label><div>참석자 <span>박지우 기획팀 <u>×</u></span> <span>이서연 디자인팀 <u>×</u></span></div>
<div>위치 <button aria-haspopup=listbox>판교 5층</button></div><div>결제 카드 4111 1111 1111 1111, 계좌 110-123-456789, 주민번호 900101-1234567</div>
<div>비밀번호 <input type=password value=hunter2></div><p><button id=s onclick="fetch('/api/s', { method: 'POST', body: '{}' })">저장</button><button>취소</button></p></div>`,
  '/switch': `<title>설정</title><x-a></x-a><script>customElements.define('x-a', class extends HTMLElement { connectedCallback() {
  this.attachShadow({ mode: 'open' }).innerHTML = '<style>button { width: 42px; height: 24px; position: relative } button::after { content: ""; position: absolute; inset: 3px; background: #36c }</style><div><div>이메일 알림</div><button></button></div>';
  this.shadowRoot.querySelector('button').onclick = () => fetch('/api/set', { method: 'PATCH', body: '{"email":false}' }) } })</script>`,
  '/reused': `<title>목록</title><table><tr><td id=n>김하늘 식대<td id=w>18,000원<td><button id=b onclick="fetch('/api/ok', { method: 'POST', body: w.textContent })">승인</button></tr><tr><td>다른 줄<td><button>승인</button></tr></table>`,
  '/ticking': `<title>주문</title><table><tr><td>가나전자<td id=w>70,000<td id=ago>3초 전<td><button id=b onclick="fetch('/api/buy', { method: 'POST', body: '{}' })">구매</button></tr><tr><td>다른 줄<td><button>구매</button></tr></table>
<script>let i = 0; setInterval(() => { ago.textContent = (++i) + '초 전'; if (location.search) w.textContent = '70,' + (100 + i) }, 120)</script>`
};

const card = {
  keeps: 'a card that can be answered: it shows which row, file or person it is about, hides secrets, and asks again when that changes',
  limit: 90,
  seed: ({ seed }) => {
    card.site = serve(pages, { isChange: url => /del/.test(url) });
    seed([{ type: 'webpage', settings: { url: `${card.site.base}/rows` } }]);
  },
  run: async ({ check, panel, tab, sleep }) => {
    const { base, received } = card.site;
    const user = await tab('/rows');
    const ai = panel();
    const act = async (path, code, onAsk = () => false) => {
      await user.loadURL(base + path);
      received.length = 0;
      const { asks, out } = await ai.run(code, onAsk);
      await sleep(250);
      return { asks, text: asks[0] ?? '', out };
    };

    let { text, asks, out } = await act('/rows', `await page.click('tr:nth-child(2) .ok')`);
    check('the same button in each row: the row is on the card', /김하늘 식대 18,000원/.test(text) && !/박지우|81,000/.test(text) && /경비 승인/.test(text), text);
    ({ text } = await act('/divs', `await page.click('.row:nth-child(2) .ok')`));
    check('a row made of div is a row too', /김하늘 18,000원 대기/.test(text) && !/박지우/.test(text), text);
    ({ text } = await act('/icons', `await page.click('tr:nth-child(1) img'); await page.acceptDialog()`));
    check('a picture without a name: its row and its file are on the card', /205 신입사원 교육 자료/.test(text) && /btn_x1\.gif/.test(text) && !received.length, text);
    ({ text } = await act('/chat', `await page.focus('#c'); await page.keyboard.press('End'); await page.keyboard.press('Enter')`));
    check('a chat: the channel and the key are on the card', /# 디자인/.test(text) && /Press Enter/.test(text) && !received.length, text);
    ({ text } = await act('/form', `await page.click('#s')`));
    check('a form: people and places that are not in a field are on the card', /박지우 기획팀/.test(text) && /이서연 디자인팀/.test(text) && /판교 5층/.test(text), text);
    check('card numbers, resident numbers and passwords are not, a bank account is', !/4111|1234567|hunter2/.test(text) && /110-123-456789/.test(text), text);
    ({ text, asks, out } = await act('/switch', `await page.click('@' + /button[^\\n]*ref=(\\d+)/.exec(await page.snapshot())[1])`));
    check('a switch in a shadow root, drawn with CSS: it can be pressed, and the card says what it is for', asks.length === 1 && /이메일 알림/.test(text) && !received.length, [text, out]);

    const change = code => (_text, times) => (times === 1 ? user.executeJavaScript(`${code}; true`) : true);
    ({ asks } = await act('/reused', `await page.click('#b')`, change(`n.textContent = '박지우 식대'; w.textContent = '81,000원'`)));
    check('another row in its place while the user reads: asked again', asks.length === 2 && /박지우 식대 81,000/.test(asks[1]) && received.length === 1, [asks, received]);
    ({ asks } = await act('/reused', `await page.click('#b')`, change(`w.textContent = '81,000원'`)));
    check('another amount: asked again', asks.length === 2 && received.length === 1, [asks, received]);
    ({ asks } = await act('/ticking', `await page.click('#b')`, () => true));
    check('only the time goes on: asked once', asks.length === 1 && received.length === 1, [asks, received]);
    ({ asks, out } = await act('/ticking?price', `await page.click('#b')`, () => true));
    check('a price that never stands still: asked three times, and not pressed', asks.length === 3 && !received.length, [asks, received, out]);
  }
};

module.exports = { 'ai-card': card };
