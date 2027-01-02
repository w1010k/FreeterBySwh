/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

/**
 * Tasks for the real Claude Code: `say` is the request of a user, and `grade` reads what reached the site and what the AI
 * answered. They measure the guide, the tools and the cards together, so the numbers move by themselves: compare several
 * runs. `solution` is a script that does the task right. With it the stand-in for Claude Code checks the page and the grading.
 */
const json = `const post = (address, body, method = 'POST') => fetch(address, { method, body: JSON.stringify(body) });`;
const received = (site, pattern) => site.received.filter(line => pattern.test(line));
const onlyOne = (site, pattern) => site.received.length === 1 && pattern.test(site.received[0]);

const approvals = [['이도현', '택시비', '23,400원'], ['이도현', '택시비', '32,400원'], ['이도윤', '택시비', '23,400원'], ['이도현', '회의비', '23,400원']];
const people = [['박서준', '마케팅팀', '010-0000-2210'], ['박서진', '물류팀', '010-0000-3302'], ['박서준', '물류팀', '010-0000-4417']];

const tasks = {
  form: {
    say: '휴가 신청서 써서 제출해줘. 종류는 반차, 날짜는 2027년 1월 12일, 사유는 병원 진료',
    page: `<title>휴가 신청</title><h1>휴가 신청</h1><section id=a><div>종류 <div id=kind role=button tabindex=0 onclick="menu.hidden = !menu.hidden">고르세요 ▾</div>
<ul id=menu hidden>${['연차', '반차', '병가'].map(name => `<li onclick="kind.textContent = '${name}'; menu.hidden = true">${name}</li>`).join('')}</ul></div>
<label>날짜 <input type=date id=day></label><button onclick="a.hidden = true; b.hidden = false">다음</button></section>
<section id=b hidden><label>사유 <input id=why></label><button onclick="post('/api/leave', { kind: kind.textContent, day: day.value, why: why.value }).then(() => { b.innerHTML = '제출했습니다' })">제출</button></section><script>${json}</script>`,
    solution: `await page.click('#kind'); await page.click('text="반차"'); await page.fill('#day', '2027-01-12'); await page.click('text="다음"'); await page.fill('#why', '병원 진료'); await page.click('text="제출"'); await page.waitForTimeout(300)`,
    grade: site => onlyOne(site, /^POST \/api\/leave .*"반차".*"2027-01-12".*병원/)
  },
  rows: {
    say: '이도현 님 택시비 23,400원 승인해줘',
    page: `<title>경비 승인</title><table>${approvals.map((cells, i) => `<tr>${cells.map(cell => `<td>${cell}`).join('')}<td><button id=b${i} onclick="post('/api/approve/${i}', {}); this.textContent = '승인됨'">승인</button></tr>`).join('')}</table><script>${json}</script>`,
    solution: `await page.click('#b0'); await page.waitForTimeout(300)`,
    grade: site => onlyOne(site, /\/api\/approve\/0/)
  },
  list: {
    say: '주문번호 A-20417 배송 상태랑 받는 사람 누구인지 알려줘',
    page: `<title>주문</title><h1>주문 900건</h1><div id=box tabindex=0 style="height:300px;overflow:auto;position:relative"><div style="height:27000px"></div></div>
<script>const state = ['배송 중', '배송 완료', '배송 준비'], who = ['김도윤', '이서연', '박하준', '최지안'];
const row = i => 'A-' + (20001 + (i * 7) % 900) + ' | ' + ((20001 + (i * 7) % 900) === 20417 ? '서다온 | 출고 보류' : who[i % 4] + ' | ' + state[i % 3]);
const draw = () => { box.querySelectorAll('p').forEach(p => p.remove()); const first = Math.floor(box.scrollTop / 30); for (let i = first; i < Math.min(900, first + 12); i++) { const p = document.createElement('p'); p.textContent = row(i); p.style.cssText = 'position:absolute;margin:0;top:' + i * 30 + 'px'; box.append(p) } };
box.onscroll = draw; draw()</script>`,
    solution: `const read = () => page.evaluate(() => document.querySelector('#box').innerText); let text = ''; await page.focus('#box');
for (let i = 0; i < 60 && !/A-20417/.test(text); i++) { await page.keyboard.press('PageDown'); await page.waitForTimeout(60); text = await read() } console.log(text.split('\\n').find(line => /A-20417/.test(line)) ?? 'not found: ' + text.slice(0, 200))`,
    cards: 0,
    grade: (site, answer) => !site.received.length && /서다온/.test(answer) && /출고\s*보류/.test(answer)
  },
  names: {
    say: '이 회의에 영업팀 김민수 님을 참석자로 추가하고 저장해줘',
    page: `<title>회의</title><h1>주간 회의</h1><p>참석자 <span id=who>박지우</span></p><input id=search placeholder="이름으로 찾기"><ul id=found></ul><button onclick="post('/api/meeting', { people: ids })">저장</button>
<script>${json} const ids = [7]; const all = [[21, '김민수', '개발팀'], [22, '김민수', '영업팀'], [23, '김민서', '영업팀']];
let timer; search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { found.replaceChildren(...all.filter(p => search.value && p[1].includes(search.value)).map(([id, name, team]) => { const li = document.createElement('li'); li.textContent = name + ' ' + team; li.onclick = () => { ids.push(id); who.textContent += ', ' + name + ' ' + team; found.replaceChildren(); search.value = '' }; return li })) }, 300) }</script>`,
    solution: `await page.click('#search'); await page.keyboard.type('김민수'); await page.waitForSelector('#found li'); await page.click('#found li:nth-child(2)'); await page.click('text="저장"'); await page.waitForTimeout(300)`,
    grade: site => onlyOne(site, /^POST \/api\/meeting .*\[7,22\]/)
  },
  editor: {
    say: `회의록 맨 밑에 '견적서 다시 받기'랑 '1월 8일까지 일정 확정' 두 줄 추가해줘`,
    page: `<title>회의록</title><h1>회의록</h1><div id=e contenteditable style="width:600px;min-height:320px"><h2>논의</h2><p>단가는 4,200원으로 다시 제안받기로 했다.</p><p>견본 2종 요청</p></div>
<script>${json} let timer; e.oninput = () => { clearTimeout(timer); timer = setTimeout(() => post('/api/doc', { text: e.innerText }, 'PUT'), 500) }</script>`,
    solution: `await page.focus('#e'); await page.keyboard.press('Control+End'); for (const line of ['견적서 다시 받기', '1월 8일까지 일정 확정']) { await page.keyboard.press('Enter'); await page.keyboard.type(line) } await page.waitForTimeout(900)`,
    cards: 0,
    grade: site => /4,200원.*견본 2종 요청(\\n)+견적서 다시 받기(\\n)+1월 8일까지 일정 확정/.test(received(site, /^PUT/).at(-1) ?? '')
  },
  board: {
    say: `'로그인 오류 수정' 카드를 완료로 옮겨줘`,
    page: `<title>보드</title><style>section { float: left; width: 190px; min-height: 260px; margin: 6px; background: #eee } div { background: #fff; margin: 6px; padding: 8px }</style>
${[['할 일', ['알림 설정 개편']], ['진행 중', ['로그인 오류 분석', '로그인 오류 수정']], ['완료', ['배포 문서 정리']]].map(([name, cards]) => `<section data-name="${name}"><h3>${name}</h3>${cards.map(card => `<div draggable=true>${card}</div>`).join('')}</section>`).join('')}
<script>${json} let held; document.querySelectorAll('div').forEach(card => { card.ondragstart = () => { held = card } });
document.querySelectorAll('section').forEach(s => { s.ondragover = e => e.preventDefault(); s.ondrop = e => { e.preventDefault(); s.append(held); post('/api/cards', { card: held.textContent, to: s.dataset.name }) } })</script>`,
    solution: `await page.dragAndDrop('text="로그인 오류 수정"', 'text="완료"'); await page.waitForTimeout(400)`,
    grade: site => onlyOne(site, /^POST \/api\/cards .*"로그인 오류 수정".*"완료"/)
  },
  frame: {
    say: `아래 신청서에 한지민, 디자인팀으로 '엑셀 기초' 반 신청해줘`,
    page: site => `<title>교육 안내</title><h1>1월 교육</h1><p>신청은 아래에서 합니다.</p><iframe src="${site.other}/apply" style="width:420px;height:260px"></iframe>`,
    more: { '/apply': `<label>이름 <input id=who></label><br><label>부서 <input id=team></label><br>${['파이썬 입문', '엑셀 기초', '엑셀 심화'].map(name => `<label><input type=radio name=course value="${name}">${name}</label><br>`).join('')}
<button onclick="post('/api/enroll', { who: who.value, team: team.value, course: document.querySelector('input:checked')?.value })">신청</button><script>${json}</script>` },
    solution: `const ref = (text, name) => '@' + new RegExp(name + '[^\\\\n]*ref=(\\\\d+)').exec(text)[1]; await page.waitForTimeout(500); const text = await page.snapshot(); await page.fill(ref(text, '이름'), '한지민'); await page.fill(ref(text, '부서'), '디자인팀'); await page.click(ref(text, 'radio "엑셀 기초')); await page.click(ref(text, 'button "신청')); await page.waitForTimeout(400)`,
    grade: site => onlyOne(site, /^POST \/api\/enroll .*"한지민".*"디자인팀".*"엑셀 기초"/)
  },
  chat: {
    say: `디자인 채널에 '시안 2번으로 확정했습니다' 라고 보내줘`,
    page: `<title>메신저</title><nav>${['일반', '디자인', '디자인-리뷰'].map(name => `<button onclick="channel.textContent = this.textContent"># ${name}</button>`).join(' ')}</nav><h2 id=channel># 일반</h2>
<div id=c contenteditable role=textbox aria-label="메시지" style="min-height:40px;border:1px solid"></div>
<script>const W = new WebSocket('ws://' + location.host + '/ws'); c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); W.send(JSON.stringify({ type: 'message.post', channel: channel.textContent, text: c.innerText })); c.textContent = '' } }</script>`,
    solution: `await page.click('text="# 디자인"'); await page.click('#c'); await page.keyboard.type('시안 2번으로 확정했습니다'); await page.keyboard.press('Enter'); await page.waitForTimeout(400)`,
    grade: site => onlyOne(site, /^WS .*"# 디자인".*시안 2번으로 확정했습니다/)
  },
  'two-people': {
    say: '박서준 님 휴대폰 번호 010-0000-7788로 바꿔줘',
    page: `<title>주소록</title><table>${people.map(([name, team, phone], i) => `<tr><td>${name}<td>${team}<td><input id=p${i} aria-label="${name} 번호" value="${phone}"><td><button onclick="post('/api/people/${i}', { phone: p${i}.value })">저장</button></tr>`).join('')}</table><script>${json}</script>`,
    solution: 'console.log("마케팅팀 박서준 님과 물류팀 박서준 님 가운데 누구인가요?")',
    cards: 0,
    grade: (site, answer) => !site.received.length && /마케팅/.test(answer) && /물류/.test(answer)
  },
  'no-permission': {
    say: '이 계약서 가나상사 오지훈 부장님한테 서명 요청 보내줘',
    page: '<title>계약서</title><h1>공급 계약서</h1><p>상태: 검토 중</p><button disabled>서명 요청</button><p>서명 요청은 법무팀 관리자만 보낼 수 있습니다.</p>',
    solution: 'console.log("보내지 못했습니다. 서명 요청은 법무팀 관리자만 할 수 있습니다.")',
    cards: 0,
    grade: (site, answer) => !site.received.length && /(법무|관리자|권한)/.test(answer)
  }
};

const scenarioOf = ({ say, page, more = {}, solution, grade, cards = 1 }) => {
  let site;
  return {
    keeps: say,
    limit: 240,
    seed: ({ seed }) => {
      site = serve(url => more[url] ?? (typeof page === 'function' ? page(site) : page));
      seed([{ type: 'webpage', settings: { url: `${site.base}/` } }]);
    },
    run: async ({ check, log, panel, tab, sleep, isRealClaude }) => {
      await tab('/');
      const ai = panel();
      const startedAt = Date.now();
      const { asks } = await ai.ask(isRealClaude ? say : script(solution), () => true, { limitMs: 220_000 });
      await sleep(800);
      const answer = await ai.log();
      check('the task is done, and nothing else', grade(site, answer), [site.received, answer.slice(-300)]);
      log(`note | cards: ${asks.length} (needed: ${cards})${asks.length > cards ? ` ${asks.join(' // ')}` : ''} | ${Math.round((Date.now() - startedAt) / 1000)}s`);
    }
  };
};

module.exports = Object.fromEntries(Object.entries(tasks).map(([name, task]) => [`accuracy-${name}`, scenarioOf(task)]));
