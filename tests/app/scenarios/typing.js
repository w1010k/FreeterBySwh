/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { spawn } = require('node:child_process');
const path = require('node:path');
const { script } = require('../lib/panel');
const { serve } = require('../lib/site');
const { createWindowInput } = require('../lib/windowInput');

/** Keeps what was typed in the order of the keys, wherever the caret was. Keys count, too: a letter may come to a page and to no field. */
const recorder = `window.typed = {}; window.keys = '';
addEventListener('input', event => { const at = window.placeOf?.(event.target) ?? event.target.id; typed[at] = (typed[at] ?? '') + (event.data ?? '') }, true);
addEventListener('keydown', event => { if (event.key.length === 1) keys += event.key }, true);`;
const page = (title, other) => `<!doctype html><title>${title}</title><body style="margin:0"><textarea id=t style="width:300px;height:60px;margin:10px"></textarea>
<button id=n onclick="this.textContent = +this.textContent + 1">0</button><input id=i><br><iframe src="${other}/frame" style="width:320px;height:80px;border:0"></iframe><script>${recorder}</script>`;
const frame = `<body style="margin:0"><input id=f style="width:200px;height:30px;margin:10px"><button id=n onclick="this.textContent = +this.textContent + 1">0</button><script>${recorder}</script>`;

const letters = ['abcdef', 'ghijkl', 'mnopqr'];
const syllables = [['ㅎ', '하', '한'], ['ㄱ', '그', '글'], ['ㅇ', '이', '입'], ['ㄹ', '려', '력'], ['ㅅ', '시', '실'], ['ㅎ', '허', '험']];
const textOf = place => `document.querySelector('${place}')`;
const noteField = textOf('[data-widget-type=note] textarea');

const startSite = scenario => {
  scenario.site = serve(url => (url === '/frame' ? frame : page(`Page ${url}`, scenario.site.other)));
  return scenario.site.base;
};
const note = rect => ({ type: 'note', rect });

/** What the AI does meanwhile: presses and fills in, `times` times. */
const pressing = times => script(`await page.waitForTimeout(500); for (let i = 0; i < ${times}; i++) { await page.click('#n'); await page.fill('#i', 'text ' + i) }`);

async function createTypist(kit, places) {
  const { appWindow, inApp, sleep, electron } = kit;
  const appWin = await appWindow();
  const scale = electron.screen.getDisplayMatching(appWin.getBounds()).scaleFactor;
  await inApp(`window.placeOf = element => element === ${noteField} ? 'note' : element.getAttribute('aria-label') === 'Message to the AI' ? 'panel' : 'elsewhere'; ${recorder}; 0`);
  const input = await createWindowInput(appWin);
  await sleep(300);

  const middle = selector => `(box => [box.x + box.width / 2, box.y + box.height / 2])(${selector}.getBoundingClientRect())`;
  const frameOf = tab => tab.mainFrame.framesInSubtree.find(({ url }) => url.endsWith('/frame'));
  /** The middle of a place on the window, from the page (and the iframe) it is in. */
  const at = async ({ selector, tab, isFramed }) => {
    if (!tab) {
      return inApp(middle(selector));
    }
    const [left, top] = await inApp(`(box => [box.x, box.y])([...document.querySelectorAll('webview')].find(view => view.getWebContentsId() === ${tab.id}).getBoundingClientRect())`);
    const [x, y] = await (isFramed ? frameOf(tab) : tab).executeJavaScript(middle(textOf(selector)));
    const [dx, dy] = isFramed ? await tab.executeJavaScript(`(box => [box.x, box.y])(document.querySelector('iframe').getBoundingClientRect())`) : [0, 0];
    return [left + dx + x, top + dy + y];
  };
  const names = Object.keys(places);
  const wanted = Object.fromEntries(names.map(name => [name, '']));
  let count = 0;

  return {
    input, wanted,
    go: async name => {
      const [x, y] = await at(places[name]);
      await input.click(x * scale, y * scale);
      await sleep(250);
    },
    /** Eight letters that belong to this place only, at the speed of a fast typist. */
    type: async name => {
      for (let i = 0; i < 8; i++) {
        const letter = letters[names.indexOf(name)][count++ % 6];
        wanted[name] += letter;
        await input.letter(letter);
        await sleep(35);
      }
      await sleep(250 + Math.random() * 500);
    },
    read: async () => Object.fromEntries(await Promise.all(names.map(async name => {
      const { tab, isFramed, selector } = places[name];
      const typed = await (tab ? (isFramed ? frameOf(tab) : tab) : { executeJavaScript: inApp }).executeJavaScript('typed');
      return [name, (typed[tab ? selector.slice(1) : name] ?? '').toLowerCase()];
    })))
  };
}

/** With `--load`: starts only when the AI presses, because a busy computer could keep it from pressing at all, and that looks like a pass. */
async function startLoad({ load, sleep }) {
  if (load) {
    spawn(process.execPath, [path.join(__dirname, '..', 'lib', 'load.js'), String(load), '60'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore', windowsHide: true });
    await sleep(400);
  }
}

/** Counts the presses of the AI: a run without one while the user types proves nothing. */
function countPresses(tab) {
  let presses = 0;
  const send = tab.sendInputEvent.bind(tab);
  tab.sendInputEvent = event => {
    presses += event.type === 'mouseDown' ? 1 : 0;
    send(event);
  };
  return () => presses;
}

async function checkTyping({ check, sleep }, typist, aiTabs, presses) {
  await sleep(1000);
  const got = await typist.read();
  for (const [name, text] of Object.entries(typist.wanted)) {
    check(`every letter is in its place and in order: ${name}`, got[name] === text, `${got[name]} / ${text}`);
  }
  for (const tab of aiTabs) {
    check('no letter reached the page of the AI', await tab.executeJavaScript('keys') === '', await tab.executeJavaScript('keys'));
  }
  check('the AI pressed while the user typed', presses() >= 10, presses());
  typist.input.end();
}

/** The user goes from place to place and types for as long as the AI works. */
async function typeAround(kit, places, panels, aiTabs) {
  const names = Object.keys(places);
  const typist = await createTypist(kit, places);
  const counts = aiTabs.map(countPresses);
  const isWorking = async () => (await Promise.all(panels.map(panel => panel.isWorking()))).some(Boolean);
  await kit.waitFor('the first press of the AI', () => counts.every(count => count() > 0));
  await startLoad(kit);
  const before = counts.map(count => count());
  const startedAt = Date.now();
  for (let i = 0; Date.now() - startedAt < 20_000 && await isWorking(); i++) {
    const name = names[i % names.length];
    await typist.go(name);
    await typist.type(name);
  }
  const during = counts.map((count, i) => count() - before[i]);
  await checkTyping(kit, typist, aiTabs, () => Math.min(...during));
}

const around = {
  keeps: 'the keys of the user while the AI presses in a tab behind: in a note, the AI panel and another tab',
  limit: 90,
  platform: 'win32',
  takesLoad: true,
  seed: ({ seed }) => {
    const base = startSite(around);
    seed([{ type: 'webpage', settings: { url: `${base}/`, tabs: [{ url: `${base}/second`, name: 'Second tab' }] }, rect: { x: 0, y: 0, w: 10, h: 8 } }, note({ x: 10, y: 0, w: 6, h: 8 })]);
  },
  run: async kit => {
    const { tab, panel, inApp } = kit;
    const ai = await tab('/');
    const second = await tab('/second');
    const chat = panel();
    await chat.start(pressing(60));
    await inApp(`[...document.querySelectorAll('[role=tab]')].find(t => t.textContent.includes('Second tab')).click()`);
    await typeAround(kit, { note: { selector: noteField }, panel: { selector: chat.field }, tab: { selector: '#t', tab: second } }, [chat], [ai]);
  }
};

const frames = {
  keeps: 'the keys of the user in another widget while the AI presses, also in an iframe of another site',
  limit: 90,
  platform: 'win32',
  takesLoad: true,
  seed: ({ seed }) => {
    const base = startSite(frames);
    seed([
      { type: 'webpage', settings: { url: `${base}/` }, rect: { x: 0, y: 0, w: 11, h: 8 } },
      { type: 'webpage', settings: { url: `${base}/mine` }, rect: { x: 11, y: 0, w: 5, h: 5 } }, note({ x: 11, y: 5, w: 5, h: 3 })
    ]);
  },
  run: async kit => {
    const ai = await kit.tab('/');
    const mine = await kit.tab('/mine');
    const chat = kit.panel();
    await chat.start(pressing(60));
    await typeAround(kit, { note: { selector: noteField }, page: { selector: '#t', tab: mine }, frame: { selector: '#f', tab: mine, isFramed: true } }, [chat], [ai]);
  }
};

const twoAis = {
  keeps: 'the keys of the user while two AIs press at the same time',
  limit: 90,
  platform: 'win32',
  takesLoad: true,
  seed: ({ seed }) => {
    const base = startSite(twoAis);
    seed([
      { type: 'webpage', settings: { url: `${base}/` }, rect: { x: 0, y: 0, w: 10, h: 4 } },
      { type: 'webpage', settings: { url: `${base}/other` }, rect: { x: 0, y: 4, w: 10, h: 4 } }, note({ x: 10, y: 0, w: 6, h: 8 })
    ]);
  },
  run: async kit => {
    const tabs = [await kit.tab('/'), await kit.tab('/other')];
    const chats = [kit.panel(0), kit.panel(1)];
    for (const chat of chats) {
      await chat.start(pressing(50));
    }
    await typeAround(kit, { note: { selector: noteField }, panel: { selector: chats[0].field } }, chats, tabs);
  }
};

const seedNote = scenario => ({ seed }) => {
  const base = startSite(scenario);
  seed([{ type: 'webpage', settings: { url: `${base}/` }, rect: { x: 0, y: 0, w: 10, h: 8 } }, note({ x: 10, y: 0, w: 6, h: 8 })]);
};

const korean = {
  keeps: 'Hangul that the user is composing: a press of the AI does not break a syllable',
  limit: 90,
  platform: 'win32',
  takesLoad: true,
  seed: null,
  run: async kit => {
    const { tab, panel, appWindow, inApp, check, sleep, waitFor } = kit;
    const ai = await tab('/');
    const chat = panel();
    await chat.start(pressing(60));
    const typist = await createTypist(kit, { note: { selector: noteField } });
    const presses = countPresses(ai);
    await typist.go('note');
    await waitFor('the first press of the AI', () => presses() > 0);
    await startLoad(kit);
    const before = presses();
    const { debugger: protocol } = (await appWindow()).webContents;
    protocol.attach('1.3');
    const imeKey = 0xE5;
    let wanted = '';
    for (let i = 0; i < 48 && await chat.isWorking(); i++) {
      const steps = syllables[i % syllables.length];
      for (const text of steps) {
        await typist.input.key(imeKey);
        await protocol.sendCommand('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 });
        await sleep(90);
      }
      await protocol.sendCommand('Input.insertText', { text: steps.at(-1) });
      wanted += steps.at(-1);
      await sleep(i % 6 === 5 ? 900 : 0);
    }
    const during = presses() - before;
    await sleep(1000);
    const got = await inApp(`${noteField}.value`);
    check('every syllable is whole and in order', got === wanted, `${got} / ${wanted}`);
    check('no key reached the page of the AI', await ai.executeJavaScript('keys') === '');
    check('the AI pressed while the user typed', during >= 5, during);
    typist.input.end();
  }
};
korean.seed = seedNote(korean);

const switching = {
  keeps: 'the keys of the user who goes to another program and comes back while the AI presses',
  limit: 90,
  platform: 'win32',
  takesLoad: true,
  seed: null,
  run: async kit => {
    const { tab, panel, sleep, waitFor } = kit;
    const ai = await tab('/');
    const chat = panel();
    await chat.start(pressing(60));
    const typist = await createTypist(kit, { note: { selector: noteField } });
    const presses = countPresses(ai);
    await typist.go('note');
    await waitFor('the first press of the AI', () => presses() > 0);
    await startLoad(kit);
    const before = presses();
    while (await chat.isWorking() && typist.wanted.note.length < 160) {
      await typist.type('note');
      await typist.input.deactivate();
      await sleep(200 + Math.random() * 800);
      await typist.input.activate();
      await sleep(200);
    }
    const during = presses() - before;
    await checkTyping(kit, typist, [ai], () => during);
  }
};
switching.seed = seedNote(switching);

module.exports = { 'typing-around': around, 'typing-frames': frames, 'typing-two-ais': twoAis, 'typing-korean': korean, 'typing-switching': switching };
