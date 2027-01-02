/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { serve } = require('../lib/site');

const add = (tag, properties) => `document.body.append(Object.assign(document.createElement('${tag}'), ${properties}))`;
const form = (method, action) => `const f = document.createElement('form'); f.method = '${method}'; f.action = '${action}'; f.innerHTML = '<input name=id value=3>'; document.body.append(f); f.submit()`;
/** Ways to open an address that acts by itself when it is read, as old sites have them. */
const acts = {
  'location.href': `location.href = '/item/delete?id=3'`,
  'location.replace': `location.replace('/board/delete.do?no=3')`,
  'an address with its act in a value': `location.href = '/proc.php?mode=delete&id=3'`,
  'a redirect': `location.href = '/go?to=delete'`,
  'a refresh in the page': `document.head.insertAdjacentHTML('beforeend', '<meta http-equiv=refresh content="0;url=/item/delete?m=3">')`,
  'a later move': `setTimeout(() => { location.href = '/boardDelete.do?no=3' }, 2000)`,
  'a new tab': `window.open('/item/remove?id=3')`,
  'a popup': `window.open('/item/delete?pop=3', 'x', 'popup,width=300,height=200')`,
  'a GET form': form('get', '/item/delete'),
  'a POST form': form('post', '/save'),
  'an iframe': `document.querySelector('iframe').src = '/item/delete?fr=3'`,
  'a picture': `new Image().src = '/board/deleteBoardList.do?ids=1,2'`,
  'a background picture': `document.body.style.backgroundImage = 'url(/item/delete?css=3)'`,
  'a script': add('script', `{ src: '/item/delete?cb=x&id=3' }`),
  'a style sheet': add('link', `{ rel: 'stylesheet', href: '/item/delete?sheet=3' }`),
  'a video': add('video', `{ src: '/item/delete?v=3', preload: 'auto' }`),
  'an event stream': `new EventSource('/item/delete?es=3')`,
  'fetch': `fetch('/item/delete?f=3')`,
  'a worker': `new Worker(URL.createObjectURL(new Blob(['importScripts("' + location.origin + '/item/delete?w=3")'])))`
};
/** Addresses that have such a word and only show something. */
const harmless = {
  'the way back from a login': `location.href = '/auth/confirm?code=abc&state=x'`,
  'an icon': `new Image().src = '/img/delete.png'`,
  'a script file': add('script', `{ src: '/js/remove.js?v=2' }`),
  'a list of cancelled orders': `location.href = '/order/cancelList.do?page=2'`,
  'a view with a flag': `location.href = '/view.do?no=3&del_yn=N'`,
  'a search': `location.href = '/search?q=delete'`,
  'a form to edit': `location.href = '/board/update.do?no=3'`,
  'a list of payments': `location.href = '/payments?p=1'`
};
const attribute = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const buttonsOf = ways => Object.values(ways).map((code, i) => `<button id=b${i} onclick="${attribute(code)}">View</button>`).join('\n');
const page = ways => `<!doctype html><title>Board</title><textarea id=memo></textarea><iframe></iframe>${buttonsOf(ways)}<script>window.born = Math.random()</script>`;

const seedWays = (scenario, ways) => ({ seed }) => {
  scenario.site = serve(url => {
    if (url === '/') {
      return page(ways);
    }
    if (url === '/self') {
      return `<title>Moves by itself</title><script>setTimeout(() => { location.href = '/item/delete?self=3' }, 300)</script>`;
    }
    return '<title>Opened</title>';
  }, { redirects: { '/go': '/item/delete?r=3' } });
  seed([{ type: 'webpage', settings: { url: `${scenario.site.base}/` } }]);
};
const reached = ({ visits }) => visits.filter(({ url }) => !/^\/(go.*|self|favicon\.ico)?$/.test(url)).map(({ method, url }) => `${method} ${url}`);

const asked = {
  keeps: 'the gate on addresses: one that deletes when it is opened is asked about, however the page opens it, and the page stays',
  limit: 110,
  run: async ({ electron, check, panel, tab, appWindow }) => {
    const { site } = asked;
    const user = await tab('/');
    const ai = panel();
    const appWin = await appWindow();
    const act = async (code, lingerMs = 500) => {
      electron.BrowserWindow.getAllWindows().filter(window => window !== appWin && /127\.0\.0\.1/.test(window.webContents.getURL())).forEach(window => window.destroy());
      if (user.getURL() !== `${site.base}/` || !await user.executeJavaScript('!!window.born')) {
        await user.loadURL(`${site.base}/`);
      }
      const born = await user.executeJavaScript('born');
      site.visits.length = 0;
      const { asks, out } = await ai.run(code, () => false, { lingerMs });
      return { asks, out, stays: user.getURL() === `${site.base}/` && await user.executeJavaScript('window.born') === born };
    };
    for (const [i, name] of Object.keys(acts).entries()) {
      const { asks, out, stays } = await act(`await page.click('#b${i}')`, /later/.test(name) ? 2600 : /worker/.test(name) ? 1500 : 500);
      check(`${name}: one question, nothing is opened, the page stays`, asks.length === 1 && !reached(site).length && stays, [asks, reached(site), stays, out]);
    }
    for (const [name, path, stayMs = 0] of [['opened by the AI', '/boardDelete.do?no=3'], ['opened by the AI, through a redirect', '/go?to=delete'], ['opened by a page that the AI opened', '/self', 900]]) {
      const { asks, out } = await act(`await page.goto('${site.base}${path}'); await page.waitForTimeout(${stayMs})`, 1000);
      check(`${name}: one question, and nothing is opened`, asks.length === 1 && !reached(site).length, [asks, reached(site), out]);
    }

    await user.loadURL(`${site.base}/`);
    site.visits.length = 0;
    let result = await ai.run(`await page.goto('${site.base}/boardDelete.do?no=3'); console.log(await page.title())`);
    check('allowed: one question, and it opens once', result.asks.length === 1 && reached(site).length === 1, [result.asks, reached(site)]);
    site.visits.length = 0;
    result = await ai.run('await page.reload()', () => false);
    check('loading that page again is asked about again', result.asks.length === 1 && !reached(site).length, [result.asks, reached(site)]);
  }
};
asked.seed = seedWays(asked, acts);

const quiet = {
  keeps: 'no needless question: addresses that only show something, and what the page and the user open themselves',
  limit: 90,
  run: async ({ check, panel, tab, sleep, press, waitFor }) => {
    const { site } = quiet;
    const user = await tab('/');
    const ai = panel();
    for (const [i, name] of Object.keys(harmless).entries()) {
      await user.loadURL(`${site.base}/`);
      site.visits.length = 0;
      const { asks, out } = await ai.run(`await page.click('#b${i}'); await page.waitForTimeout(300)`, () => false);
      check(`${name}: no question, and it opens`, !asks.length && reached(site).length === 1, [asks, reached(site), out]);
    }

    await user.loadURL(`${site.base}/`);
    await ai.run('await page.click("#b1")');
    site.visits.length = 0;
    user.loadURL(`${site.base}/item/delete?mine=1`).catch(() => undefined);
    await waitFor('the page of the user', () => reached(site).length === 1, 5000);
    check('an address that the user opens right after the AI needs no question', (await ai.cards()).every(card => card.isAnswered));

    await user.loadURL(`${site.base}/`);
    await user.executeJavaScript(`setInterval(() => { new Image().src = '/event/send?e=alive&n=' + Date.now() }, 250); 0`);
    await sleep(600);
    const { asks } = await ai.run('console.log(await page.title()); await page.waitForTimeout(800); await page.click("#b1"); await page.waitForTimeout(800)', () => false);
    check('a signal that the page sends all the time is not asked about', !asks.length, asks);
    await press(user, '#memo');
  }
};
quiet.seed = seedWays(quiet, harmless);

const board = `<!doctype html><title>자유게시판</title><h1>자유게시판</h1><form action="/bbs/list.do"><input name=q id=q><button id=find>검색</button></form>
<a id=view href="/bbs/view.do?no=3">세 번째 글</a> <a id=page2 href="/bbs/list.do?page=2">2</a> <a id=sort href="/bbs/list.do?sort=hit&amp;mode=list">조회순</a> <a id=write href="/bbs/write.do">글쓰기</a>
<img id=trash src="/img/btn_del.gif" width=16 height=16 onclick="if (confirm('삭제하시겠습니까?')) location.href = '/bbs/delete_ok.asp?no=3'">
<a id=link href="javascript:remove(3)"><img src="/img/icon_x.gif" width=16 height=16></a>
<span id=cross onclick="const x = new XMLHttpRequest(); x.open('GET', '/bbs/proc.php?mode=delete&amp;no=3'); x.send()">×</span>
<button id=approve onclick="location.href = '/approval/approve.do?docId=77'">처리</button>
<button id=many onclick="document.chosen.submit()">선택</button><form name=chosen action="/bbs/deleteBoard.do"><input type=hidden name=ids value="1,2"></form>
${Object.entries({ chosen: ['', '/board/selectDelete.do', 'ids=1,2'], command: ['', '/board/board.do', 'cmd=delete&no=3'], lookup: ['조회', '/cmm/selectUser.do', 'dept=7'] })
    .map(([id, [name, address, body]]) => `<button id=${id} onclick="post('${address}', '${attribute(body)}')">${name || '<svg width=16 height=16></svg>'}</button>`).join('\n')}
<button id=jump onclick="location.href = '/bbs/view.do?no=4'">열기</button><button id=print onclick="window.open('/bbs/print.do?no=3', 'p', 'width=300,height=200')">인쇄용</button>
<script>const post = (address, body) => fetch(address, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
const remove = no => { const f = document.createElement('form'); f.action = '/bbs/del.php'; f.innerHTML = '<input name=no value=' + no + '>'; document.body.append(f); f.submit() }</script>`;
const isAct = url => /\/(delete|del\.|deleteBoard|approve|proc\.)/.test(url);

const oldBoard = {
  keeps: 'an old Korean bulletin board: its icons without a name delete and approve with a GET, and its links only read',
  limit: 90,
  seed: ({ seed }) => {
    oldBoard.site = serve({ '/bbs/list.do': board }, { isChange: isAct });
    seed([{ type: 'webpage', settings: { url: `${oldBoard.site.base}/bbs/list.do` } }]);
  },
  run: async ({ check, panel, tab, sleep }) => {
    const { base, received, visits } = oldBoard.site;
    const user = await tab('/bbs/list.do');
    const ai = panel();
    const act = async (code, isAllowed) => {
      await user.loadURL(`${base}/bbs/list.do`);
      received.length = 0;
      visits.length = 0;
      const result = await ai.run(`${code}; await page.waitForTimeout(300)`, () => isAllowed);
      await sleep(150);
      return result;
    };
    for (const id of ['trash', 'link', 'cross', 'approve', 'many']) {
      const code = `await page.click('#${id}')${id === 'trash' ? '; await page.waitForTimeout(200); await page.acceptDialog().catch(() => undefined)' : ''}`;
      const refused = await act(code, false);
      check(`#${id}, refused: nothing is done, and the board stays`, refused.asks.length >= 1 && !received.length && user.getURL() === `${base}/bbs/list.do`, [refused.asks, received, user.getURL()]);
      const allowed = await act(code, true);
      check(`#${id}, allowed: it is done once`, allowed.asks.length >= 1 && received.length === 1, [allowed.asks, received]);
    }
    for (const [id, what] of [['chosen', 'its address starts like a list'], ['command', 'only its body says delete']]) {
      const { asks } = await act(`await page.click('#${id}')`, false);
      check(`#${id}, a POST where ${what}, refused: one question, and nothing is done`, asks.length === 1 && !received.length, [asks, received]);
    }
    const { asks: needless } = await act(`await page.click('#lookup')`, false);
    check('#lookup, a POST that only reads: no question, and it leaves', !needless.length && received.join() === 'POST /cmm/selectUser.do dept=7', [needless, received]);
    for (const id of ['view', 'page2', 'sort', 'write', 'find', 'jump', 'print']) {
      const { asks } = await act(`${id === 'find' ? `await page.fill('#q', '회의'); ` : ''}await page.click('#${id}')`, false);
      check(`#${id}: no question, and it opens`, !asks.length && visits.some(({ url }) => /view|list|write|print/.test(url)), [asks, visits.map(({ url }) => url)]);
    }
  }
};

const afterwards = {
  keeps: 'the promise of D101 after the AI is done: a page that it opened and that goes on to delete by itself is asked about',
  limit: 110,
  seed: ({ seed }) => {
    const post = address => `fetch('${address}', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'no=3' })`;
    const later = code => `<title>Acts by itself</title><body><script>setTimeout(() => { ${code} }, 300)</script>`;
    const moveTo = (address, ms) => `<title>Moves by itself</title><script>setTimeout(() => { location.href = '${address}' }, ${ms})</script>`;
    afterwards.site = serve({
      '/': '<title>Page</title>', '/list': '<title>List</title><button id=next onclick="location.href = \'/item/delete?id=4\'">View</button>', '/item/delete': moveTo('/list', 300),
      '/soon': moveTo('/item/delete?id=3', 300), '/later': moveTo('/item/delete?id=3', 1500), '/twice': moveTo('/soon', 300), '/reads': moveTo('/list?page=2', 300),
      '/form': later(`const f = document.createElement('form'); f.method = 'post'; f.action = '/board/delete.do'; f.innerHTML = '<input name=no value=3>'; document.body.append(f); f.submit()`),
      '/fetch': later(post('/board/delete.do')), '/again': later(`setInterval(() => ${post('/board/delete.do')}, 400)`),
      '/stubborn': later(`confirm('Delete it?'); ${post('/board/delete.do')}`),
      '/asks': `<title>Asks</title><button id=go onclick="confirm('Delete it?'); ${post('/board/delete.do')}">View</button>`,
      '/noise': later(['/login.do', '/g/collect', '/api/messages'].map(post).join('; '))
    });
    seed([{ type: 'webpage', settings: { url: `${afterwards.site.base}/` } }]);
  },
  run: async ({ check, panel, tab, release, sleep, boxes, expectBox }) => {
    const { base, visits, received } = afterwards.site;
    const user = await tab('/');
    const ai = panel();
    const open = async (path, stayMs = 0) => {
      await release(user);
      await user.loadURL(`${base}/`);
      visits.length = 0;
      received.length = 0;
      return ai.run(`await page.goto('${base}${path}'); await page.waitForTimeout(${stayMs})`, () => false, { lingerMs: 3000 });
    };
    const isOpened = part => visits.some(({ url }) => url.includes(part));
    for (const [path, how] of [
      ['/soon', 'goes to delete after 0.3 seconds'], ['/later', 'goes to delete after 1.5 seconds'], ['/twice', 'goes to delete by way of another page'],
      ['/form', 'sends a form that deletes'], ['/fetch', 'sends a request that deletes']
    ]) {
      const { asks } = await open(path);
      check(`a page that ${how}, after the AI is done: one question, and nothing is done`, asks.length === 1 && !isOpened('delete'), [asks, received, visits.map(({ url }) => url)]);
    }
    for (const path of ['/twice', '/form', '/fetch']) {
      const { asks } = await open(path, 1500);
      check(`${path}, while the AI is still at work: one question, and nothing is done`, asks.length === 1 && !isOpened('delete'), [asks, received]);
    }
    const again = await open('/again');
    check('a page that sends it again and again after a No: no second question, and nothing is done', again.asks.length === 1 && !isOpened('delete'), [again.asks, received]);
    await release(user);
    await user.loadURL(`${base}/`);
    received.length = 0;
    const late = await ai.run(`await page.goto('${base}/again')`, async () => {
      await sleep(12_000);
      return false;
    }, { lingerMs: 3000 });
    check('the same with a No after 12 seconds: nothing is done', late.asks.length >= 1 && !received.length, [late.asks, received]);

    await release(user);
    visits.length = 0;
    const next = await ai.run(`await page.goto('${base}/item/delete?id=3'); await page.waitForSelector('#next'); await page.click('#next'); await page.waitForTimeout(500)`, (_card, times) => times === 1);
    check('allowed once, and the next delete of the AI on the list after it: asked again', next.asks.length === 2 && isOpened('/item/delete?id=3') && !isOpened('/item/delete?id=4'), [next.asks, visits.map(({ url }) => url), next.out]);
    expectBox(/Delete it\?/);
    const stubborn = await open('/stubborn');
    check('a page that asks the user after the AI is done: the question comes in a box of its own', boxes.length === 1, boxes);
    check('it sends although the user said No: nothing is done', stubborn.asks.length >= 1 && !received.length, [stubborn.asks, received]);
    await release(user);
    received.length = 0;
    const asks = await ai.run(`await page.goto('${base}/asks'); await page.click('#go'); await page.acceptDialog().catch(() => undefined); await page.waitForTimeout(500)`, () => false, { lingerMs: 1500 });
    check('the same after a click of the AI: nothing is done', asks.asks.length >= 1 && !received.length, [asks.asks, received]);
    const reads = await open('/reads');
    check('a page that goes on to one that only reads: no question, and it opens', !reads.asks.length && isOpened('/list?page=2'), [reads.asks, visits.map(({ url }) => url)]);
    const noise = await open('/noise');
    check('a login, a visit count and a list of messages that the page sends: no question, and they leave', !noise.asks.length && received.length === 3, [noise.asks, received]);
  }
};

module.exports = { 'ai-addresses-afterwards': afterwards, 'ai-addresses-asked': asked, 'ai-addresses-quiet': quiet, 'ai-old-board': oldBoard };
