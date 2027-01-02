/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const electron = require('electron');
const groups = require('../scenarios');
const { createPanel } = require('./panel');

const { app, BrowserWindow, webContents } = electron;
const runDir = process.env.APP_TEST_DIR;
const scenario = Object.assign({}, ...Object.values(groups))[process.env.APP_TEST_NAME];
const isRealClaude = process.env.APP_TEST_REAL_CLAUDE === '1';
const buildDir = process.env.APP_TEST_BUILD ?? path.join(__dirname, '..', '..', '..', 'build');
const appData = path.join(runDir, 'appData');
const userDataDir = path.join(appData, 'freeter-swh-dev');
const dataDir = path.join(userDataDir, 'freeter-data');
const claudeLog = path.join(runDir, 'claude.log');

const say = line => fs.writeSync(1, `${line}\n`);
const sleep = ms => new Promise(resolve => { setTimeout(resolve, ms); });

let failures = 0;
function check(name, isOk, detail = '') {
  if (!isOk) {
    failures++;
  }
  say([isOk ? 'ok' : 'FAIL', name, ...(detail === '' ? [] : [String(detail).replace(/\s+/g, ' ').slice(0, 500)])].join(' | '));
}

/** Waits for a condition instead of a time: a busy computer is slow, not wrong. */
async function waitFor(what, condition, limitMs = 30_000) {
  for (const startedAt = Date.now(); ;) {
    const found = await condition();
    if (found) {
      return found;
    }
    if (Date.now() - startedAt > limitMs) {
      throw new Error(`Waited ${limitMs / 1000}s in vain: ${what}`);
    }
    await sleep(40);
  }
}

/**
 * Replaces what reaches the user from any desktop: global shortcuts (the installed app has the same ones), the tray, system
 * notifications, message boxes, sounds, and what opens another program. What the test did not expect is a failure.
 */
const boxes = [];
let expectedBox = /^$/;
const dialogAnswers = [];
const note = kind => (...args) => {
  const answer = dialogAnswers.shift();
  if (answer !== undefined) {
    return typeof answer === 'number' ? { response: answer, checkboxChecked: false } : { canceled: false, filePaths: [answer] };
  }
  const options = args.findLast(arg => arg && typeof arg === 'object') ?? {};
  boxes.push(`${kind}: ${options.message ?? args.join(' ')}`);
  return { response: options.cancelId ?? 0, checkboxChecked: false, canceled: true, filePaths: [] };
};
const quietDialog = {
  showMessageBox: async (...args) => note('message')(...args),
  showMessageBoxSync: (...args) => note('message')(...args).response,
  showErrorBox: (title, text) => { boxes.push(`error: ${title} ${text}`); },
  showOpenDialog: async (...args) => note('open')(...args),
  showSaveDialog: async (...args) => note('save')(...args)
};
Object.assign(electron.dialog, quietDialog);
const quietShell = {
  __proto__: electron.shell,
  beep: () => { boxes.push('beep'); },
  openExternal: async url => { boxes.push(`another program for ${url}`); },
  openPath: async file => {
    boxes.push(`another program for ${file}`);
    return '';
  },
  showItemInFolder: file => { boxes.push(`another program for ${file}`); }
};
const shortcuts = new Set();
const quietShortcuts = {
  register: key => !!shortcuts.add(key), registerAll: () => undefined, isRegistered: key => shortcuts.has(key),
  unregister: key => { shortcuts.delete(key); }, unregisterAll: () => shortcuts.clear()
};
class QuietTray extends EventEmitter {
  setToolTip() {}
  setImage() {}
  setContextMenu() {}
}
class QuietNotification extends EventEmitter {
  static isSupported() { return false; }
  show() {}
  close() {}
}
/** Windows answers an Alt key that nobody takes with a sound, which the user hears from any desktop. Chromium cannot mute it. */
const soundMessages = { WM_SYSCHAR: 0x106, WM_MENUCHAR: 0x120 };
/** A window of a fixed size that does not take the focus: a test that needs the focus gives it with window messages. */
class QuietWindow extends BrowserWindow {
  constructor(options = {}) {
    const isApp = !options.width || options.width >= 1200;
    super({ ...options, show: false, ...(isApp && { x: 0, y: 0, width: 1300, height: 820 }) });
    if (process.platform === 'win32') {
      for (const [name, code] of Object.entries(soundMessages)) {
        this.hookWindowMessage(code, () => boxes.push(`a key that Windows may answer with a sound (${name})`));
      }
    }
    if (options.show !== false) {
      this.showInactive();
    }
  }
}
Object.defineProperty(QuietWindow, 'name', { value: 'BrowserWindow' });
const replaced = {
  dialog: quietDialog, shell: quietShell, globalShortcut: quietShortcuts, Tray: QuietTray, Notification: QuietNotification, BrowserWindow: QuietWindow
};
const quietElectron = new Proxy(electron, {
  get: (target, key) => (key === 'default' ? quietElectron : Object.hasOwn(replaced, key) ? replaced[key] : target[key])
});

/** `fakeClaude.js` in the place of Claude Code, whose real one costs money and answers differently each time. */
const isClaude = file => !isRealClaude && /^claude(\.exe)?$/i.test(path.basename(String(file)));
const quietChildProcess = {
  ...childProcess,
  spawn: (file, args, options) => (isClaude(file)
    ? childProcess.spawn(process.execPath, [path.join(__dirname, 'fakeClaude.js'), ...args], {
      ...options, env: { ...options.env, ELECTRON_RUN_AS_NODE: '1', FAKE_CLAUDE_LOG: claudeLog }
    })
    : childProcess.spawn(file, args, options)),
  execFile: (file, args, options, done) => (isClaude(file)
    ? setTimeout(() => done(null, JSON.stringify({ loggedIn: true })), 5)
    : childProcess.execFile(file, args, options, done))
};
const load = Module._load;
Module._load = function loadQuietly(request, ...rest) {
  if (request === 'electron') {
    return quietElectron;
  }
  return /^(node:)?child_process$/.test(request) ? quietChildProcess : load.call(this, request, ...rest);
};

const appWindow = () => waitFor('the app window', () => BrowserWindow.getAllWindows()
  .find(({ webContents: page }) => page.getURL().startsWith('freeter-file:') && !page.isLoading()));
const inApp = async code => (await appWindow()).webContents.executeJavaScript(code);
const isTab = contents => contents.getType() === 'webview';
const tabs = () => webContents.getAllWebContents().filter(contents => isTab(contents) && !contents.isDestroyed());

/** `<button>` by its text, its title or its `aria-label`. */
const buttonCode = (label, root = 'document') => `[...${root}.querySelectorAll('button')].filter(b =>
  [b.textContent.trim(), b.title, b.getAttribute('aria-label')].includes(${JSON.stringify(label)})).at(-1)`;

/** Presses the left button in the middle of an element, as the mouse of the user does. */
async function press(contents, selector, { wait = 0 } = {}) {
  const at = await contents.executeJavaScript(`(element => {
    const box = element?.getBoundingClientRect();
    return box && [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
  })(${selector.startsWith('(') || selector.startsWith('[...') ? selector : `document.querySelector(${JSON.stringify(selector)})`})`);
  if (!at) {
    throw new Error(`There is no ${selector}`);
  }
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) {
    contents.sendInputEvent({ type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
  }
  await sleep(wait);
}

/**
 * Types into an empty field as the user does. A page that has just been opened may miss the first press. The text waits until the
 * field has the focus: a space that the page gets instead scrolls the field away, and every later press misses it.
 */
async function typeInto(tab, selector, text) {
  const field = `document.querySelector(${JSON.stringify(selector)})`;
  const value = () => tab.executeJavaScript(`${field}.value`);
  await waitFor(`the text in ${selector}`, async () => {
    await inApp(`[...document.querySelectorAll('webview')].find(view => view.getWebContentsId() === ${tab.id}).focus()`);
    await press(tab, selector, { wait: 200 });
    if (await value() === '' && await tab.executeJavaScript(`document.activeElement === ${field}`)) {
      for (const keyCode of text) {
        tab.sendInputEvent({ type: 'char', keyCode });
      }
      await sleep(300);
    }
    return await value() === text;
  });
}

function pressKey(contents, keyCode, modifiers = []) {
  contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
}

function findMenuItem(label, items = electron.Menu.getApplicationMenu()?.items ?? []) {
  for (const item of items) {
    const found = label.test(item.label) ? item : item.submenu && findMenuItem(label, item.submenu.items);
    if (found) {
      return found;
    }
  }
  return null;
}

/** A saved state with these widgets on the workflow `First`; `Second` is empty. `rect` is in cells of the 16x8 grid. */
function seed(widgets) {
  const entries = widgets.map(({ type, name = '', settings = {}, rect = { x: 0, y: 0, w: 16, h: 8 } }, i) => ({ id: `w${i}`, type, name, settings, rect }));
  const obj = {
    entities: {
      apps: {},
      projects: { p1: { id: 'p1', settings: { name: 'Project', memSaver: {} }, workflowIds: ['f1', 'f2'], currentWorkflowId: 'f1' } },
      workflows: {
        f1: { id: 'f1', settings: { name: 'First', memSaver: {} }, layout: entries.map(({ id, rect }) => ({ id: `l-${id}`, widgetId: id, rect })) },
        f2: { id: 'f2', settings: { name: 'Second', memSaver: {} }, layout: [] }
      },
      widgets: Object.fromEntries(entries.map(({ id, type, name, settings }) => [id, { id, type, coreSettings: { name }, settings }])),
      sharedDataKeys: {}
    },
    ui: { projectSwitcher: { currentProjectId: 'p1', projectIds: ['p1'] }, shelf: { widgetList: [] } }
  };
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'app'), JSON.stringify({ ver: 4, obj }));
}

const kit = {
  electron, dataDir, tempDir: process.env.TEMP ?? process.env.TMPDIR, claudeLog,
  boxes, check, sleep, waitFor, appWindow, inApp, tabs, press, pressKey, typeInto, findMenuItem,
  isRealClaude, load: Number(process.env.APP_TEST_LOAD ?? 0),
  expectBox: pattern => { expectedBox = pattern; },
  log: say,
  clickButton: (label, root) => inApp(`(button => {
    if (!button || button.disabled) { return false; }
    button.click();
    return true;
  })(${buttonCode(label, root)})`),
  /** The tab of a widget whose address ends so, once it is loaded. */
  tab: ending => waitFor(`the tab ${ending}`, () => tabs().find(tab => tab.getURL().endsWith(ending) && !tab.isLoading())),
  showWorkflow: name => inApp(`[...document.querySelectorAll('[role=tab]')].find(tab => tab.textContent === ${JSON.stringify(name)}).click()`),
  /** The gate stays on a page for some seconds after the AI, until the user touches the page. A press while the work is still taken down is too early. */
  release: tab => waitFor('the page to be free', async () => {
    if (tab.debugger.isAttached()) {
      for (const type of ['mouseDown', 'mouseUp']) {
        tab.sendInputEvent({ type, x: 1, y: 1, button: 'middle', clickCount: 1 });
      }
      await sleep(60);
    }
    return !tab.debugger.isAttached();
  }),
  /** The AI panel of the nth Webpage widget. */
  panel: (index = 0) => createPanel(kit, index),
  /** The test ends when the app quits by itself. Says how long that took. */
  awaitQuit: () => {
    const startedAt = Date.now();
    app.once('quit', report);
    process.once('exit', () => say(`quit after ${Date.now() - startedAt} ms`));
  },
  /** What the app gets from the next dialogs: a folder, or the number of a button. */
  answerDialogs: answers => { dialogAnswers.push(...answers); },
  /** Makes the last step of each save take so long, as a slow or broken disk does. */
  slowDisk: ms => {
    const files = require('node:fs/promises');
    const { rename } = files;
    files.rename = async (...args) => {
      await sleep(ms);
      return rename(...args);
    };
  },
  /** Quits the app as the user does. What it left is for `after` of the scenario, which the runner calls once the process is gone. */
  quit: async () => {
    kit.awaitQuit();
    app.quit();
    await sleep(20_000);
    throw new Error('The app did not quit');
  }
};

let isEnded = false;
function report() {
  if (!isEnded) {
    isEnded = true;
    boxes.filter(box => !expectedBox.test(box)).forEach(box => check('nothing that reaches the user unexpectedly', false, box));
    say('END');
  }
}
function end() {
  report();
  app.exit(failures ? 1 : 0);
}
function fail(what, error) {
  if (!isEnded) {
    check(what, false, error?.stack ?? error);
    if (fs.existsSync(claudeLog)) {
      fs.readFileSync(claudeLog, 'utf8').trim().split('\n').slice(-3).forEach(line => say(`note | Claude Code: ${line.slice(0, 600)}`));
    }
    end();
  }
}

process.on('uncaughtException', error => fail('no exception in the main process', error));
process.on('unhandledRejection', error => say(`note | unhandled rejection in the main process: ${error?.stack ?? error}`));

/** The runner starts the app again itself (`again`), where it can watch it. */
app.relaunch = () => say('note | the app asks to be started again');
app.setPath('appData', appData);
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * 127.0.0.1');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('mute-audio');
const isAgain = process.env.APP_TEST_ROUND === '2';
if (!isAgain) {
  scenario.seed({ seed, dataDir });
}
require(path.join(buildDir, 'main.js'));

app.whenReady().then(async () => {
  setTimeout(() => fail('in time', `not done after ${scenario.limit}s`), scenario.limit * 1000);
  try {
    await appWindow();
    await (isAgain ? scenario.again(kit) : scenario.run(kit));
  } catch (error) {
    fail('the test ran to its end', error);
  }
  end();
});
