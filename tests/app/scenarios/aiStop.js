/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

const pages = {
  '/': `<title>Home</title><h1 id=h>Home</h1><button id=n onclick="this.textContent = +this.textContent + 1">0</button>
<a href="/two" target=_blank>New tab</a><div style="height:3000px"></div><button id=low onclick="this.textContent = 'pressed'">Far down</button><div style="height:1500px"></div><button id=p onclick="open('/popup', 'p', 'popup,width=300,height=200')">Look up</button>
<button id=c onclick="const isSure = confirm('Delete it?'); h.textContent = 'Answer ' + isSure">Open</button>`,
  '/two': '<title>Two</title><h1>The second page</h1>',
  '/popup': '<title>Pick one</title><button onclick="opener.document.title = \'Picked\'; window.close()">This one</button>'
};

const control = {
  keeps: 'the user in charge: Stop ends the work at once, and the tab is theirs again with nothing of ours left on it',
  limit: 90,
  seed: ({ seed }) => {
    control.site = serve(pages);
    seed([{ type: 'webpage', settings: { url: `${control.site.base}/` } }]);
  },
  run: async ({ check, panel, tab, tabs, sleep, waitFor, inApp, clickButton }) => {
    const ai = panel();
    const user = await tab('/');
    const count = () => user.executeJavaScript('+document.querySelector("#n").textContent');
    await ai.open();
    check('an open panel holds nothing on the page', !user.debugger.isAttached());

    const long = script('for (let i = 0; i < 400; i++) { await page.click("#n"); await page.waitForTimeout(50) }');
    for (const [button, root] of [['Stop', ai.widget], ['Stop and take over', 'document']]) {
      const before = await count();
      await ai.start(`${long}SAY: to the end`);
      await waitFor('the first clicks', async () => await count() > before + 2);
      await clickButton(button, root);
      await waitFor('the end', async () => !(await ai.isWorking()));
      const stoppedAt = await count();
      await sleep(700);
      check(`${button}: no click after it`, await count() === stoppedAt && stoppedAt < before + 400, [before, stoppedAt, await count()]);
    }
    check('the panel tells that it stopped', /Stopped/.test(await ai.log()) && !/^to the end$/m.test(await ai.log()));
    check('the AI goes on after a stop', /Home/.test((await ai.run('console.log(await page.title())')).out));

    const result = await ai.run('await page.click("#c"); await page.acceptDialog(); console.log(await page.evaluate(() => document.querySelector("#h").textContent))');
    check('a question of the page comes as one card', result.asks.length === 1 && /Delete it\?/.test(result.asks[0]) && /Answer true/.test(result.out), [result.asks, result.out]);

    await waitFor('the page to be free', () => !user.debugger.isAttached(), 15_000);
    check('the page has its own functions back', await user.executeJavaScript(`[WebSocket.prototype.send, fetch, BroadcastChannel.prototype.postMessage].every(f => /native code/.test(Function.prototype.toString.call(f)))`));
    check('the page may send without a question', await user.executeJavaScript(`fetch('/mine', { method: 'POST' }).then(r => r.status)`) === 200
      && control.site.received.includes('POST /mine'));

    await ai.start(script('await page.waitForTimeout(20000)'));
    await waitFor('the AI at work', () => inApp(`document.body.innerText.includes('The AI is working in this tab')`));
    await ai.click('New chat');
    await waitFor('the end of the chat', async () => !(await ai.isWorking()) && !user.debugger.isAttached());
    check('a new chat ends the work of the old one', tabs().length === 1);
  }
};

const windows = {
  keeps: 'the AI at work while the user is elsewhere: another workflow, a minimized window, its new tabs and popups',
  limit: 90,
  seed: ({ seed }) => {
    windows.site = serve(pages);
    seed([{ type: 'webpage', settings: { url: `${windows.site.base}/`, tabs: [{ url: `${windows.site.base}/two`, name: 'Second tab' }] } }]);
  },
  run: async ({ electron, check, panel, tab, tabs, waitFor, showWorkflow, appWindow, inApp }) => {
    const ai = panel();
    await tab('/');
    const appWin = await appWindow();
    const popups = () => electron.BrowserWindow.getAllWindows().filter(window => window !== appWin && window.isVisible());
    let shown = 0;
    electron.app.on('browser-window-created', (_event, window) => window.on('show', () => { shown++; }));

    let result = await ai.run('const { popups: [found] } = await page.click("text=New tab"); const p = task.page(found.label); console.log(await p.title()); await p.close()');
    check('a link opens a tab of the AI, and the AI can close it', /Two/.test(result.out) && tabs().length === 2, [result.out, tabs().length]);

    result = await ai.run('const { popups: [found] } = await page.click("#p"); await task.page(found.label).click("text=This one"); await page.waitForFunction(() => document.title === "Picked"); console.log(await page.title())');
    check('what is picked in a popup reaches the page', /Picked/.test(result.out), result.out);
    check('the popup did not come up in front of the user', shown === 0, shown);
    await ai.run('await page.click("#p")');
    await waitFor('the popup that is left', () => popups().length === 1);
    check('a popup that is left is shown when the AI is done', /popup/.test(popups()[0].webContents.getURL()));
    popups().forEach(window => window.destroy());

    const clicks = script('const count = () => page.evaluate(() => +document.querySelector("#n").textContent); const before = await count(); await page.waitForTimeout(1500); for (let i = 0; i < 5; i++) await page.click("#n"); console.log("clicked", await count() - before)');
    const isDone = async times => ai.claude().filter(({ out }) => /clicked 5/.test(out ?? '')).length === times && !(await ai.isWorking());
    await ai.start(clicks);
    await showWorkflow('Second');
    await waitFor('the work behind another workflow', async () => ai.claude().filter(({ out }) => /clicked 5/.test(out ?? '')).length === 1);
    check('it works behind another workflow', true);
    await showWorkflow('First');
    await waitFor('the end', () => isDone(1));

    await ai.start(clicks);
    appWin.minimize();
    await waitFor('the work in a minimized window', () => isDone(2));
    check('it works in a minimized window', appWin.isMinimized());
    appWin.restore();

    const user = await tab('/');
    const showTab = index => inApp(`document.querySelectorAll('[data-widget-type=webpage] [role=tab]')[${index}].click()`);
    await ai.start(script('await page.waitForTimeout(1000); for (let i = 0; i < 4; i++) { await page.click("#low", { timeout: 3000 }); await page.click("#n", { timeout: 3000 }) } console.log("scrolled and pressed")'));
    await showTab(1);
    await waitFor('the work in a tab behind', async () => !(await ai.isWorking()));
    check('it scrolls and presses in a tab behind another one', /scrolled and pressed/.test(ai.claude().at(-1).out)
      && await user.executeJavaScript('document.querySelector("#low").textContent') === 'pressed', ai.claude().at(-1).out);
  }
};

module.exports = { 'ai-control': control, 'ai-windows': windows };
