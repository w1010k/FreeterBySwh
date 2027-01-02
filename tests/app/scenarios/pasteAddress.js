/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

/**
 * The key and the paste event are real, only what is in the clipboard is made up: the clipboard of the user is the same one
 * on every desktop, so a test neither reads nor writes it.
 */
const fakeClipboard = `if (!window.clip) {
  window.clip = { text: '', reads: 0, pastes: 0 };
  navigator.clipboard.readText = () => { clip.reads += 100; return Promise.reject(new Error('not in a test')) };
  addEventListener('paste', event => {
    clip.pastes++;
    Object.defineProperty(event, 'clipboardData', { value: { types: ['text/plain'], items: [], files: [], getData: type => { clip.reads++; return type === 'text/plain' || type === 'text' ? clip.text : '' } } });
  }, true);
  addEventListener('paste', event => { if (!event.defaultPrevented) { event.preventDefault(); document.execCommand('insertText', false, clip.text) } });
}`;
const emptyTab = 'DIV|New Tab';
const page = url => `<title>Page ${url}</title><h1>${url}</h1><input id=i style="position:absolute;left:20px;top:80px;width:200px">`;

async function createUser(kit) {
  const { appWindow, inApp, press, pressKey, sleep, tabs, waitFor } = kit;
  const host = (await appWindow()).webContents;
  await inApp(`${fakeClipboard}; 0`);
  const widgetTab = (text, widget = 0) => `[...document.querySelectorAll('[data-widget-type=webpage]')][${widget}].querySelectorAll('[role=tab]').values().find(tab => tab.textContent.includes(${JSON.stringify(text)}))`;
  /** The tabs move while a page loads: a press on the place where + was a moment ago hits nothing. */
  const click = async selector => {
    await waitFor(`a place that stays for ${selector}`, () => inApp(`(async find => {
      const place = () => JSON.stringify(find()?.getBoundingClientRect());
      const before = place();
      await new Promise(resolve => { setTimeout(resolve, 100); });
      return !!before && place() === before;
    })(() => ${selector})`));
    await press(host, `(${selector})`, { wait: 250 });
  };
  const user = {
    host,
    copy: text => inApp(`clip.text = ${JSON.stringify(text)}; clip.reads = 0; clip.pastes = 0`),
    clip: () => inApp('({ reads: clip.reads, pastes: clip.pastes })'),
    paste: async (contents = host) => {
      pressKey(contents, 'V', ['control']);
      await sleep(300);
    },
    focus: () => inApp(`(e => e.tagName + '|' + (e.getAttribute('aria-label') ?? ''))(document.activeElement)`),
    /** The addresses of the tabs in view, one for each widget. */
    shown: () => inApp(`[...document.querySelectorAll('webview')].filter(view => getComputedStyle(view).visibility !== 'hidden').map(view => view.getAttribute('src'))`),
    all: () => inApp(`[...document.querySelectorAll('webview')].map(view => view.getAttribute('src'))`),
    click,
    clickTab: (text, widget) => click(widgetTab(text, widget)),
    newTab: async (widget = 0) => {
      await click(`[...document.querySelectorAll('button[aria-label="New Tab"]')][${widget}]`);
      await waitFor('the empty tab to get the keys', async () => await user.focus() === emptyTab);
    },
    clickEmptyTab: () => click(`[...document.querySelectorAll('webview')].find(view => view.src === 'about:blank' && getComputedStyle(view).visibility !== 'hidden')`),
    opened: address => waitFor(`the page ${address}`, () => tabs().find(tab => tab.getURL() === address && !tab.isLoading()), 10_000)
  };
  return user;
}

const addresses = {
  keeps: 'Ctrl+V in an empty tab: it opens an address and nothing else, and reads the clipboard only at that moment',
  limit: 110,
  seed: ({ seed }) => {
    addresses.site = serve(page);
    seed([{ type: 'webpage', settings: { url: `${addresses.site.base}/home` } }]);
  },
  run: async kit => {
    const { check, tab, inApp, sleep } = kit;
    const { base, port, visits } = addresses.site;
    await tab('/home');
    const user = await createUser(kit);
    const isShown = async address => (await user.shown()).join() === address;

    await user.newTab();
    await user.copy(`${base}/one`);
    await user.paste();
    await user.opened(`${base}/one`);
    check('the address opens in that tab', await isShown(`${base}/one`) && (await user.all()).join() === [`${base}/home`, `${base}/one`].join(), await user.all());
    check('the login goes with it', visits.some(({ url, cookie }) => url === '/one' && /visited=yes/.test(cookie)));
    const { reads, pastes } = await user.clip();
    check('the clipboard is read once', reads === 1 && pastes === 1, [reads, pastes]);
    await kit.waitFor('the page to get the focus', async () => /^WEBVIEW/.test(await user.focus()));

    await user.newTab();
    await user.clickTab('/home');
    await user.clickTab('New Tab');
    check('back in the empty tab: it has the keys', await user.focus() === emptyTab, await user.focus());
    await user.copy(`  ${base}/two \r\n`);
    await user.paste();
    await user.opened(`${base}/two`);
    check('back in the empty tab: the address opens', await isShown(`${base}/two`));

    for (const [text, address] of [
      [`localhost:${port}/four`, `http://localhost:${port}/four`], ['example.com/a', 'https://example.com/a'], ['Example.com', 'https://example.com/']
    ]) {
      await user.newTab();
      await user.copy(text);
      await user.paste();
      check(`an address without its start: ${text.replace(port, 'port')}`, await isShown(address), await user.shown());
    }

    await user.newTab();
    const before = { count: (await user.all()).length, text: await inApp('document.body.innerText'), visits: visits.length };
    for (const text of [
      '', '오늘 회의 자료', 'lunch menu', `${base}/a\n${base}/b`, `${base}/a look here`, 'javascript:alert(1)', 'javascript://example.com/%0aalert(1)', 'file:///C:/Windows/win.ini',
      'data:text/html,<h1>x</h1>', 'kim@example.com', 'report.pdf', 'widget.tsx:42', 'Object.keys', 'about:blank', 'C:\\a.com'
    ]) {
      await user.copy(text);
      await user.paste();
      check(`not opened: ${JSON.stringify(text).replaceAll(String(port), 'port')}`, await isShown('about:blank') && (await user.all()).length === before.count
        && await inApp('document.body.innerText') === before.text && visits.length === before.visits && await user.focus() === emptyTab, await user.shown());
    }
    await user.copy(`${base}/six`);
    await sleep(300);
    check('nothing is read before the key', (await user.clip()).reads === 0);
    await user.paste();
    await user.opened(`${base}/six`);
  }
};

const elsewhere = {
  keeps: 'Ctrl+V anywhere else: in a note, a page, the AI panel or the settings it stays an ordinary paste',
  limit: 90,
  seed: ({ seed }) => {
    const { base } = elsewhere.site = serve(page);
    seed([
      { type: 'webpage', settings: { url: `${base}/home`, tabs: [{ url: `${base}/second`, name: '' }] }, rect: { x: 0, y: 0, w: 10, h: 8 } },
      { type: 'note', rect: { x: 10, y: 0, w: 6, h: 4 } },
      { type: 'webpage', settings: { url: `${base}/right` }, rect: { x: 10, y: 4, w: 6, h: 4 } }
    ]);
  },
  run: async kit => {
    const { check, tab, inApp, findMenuItem, clickButton, press, waitFor } = kit;
    const { base, visits } = elsewhere.site;
    await tab('/home');
    await tab('/second');
    await tab('/right');
    const user = await createUser(kit);
    const isQuiet = async () => (await user.shown()).filter(src => src === 'about:blank').length === 1 && !visits.some(({ url }) => url === '/no');
    const address = `${base}/no`;
    const fieldHas = code => inApp(`${code}.value === ${JSON.stringify(address)}`);

    await user.newTab();
    await user.copy(address);
    await user.click(`document.querySelector('[data-widget-type=note] textarea')`);
    await user.paste();
    check('a note gets the text', await isQuiet() && await fieldHas(`document.querySelector('[data-widget-type=note] textarea')`));

    await user.clickTab('/second');
    const second = await tab('/second');
    await second.executeJavaScript(`${fakeClipboard}; clip.text = ${JSON.stringify(address)}; 0`);
    await press(second, '#i', { wait: 200 });
    await user.paste(second);
    check('a field of a page gets the text', await second.executeJavaScript('i.value') === address && /second$/.test(second.getURL()));
    await user.clickTab('/second');
    await user.paste();
    check('the tab button of a page that is open: nothing happens', (await user.shown()).includes(`${base}/second`) && !visits.some(({ url }) => url === '/no'));

    await user.clickTab('New Tab');
    await user.newTab(1);
    await user.copy(`${base}/right-two`);
    await user.paste();
    await user.opened(`${base}/right-two`);
    check('two empty tabs in view: only the one with the focus opens it', await isQuiet());
    await user.copy(address);

    const ai = kit.panel(0);
    await ai.open();
    await user.click(ai.field);
    await user.paste();
    check('the AI panel gets the text', await isQuiet() && await fieldHas(ai.field));
    await user.clickTab('New Tab');

    findMenuItem(/^Settings$/).click();
    const setting = `document.getElementById('new-tab-url')`;
    await waitFor('the settings', () => inApp(`!!${setting}`));
    await user.paste();
    check('behind the settings nothing opens', await isQuiet());
    await inApp(`${setting}.focus()`);
    await user.paste();
    check('a field of the settings gets the text', await isQuiet() && await fieldHas(setting));
    await inApp(`(field => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '${base}/start'); field.dispatchEvent(new Event('input', { bubbles: true })) })(${setting})`);
    await waitFor('the settings to close', async () => {
      await clickButton('Save & Close') || await clickButton('OK') || await clickButton('Ok') || await clickButton('Save');
      return inApp(`!${setting}`);
    });
    await user.click(`document.querySelectorAll('button[aria-label="New Tab"]')[0]`);
    await user.opened(`${base}/start`);
    await user.paste();
    check('with a start page of its own, + opens that and Ctrl+V does nothing', (await user.shown()).includes(`${base}/start`) && !visits.some(({ url }) => url === '/no'));
  }
};

const withAi = {
  keeps: 'an empty tab and the AI: no paste while it works there, and the keys come back after it, Back, and a closed tab',
  limit: 90,
  seed: ({ seed }) => {
    withAi.site = serve(page);
    seed([{ type: 'webpage', settings: { url: `${withAi.site.base}/home` } }]);
  },
  run: async kit => {
    const { check, tab, inApp, panel, waitFor, press, pressKey } = kit;
    const { base, visits } = withAi.site;
    await tab('/home');
    const user = await createUser(kit);
    const ai = panel();
    await ai.open();
    await user.newTab();
    await ai.start(script('await page.waitForTimeout(4000)'));
    await waitFor('the AI at work', () => inApp(`document.body.innerText.includes('The AI is working in this tab')`));
    await user.copy(`${base}/no`);
    await user.clickEmptyTab();
    await user.paste();
    check('while the AI works in it: nothing opens', await ai.isWorking() && (await user.clip()).reads === 0 && !visits.some(({ url }) => url === '/no'), await user.clip());
    await waitFor('the end', async () => !(await ai.isWorking()));
    await user.clickEmptyTab();
    await user.copy(`${base}/after`);
    await user.paste();
    await user.opened(`${base}/after`);
    const { asks, out } = await ai.run('console.log("now", await page.title())');
    check('the AI goes on in the page that the user opened', /now Page \/after/.test(out) && !asks.length, out);

    await user.newTab();
    await ai.run(`await page.goto('${base}/ai')`);
    const opened = await user.opened(`${base}/ai`);
    await press(opened, 'h1', { wait: 200 });
    pressKey(opened, 'Left', ['alt']);
    await waitFor('the empty tab', () => opened.getURL() === 'about:blank');
    await waitFor('the empty tab to get the keys', async () => await user.focus() === emptyTab);
    check('Back to the empty tab gives it the keys', true);
    pressKey(user.host, 'Right', ['alt']);
    await waitFor('the page again', () => opened.getURL() === `${base}/ai`);
    await waitFor('the page to get the focus', async () => /^WEBVIEW/.test(await user.focus()));
    check('Forward from the empty tab gives the page the keys', true);

    await user.newTab();
    await user.newTab();
    const count = (await user.all()).length;
    pressKey(user.host, 'Delete');
    await waitFor('the tab to close', async () => (await user.all()).length === count - 1);
    await waitFor('the other empty tab to get the keys', async () => await user.focus() === emptyTab);
    await user.copy(`${base}/last`);
    await user.paste();
    await user.opened(`${base}/last`);
    check('Delete closes an empty tab, and the one before it takes the next address', (await user.shown()).join() === `${base}/last`, await user.shown());
  }
};

module.exports = { 'paste-address': addresses, 'paste-elsewhere': elsewhere, 'paste-with-ai': withAi };
