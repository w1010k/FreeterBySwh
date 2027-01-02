/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

const listeners = tab => ['did-navigate', 'will-navigate', 'input-event', 'before-input-event', 'destroyed', 'will-prevent-unload'].map(name => tab.listenerCount(name)).join();
/**
 * Opens an empty tab with +. The widget learns which page is in it a moment after the page is there, and nothing outside tells
 * when: a message that is sent in that moment finds no tab. A person is never that fast.
 */
const openEmptyTab = async ({ clickButton, waitFor, inApp, sleep }) => {
  await clickButton('New Tab');
  await waitFor('the empty tab', () => inApp(`[...document.querySelectorAll('webview')].some(view => {
    try { return view.getAttribute('src') === 'about:blank' && getComputedStyle(view).visibility !== 'hidden' && view.getWebContentsId() > 0 } catch { return false }
  })`));
  await sleep(500);
};
const isFree = tab => () => !tab.debugger.isAttached();

const mail = `<title>Mail</title><a href="/next">Next page</a>
<form onsubmit="event.preventDefault(); fetch('/send', { method: 'POST', body: text.value })"><label for=text>Text</label><textarea id=text></textarea><button>Send</button></form>
<button id=tidy onclick="list.append('archived'); W.send(JSON.stringify({ type: 'item.archive', id: 3 }))">Tidy up</button><p id=list></p><div style="height:2000px"></div>
<script>const W = new WebSocket('ws://' + location.host + '/ws'); window.born = Math.random()</script>`;

const ownTab = {
  keeps: 'the tab of the user while the AI works in it (D100): what they typed, where they scrolled, and no reload',
  limit: 90,
  seed: ({ seed }) => {
    ownTab.site = serve({ '/': mail, '/next': '<title>Next</title><h1>The next page</h1>' });
    seed([{ type: 'webpage', name: 'Mail', settings: { url: `${ownTab.site.base}/`, urlName: 'Mail' } }]);
  },
  run: async ({ check, panel, tab, tabs, press, typeInto, sleep, waitFor, inApp, clickButton }) => {
    const { base, port, received } = ownTab.site;
    const ai = panel();
    const user = await tab('/');
    const draft = () => user.executeJavaScript('text.value');
    const isLocked = () => inApp(`document.querySelector('webview').inert && document.body.innerText.includes('The AI is working in this tab')`);
    await typeInto(user, '#text', 'We agreed: ');
    await user.executeJavaScript('scrollTo(0, 60)');
    const born = await user.executeJavaScript('born');
    const isSamePage = async () => await user.executeJavaScript('window.born') === born;

    let result = await ai.run('console.log(await page.snapshot())');
    check('the AI reads what the user typed', /We agreed:/.test(result.out) && tabs().length === 1, result.out);
    check('reading moves nothing', await isSamePage() && await user.executeJavaScript('scrollY') === 60);

    await ai.start(script('await page.focus("#text"); await page.keyboard.press("Control+End"); await page.keyboard.type("we meet at three"); await page.waitForTimeout(1000)'));
    await waitFor('the tab to be locked', isLocked);
    await waitFor('the end', async () => !(await ai.isWorking()));
    check('the tab is locked while the AI works, and only then', !(await isLocked()));
    check('the AI writes on after the text of the user', await draft() === 'We agreed: we meet at three', await draft());

    result = await ai.run(`await page.click('text="Send"')`, () => false);
    check('sending, refused: the text is still there', !received.length && result.asks.length === 1 && await draft() === 'We agreed: we meet at three', [received, result.asks]);
    result = await ai.run('await page.click("#tidy")', () => false);
    check('refused after the page showed it: the page is not loaded again, and the panel tells', !received.length && await isSamePage() && /It was not sent/.test(await ai.log()));

    result = await ai.ask(script(`await page.goto("${base}/next")`) + script(`const p = await task.newPage(); await p.goto("${base}/next"); console.log("new tab", await p.title())`));
    check('with typed text the AI does not leave the page, and can use a new tab', /new tab Next/.test(result.out) && result.isError && await isSamePage() && tabs().length === 2, result.out);

    await inApp(`[...document.querySelectorAll('[data-widget-type=webpage] [role=tab]')].find(t => t.textContent.includes('Next')).click()`);
    result = await ai.run('console.log("here:", await page.title())');
    check('the next message is for the tab that the user looks at then', /here: Next/.test(result.out), result.out);

    await ai.click('New chat');
    const count = tabs().length;
    await openEmptyTab({ clickButton, waitFor, inApp, sleep });
    check('+ opens one tab', tabs().length === count + 1);
    result = await ai.run(`await page.goto("http://localhost:${port}/next"); console.log("opened", await page.title())`, () => false);
    check('the first site in an empty tab needs no question', !result.asks.length && /opened Next/.test(result.out) && tabs().length === count + 1, [result.asks, result.out]);

    await inApp(`[...document.querySelectorAll('[data-widget-type=webpage] [role=tab]')][0].click()`);
    await sleep(300);
    received.length = 0;
    await press(user, '#tidy', { wait: 300 });
    check('what the user presses leaves without a question, on the same page', received.length === 1 && await isSamePage(), received);
  }
};

const home = `<title>Home</title><h1 id=h>Home</h1><button id=n onclick="this.textContent = +this.textContent + 1">0</button><a href="/two" target=_blank>New tab</a>
<button id=c onclick="const isSure = confirm('Delete it?'); h.textContent = 'Answer ' + isSure">Open</button>
<button id=place onclick="navigator.geolocation.getCurrentPosition(() => { out.textContent = 'allowed' }, e => { out.textContent = 'refused ' + e.code })">My place</button><p id=out></p>`;
const seedHome = scenario => ({ seed }) => {
  scenario.site = serve({ '/': home, '/two': '<title>Two</title>' });
  seed([{ type: 'webpage', settings: { url: `${scenario.site.base}/` } }]);
};

const handBack = {
  keeps: 'the tab as it was when the AI is done: dialogs, zoom, sound, DevTools and listeners',
  limit: 110,
  run: async ({ check, panel, tab, tabs, press, waitFor, sleep, boxes }) => {
    const ai = panel();
    const user = await tab('/');
    const answer = () => user.executeJavaScript('h.textContent');
    let result = await ai.run('await page.click("#c"); await page.acceptDialog()', () => false);
    await waitFor('the answer', async () => await answer() === 'Answer false');
    check('a question of the page, refused: it is a No', result.asks.length === 1);
    await user.executeJavaScript(`h.textContent = ''`);
    await ai.run('await page.click("#c")');
    await waitFor('the page to go on', async () => await answer() === 'Answer false', 5000);
    check('a question of the page that the AI leaves open is a No, and the page goes on', !boxes.length, boxes);
    await press(user, '#h', { wait: 300 });
    await press(user, '#c');
    await waitFor('the box of the system', () => boxes.length === 1, 5000);
    check('the user gets the same question in a box again', /Delete it\?/.test(boxes[0]), boxes);
    boxes.length = 0;

    result = await ai.run('await page.click("text=New tab")');
    await waitFor('the tabs to be free', () => tabs().every(found => isFree(found)()), 20_000);
    check('a tab that the AI left open is a tab of the user', tabs().length === 2);
    result = await ai.run('await page.close()');
    check('the AI cannot close the tab of the user', !user.isDestroyed());

    await waitFor('the page to be free', isFree(user), 20_000);
    user.setZoomFactor(1.25);
    user.setAudioMuted(true);
    user.openDevTools({ mode: 'detach', activate: false });
    await waitFor('the DevTools', () => user.isDevToolsOpened());
    result = await ai.run('await page.click("#n"); console.log("count", await page.evaluate(() => document.querySelector("#n").textContent))');
    check('it works next to open DevTools', /count 1/.test(result.out) && user.isDevToolsOpened(), result.out);
    user.closeDevTools();
    check('zoom and sound stay as the user set them', user.getZoomFactor() === 1.25 && user.isAudioMuted());

    await ai.run('console.log(1)');
    const before = listeners(user);
    for (let i = 0; i < 4; i++) {
      await ai.run('console.log(1)');
    }
    await sleep(300);
    check('the work leaves no listener behind', listeners(user) === before, `${before} > ${listeners(user)}`);
  }
};
handBack.seed = seedHome(handBack);

const trouble = {
  keeps: 'the AI in trouble: a permission question, a page that hangs, a tab that is closed, a stop while a tab opens',
  limit: 110,
  run: async ({ check, panel, tab, tabs, press, waitFor, inApp, appWindow, clickButton, sleep }) => {
    const ai = panel();
    const user = await tab('/');
    await ai.start(script('await page.click("#place"); await page.waitForFunction(() => document.querySelector("#out").textContent !== "", { timeout: 20000 }); console.log("place", await page.evaluate(() => document.querySelector("#out").textContent))'));
    const block = `[...document.querySelectorAll('button')].find(b => /^Block/.test(b.textContent))`;
    await waitFor('the permission question', () => inApp(`!!${block} && !${block}.disabled`));
    await sleep(600);
    await press((await appWindow()).webContents, `(${block})`);
    await waitFor('the end', async () => !(await ai.isWorking()));
    check('the user can answer a permission question while the AI works', /place refused 1/.test(ai.claude().at(-1).out), ai.claude().at(-1).out);

    const closeExtra = () => waitFor('the extra tabs to close', async () => tabs().length === 1
      || (await inApp(`document.querySelector('[title^="Close New Tab"], [title^="Close Two"]')?.click()`), false));
    for (const wait of [0, 80, 300]) {
      await ai.start(script('await task.newPage(); await task.newPage(); await page.waitForTimeout(5000)'));
      await waitFor('the first new tab', () => tabs().length > 1);
      await sleep(wait);
      await ai.click('Stop');
      await waitFor('the end', async () => !(await ai.isWorking()));
      await sleep(1000);
      const locked = await inApp(`[...document.querySelectorAll('webview')].filter(view => view.inert).length`);
      await waitFor('the tabs to be free', () => tabs().every(found => isFree(found)()), 20_000);
      check(`stopped ${wait} ms into opening tabs: no tab stays locked`, locked === 0, locked);
      await closeExtra();
    }

    await openEmptyTab({ clickButton, waitFor, inApp, sleep });
    await ai.start(script(`await page.goto("${trouble.site.base}/two"); await page.waitForTimeout(20000)`));
    await tab('/two');
    await closeExtra();
    await waitFor('the end', async () => !(await ai.isWorking()));
    check('the tab it works in is closed by the user: it ends, and the other tab is there', tabs().length === 1 && !user.isDestroyed());

    await ai.run('console.log(await page.title())');
    user.executeJavaScript('for (;;);').catch(() => undefined);
    await sleep(300);
    await ai.start('SAY: no page needed');
    await waitFor('an answer without the page', async () => !(await ai.isWorking()));
    check('a page that hangs does not hold up the talk', /no page needed/.test(await ai.log()));
    await ai.start(script('await page.click("#n")'));
    await sleep(1000);
    await ai.click('Stop');
    await waitFor('the end', async () => !(await ai.isWorking()));
    check('Stop works on a page that hangs', true);
  }
};
trouble.seed = seedHome(trouble);

const work = `<title>Work</title><textarea id=memo></textarea><button id=mine onclick="W.send(JSON.stringify({ type: 'message.send', text: 'user' }))">Send</button>
<button id=b onclick="W.send(JSON.stringify({ type: 'message.delete', id: 3 }))">Sort</button>
<button id=cut onclick="nativeSend.call(W, JSON.stringify({ type: 'message.delete', id: 4 }))">View</button>
<script>const nativeSend = WebSocket.prototype.send; let W; (function connect() { W = new WebSocket('ws://' + location.host + '/ws'); W.onclose = () => setTimeout(connect, 300) })()</script>`;

const usersOwn = {
  keeps: 'what the user sends: it never waits for a card, not after the AI, not next to it, and not when a connection was cut',
  limit: 90,
  seed: ({ seed }) => {
    usersOwn.site = serve(() => work);
    const { base } = usersOwn.site;
    seed([{ type: 'webpage', settings: { url: `${base}/a` }, rect: { x: 0, y: 0, w: 10, h: 8 } }, { type: 'webpage', settings: { url: `${base}/b` }, rect: { x: 10, y: 0, w: 6, h: 8 } }]);
  },
  run: async ({ check, panel, tab, press, sleep, waitFor, clickButton }) => {
    const { received } = usersOwn.site;
    const ai = panel(0);
    const here = await tab('/a');
    const there = await tab('/b');
    const isConnected = page => () => page.executeJavaScript('W.readyState === 1');
    await waitFor('the connections', async () => await isConnected(here)() && await isConnected(there)());
    const mine = () => received.filter(line => /"user"/.test(line)).length;

    await ai.run('await page.click("#b")', () => false);
    received.length = 0;
    await press(here, '#mine');
    await waitFor('what the user sends', () => mine() === 1, 5000);
    check('right after the AI: it leaves, without a card', (await ai.cards()).every(card => card.isAnswered) && received.length === 1, received);

    received.length = 0;
    let duringCard = 0;
    await ai.run('await page.click("#b")', async () => {
      await press(there, '#mine');
      await waitFor('what the user sends in the other widget', () => mine() === 1, 5000).catch(() => undefined);
      duringCard = mine();
      return false;
    });
    check('in another widget, while a card waits', duringCard === 1 && received.length === 1, received);

    await ai.run('await page.click("#cut")', () => false);
    await waitFor('the page to be free', isFree(here), 20_000);
    await waitFor('the page to connect again', isConnected(here));
    received.length = 0;
    await press(here, '#mine');
    await waitFor('what the user sends', () => mine() === 1, 5000);
    check('after the AI lost its connection: the page connected again, and it leaves', received.length === 1, received);

    received.length = 0;
    await ai.start(script('await page.click("#b"); await page.click("#b")'));
    await ai.waitForCard();
    const stoppedAt = Date.now();
    await clickButton('Stop and take over');
    await waitFor('the end', async () => !(await ai.isWorking()));
    check('a stop with a card open: nothing leaves', !received.length, `${received} ${Date.now() - stoppedAt}ms`);
    await sleep(200);
    await press(here, '#mine');
    await waitFor('what the user sends', () => mine() === 1, 5000);
    check('and the user can send at once', received.length === 1, received);
  }
};

module.exports = { 'ai-own-tab': ownTab, 'ai-hand-back': handBack, 'ai-trouble': trouble, 'ai-users-own': usersOwn };
