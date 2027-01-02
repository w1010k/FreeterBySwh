/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const field = '[data-widget-type=note] textarea';
/** Each change, how to tell that the app has taken it, and how to find it in the data folder afterwards. */
const changes = {
  workflow: {
    make: ({ showWorkflow }) => showWorkflow('Second'),
    isTaken: ({ inApp }) => inApp(`!document.querySelector('${field}')?.checkVisibility({ visibilityProperty: true })`),
    isSaved: ({ state }) => state().entities.projects.p1.currentWorkflowId === 'f2'
  },
  widget: {
    before: ({ findMenuItem, inApp, waitFor }) => {
      findMenuItem(/Edit Mode/).click();
      return waitFor('the palette', () => inApp(`!!document.querySelector('li [title=Calculator]')`));
    },
    make: ({ inApp }) => inApp(`document.querySelector('li [title=Calculator]').closest('li').click()`),
    isTaken: ({ inApp }) => inApp(`!!document.querySelector('[data-widget-type=calculator]')`),
    isSaved: ({ state }) => Object.values(state().entities.widgets).some(({ type }) => type === 'calculator')
  },
  settings: {
    before: ({ findMenuItem, inApp, waitFor }) => {
      findMenuItem(/^Settings$/).click();
      return waitFor('the settings', () => inApp(`!!document.getElementById('new-tab-url')`));
    },
    make: async ({ inApp, clickButton }) => {
      await inApp(`(f => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'https://example.com/start');
        f.dispatchEvent(new Event('input', { bubbles: true }));
      })(document.getElementById('new-tab-url'))`);
      await clickButton('Save & Close') || await clickButton('OK') || await clickButton('Ok') || await clickButton('Save');
    },
    isTaken: ({ inApp }) => inApp(`!document.getElementById('new-tab-url')`),
    isSaved: ({ state }) => state().ui.appConfig?.newTabUrl === 'https://example.com/start'
  },
  note: {
    before: async ({ appWindow, press }) => press((await appWindow()).webContents, field, { wait: 200 }),
    make: async ({ appWindow }) => (await appWindow()).webContents.insertText('last words'),
    isTaken: ({ inApp }) => inApp(`document.querySelector('${field}').value === 'last words'`),
    isSaved: ({ read }) => read('widgets', 'w0', 'note') === 'last words'
  },
  todo: {
    make: ({ inApp }) => inApp(`document.querySelector('[data-widget-type=to-do-list] input[type=checkbox]').click()`),
    isTaken: ({ inApp }) => inApp(`document.querySelector('[data-widget-type=to-do-list] input[type=checkbox]').checked`),
    isSaved: ({ read }) => JSON.parse(read('shared', 'to-do-list', 'p1', 'todo')).items[0].isDone
  }
};

const read = (dataDir, ...file) => {
  const at = path.join(dataDir, ...file);
  return fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : '';
};
const unfinishedIn = dataDir => fs.readdirSync(dataDir, { recursive: true }).filter(file => String(file).endsWith('.tmp'));
const isIn = (dataDir, { isSaved }) => isSaved({ read: (...file) => read(dataDir, ...file), state: () => JSON.parse(read(dataDir, 'app')).obj });
const quitTime = lines => Number(/^quit after (\d+) ms$/m.exec(lines.join('\n'))?.[1] ?? NaN);

const seedWidgets = ({ seed, dataDir }) => {
  seed([{ type: 'note', rect: { x: 0, y: 0, w: 4, h: 4 } }, { type: 'to-do-list', rect: { x: 4, y: 0, w: 4, h: 4 } }]);
  const listDir = path.join(dataDir, 'shared', 'to-do-list', 'p1');
  fs.mkdirSync(listDir, { recursive: true });
  fs.writeFileSync(path.join(listDir, 'todo'), JSON.stringify({ nextItemId: 2, items: [{ id: 1, text: 'water the plants', isDone: false }] }));
};
const waitForWidgets = async kit => {
  await kit.waitFor('the widgets', () => kit.inApp(`!!document.querySelector('${field}') && !!document.querySelector('[data-widget-type=to-do-list] input[type=checkbox]')`));
  (await kit.appWindow()).webContents.focus();
};
const change = async (kit, { before, make, isTaken }) => {
  await before?.(kit);
  await make(kit);
  await kit.waitFor('the change', () => isTaken(kit));
};

/** Makes one change and quits before the app has saved by itself. */
const quitAfter = (name, one, waitMs) => ({
  keeps: `the last change before the app quits: ${name}, ${waitMs} ms before`,
  limit: 40,
  seed: seedWidgets,
  run: async kit => {
    await waitForWidgets(kit);
    await change(kit, one);
    await kit.sleep(waitMs);
    await kit.quit();
  },
  after: ({ dataDir, check, lines }) => {
    check(`the change is saved: ${name}`, isIn(dataDir, one), unfinishedIn(dataDir));
    check('no half-saved file is left', !unfinishedIn(dataDir).length, unfinishedIn(dataDir));
    check('the app quits within two seconds', quitTime(lines) < 2000, quitTime(lines));
  }
});

/** The widget comes last: in Edit Mode nobody can write in a note. */
const madeTogether = ['todo', 'note', 'widget'];
const withRestart = {
  keeps: 'all changes at once, and a start right after the quit that shows them',
  limit: 60,
  seed: seedWidgets,
  run: async kit => {
    await waitForWidgets(kit);
    for (const name of madeTogether) {
      await change(kit, changes[name]);
    }
    await kit.quit();
  },
  after: ({ dataDir, check }) => madeTogether.forEach(name => check(`saved: ${name}`, isIn(dataDir, changes[name]))),
  again: async kit => {
    await waitForWidgets(kit);
    for (const name of madeTogether) {
      kit.check(`there after the start: ${name}`, await changes[name].isTaken(kit));
    }
  }
};

const slow = {
  keeps: 'the last change on a slow disk, and the peace when the user starts the app again while it still saves',
  limit: 60,
  seed: seedWidgets,
  run: async kit => {
    await waitForWidgets(kit);
    await change(kit, changes.note);
    kit.slowDisk(1500);
    kit.electron.app.once('will-quit', () => {
      const out = fs.openSync(path.join(path.dirname(kit.tempDir), 'second.txt'), 'w');
      const second = spawn(process.execPath, process.argv.slice(1), {
        env: { ...process.env, APP_TEST_ROUND: '2' }, stdio: ['ignore', out, out], windowsHide: true
      });
      second.once('exit', code => kit.log(`second instance ended ${code}`));
    });
    await kit.quit();
  },
  after: ({ dir, dataDir, check, lines }) => {
    check('the app waits for the save', isIn(dataDir, changes.note) && !unfinishedIn(dataDir).length, unfinishedIn(dataDir));
    const second = fs.readFileSync(path.join(dir, 'second.txt'), 'utf8');
    check('a second start meanwhile ends by itself, without an error', lines.includes('second instance ended 0') && !/FAIL|[Ee]rror/.test(second), [lines.slice(-5), second]);
  }
};

const stuck = {
  keeps: 'a way out: the app quits after a few seconds although the disk does not answer',
  limit: 60,
  seed: seedWidgets,
  run: async kit => {
    await waitForWidgets(kit);
    await change(kit, changes.note);
    kit.slowDisk(60_000);
    await kit.quit();
  },
  after: ({ check, lines }) => check('the app quits within five seconds', quitTime(lines) < 5000, quitTime(lines))
};

/** It waits a second before the backup: a note saves itself 0.8 seconds after the last letter, and nobody is through the folder dialog sooner. */
const restored = {
  keeps: 'Back Up Data and Restore Data: the restart brings the old data back, and keeps the newer one aside',
  limit: 60,
  seed: seedWidgets,
  run: async kit => {
    const backupsDir = path.join(path.dirname(kit.tempDir), 'backups');
    fs.mkdirSync(backupsDir);
    await waitForWidgets(kit);
    await change(kit, changes.note);
    await kit.sleep(1000);
    kit.answerDialogs([backupsDir, 1]);
    kit.findMenuItem(/^Back Up Data/).click();
    const backup = await kit.waitFor('the backup', () => fs.readdirSync(backupsDir)
      .find(name => fs.readdirSync(path.join(backupsDir, name), { recursive: true }).some(file => /w0.note$/.test(String(file)))))
      .catch(error => {
        throw new Error(`${error.message}. There is ${fs.readdirSync(backupsDir, { recursive: true })}, and the boxes were ${kit.boxes}`);
      });
    await kit.sleep(1000);
    await change(kit, changes.todo);
    kit.answerDialogs([path.join(backupsDir, backup), 0]);
    kit.awaitQuit();
    kit.findMenuItem(/^Restore Data/).click();
    await kit.sleep(20_000);
    throw new Error('The app did not quit to restore');
  },
  after: ({ lines, check, dataDir }) => {
    check('the app asks to be started again', lines.some(line => /asks to be started again/.test(line)));
    check('the change after the backup was saved first', isIn(dataDir, changes.todo));
  },
  again: async kit => {
    await waitForWidgets(kit);
    kit.check('the note of the backup is there', await changes.note.isTaken(kit));
    kit.check('the change after the backup is undone', !(await changes.todo.isTaken(kit)));
    kit.check('the newer data is kept aside', fs.readdirSync(path.dirname(kit.dataDir)).some(name => name.startsWith('freeter-data-before-restore')));
  }
};

module.exports = {
  ...Object.fromEntries(Object.entries(changes).flatMap(([name, one]) => [[`quit-after-${name}`, quitAfter(name, one, 0)], [`quit-after-${name}-1s`, quitAfter(name, one, 1000)]])),
  'quit-and-start': withRestart, 'quit-slow-disk': slow, 'quit-stuck-disk': stuck, 'restore-and-start': restored
};
