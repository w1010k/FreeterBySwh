/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { spawn } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');

/**
 * Keys and clicks as the window messages that a real keyboard and mouse cause. Keys sent through the DevTools protocol do not
 * pass `before-input-event`, and those of `sendInputEvent` choose their page themselves, so neither shows where the keys of a
 * real keyboard would go.
 * The messages make the window the active one: run it on a desktop of its own only.
 */
async function createWindowInput(window) {
  const handle = window.getNativeWindowHandle().readBigInt64LE();
  const program = spawn('powershell', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'windowInput.ps1'), '-Window', String(handle)
  ], { windowsHide: true });
  const waiting = [];
  createInterface({ input: program.stdout }).on('line', () => waiting.shift()?.());
  const command = line => new Promise(resolve => {
    waiting.push(resolve);
    program.stdin.write(`${line}\n`);
  });
  const input = {
    activate: () => command('activate'),
    deactivate: () => command('deactivate'),
    click: (x, y) => command(`click ${Math.round(x)} ${Math.round(y)}`),
    key: code => command(`key ${code}`),
    letter: letter => command(`key ${letter.toUpperCase().charCodeAt(0)}`),
    end: () => program.stdin.end()
  };
  await input.activate();
  return input;
}

module.exports = { createWindowInput };
