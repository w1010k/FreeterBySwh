/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createTerminalRuntime } from '@/infra/terminal/terminalRuntime';
import { ipcPtyDataChannel, ipcPtyExitChannel } from '@common/ipc/channels';

type Deps = Parameters<typeof createTerminalRuntime>[0];

function setup(overrides?: Partial<Deps>) {
  let output!: (data: string) => void;
  let exit!: (e: { exitCode: number }) => void;
  const spawn = jest.fn(() => ({
    onData: (fn: typeof output) => { output = fn; },
    onExit: (fn: typeof exit) => { exit = fn; },
    write: jest.fn(), resize: jest.fn(), kill: jest.fn(),
  }));
  const sendToAppWindow = jest.fn();
  const exists = jest.fn((path: string) => path === 'C:\\Tools\\pwsh.exe');
  const runtime = createTerminalRuntime({
    platform: 'win32',
    env: { PATH: 'C:\\Tools', EMPTY: undefined },
    homeDir: 'C:\\Users\\me',
    exists,
    readFile: () => { throw new Error('ENOENT'); },
    queryRegistry: () => undefined,
    loadPty: async () => ({ spawn }) as unknown as Awaited<ReturnType<Deps['loadPty']>>,
    sendToAppWindow,
    ...overrides
  });
  return { ...runtime, spawn, sendToAppWindow, exists, output: (data: string) => output(data), exit: (exitCode: number) => exit({ exitCode }) };
}
const ptyLoaded = () => new Promise(resolve => { setImmediate(resolve); });

describe('createTerminalRuntime()', () => {
  it('starts the first shell found, in the home folder, with the given environment', async () => {
    const { terminalHost, spawn } = setup();
    await ptyLoaded();
    expect(terminalHost.create({ cols: 80, rows: 24 })).toEqual({ ok: true, terminalId: expect.any(String) });
    expect(spawn).toHaveBeenCalledWith('C:\\Tools\\pwsh.exe', [], {
      name: 'xterm-256color', cwd: 'C:\\Users\\me', cols: 80, rows: 24, env: { PATH: 'C:\\Tools' }
    });
  });

  it('looks for shells when first asked, and only once', () => {
    const { shells, exists } = setup();
    expect(exists).not.toHaveBeenCalled();
    expect(shells()[0]).toEqual({ label: 'PowerShell 7', shell: 'C:\\Tools\\pwsh.exe' });
    const calls = exists.mock.calls.length;
    shells();
    expect(exists).toHaveBeenCalledTimes(calls);
  });

  it.each([
    ['    HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss\\{1a2b}', true],
    ['    HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss', false],
    [undefined, false],
  ])('lists WSL only when the registry names a distribution (%j)', (registry, isListed) => {
    const { shells } = setup({ exists: path => path.endsWith('wsl.exe'), queryRegistry: () => registry });
    expect(shells().some(s => s.label === 'WSL')).toBe(isListed);
  });

  it('uses $SHELL, or bash, outside Windows, also when /etc/shells cannot be read', async () => {
    const { terminalHost, spawn } = setup({ platform: 'linux', env: { SHELL: '/bin/zsh' } });
    const noShell = setup({ platform: 'linux', env: {} });
    await ptyLoaded();
    terminalHost.create({ cols: 80, rows: 24 });
    noShell.terminalHost.create({ cols: 80, rows: 24 });
    expect(spawn).toHaveBeenCalledWith('/bin/zsh', [], expect.anything());
    expect(noShell.spawn).toHaveBeenCalledWith('/bin/bash', [], expect.anything());
  });

  it('reports that terminals are unavailable when node-pty does not load', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { terminalHost } = setup({ loadPty: async () => { throw new Error('no build for this platform'); } });
    await ptyLoaded();
    expect(terminalHost.create({ cols: 80, rows: 24 })).toEqual({ ok: false, message: 'Terminals are unavailable on this system' });
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });

  it('sends output and the exit code to the app page', async () => {
    const { terminalHost, sendToAppWindow, output, exit } = setup();
    await ptyLoaded();
    const created = terminalHost.create({ cols: 80, rows: 24 });
    const id = created.ok && created.terminalId;
    output('hi');
    exit(3);
    expect(sendToAppWindow.mock.calls).toEqual([[ipcPtyDataChannel, id, 'hi', 1], [ipcPtyExitChannel, id, 3]]);
  });
});
