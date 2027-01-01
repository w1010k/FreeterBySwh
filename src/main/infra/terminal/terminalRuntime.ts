/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { randomUUID } from 'node:crypto';
import type * as NodePty from 'node-pty';
import { createTerminalHost, TerminalHost } from '@/application/terminal/terminalHost';
import { QueryRegistry } from '@/infra/env/registry';
import { detectShells } from '@/infra/terminal/detectShells';
import { createHeadlessMirror } from '@/infra/terminal/headlessMirror';
import { ipcPtyDataChannel, ipcPtyExitChannel, ipcPtyTitleChannel, ShellOption } from '@common/ipc/channels';

type Deps = {
  platform: NodeJS.Platform;
  /**
   * What the shells inherit: the result of `prepareProgramEnv`. The live environment, not a copy: on Windows the PATH
   * key may be named Path, and a copy minds the case.
   */
  env: NodeJS.ProcessEnv;
  homeDir: string;
  exists: (path: string) => boolean;
  /** Throws when the file cannot be read. */
  readFile: (path: string) => string;
  queryRegistry: QueryRegistry;
  loadPty: () => Promise<Pick<typeof NodePty, 'spawn'>>;
  sendToAppWindow: (channel: string, ...args: unknown[]) => void;
}

export interface TerminalRuntime {
  terminalHost: TerminalHost;
  /**
   * The shells a tab can run, the default first. Looked for once, when first asked. The PATH of `env` has the folders
   * of the user, so a PowerShell 7 there is found.
   */
  shells: () => ShellOption[];
}

const batchMs = 16;
/**
 * Lines a re-attached view gets (the view itself keeps 5000). About 1.5 MB for a terminal of 120 columns (an estimate);
 * main runs the parser on all output (about 6 us for a chunk of a TUI, measured).
 */
const mirrorScrollback = 1000;

/**
 * The in-app terminals of this computer. The app starts without waiting for them: node-pty loads in the background (a
 * failure only makes terminals unavailable) and shells are looked for when the first one is needed.
 */
export function createTerminalRuntime({
  platform, env, homeDir, exists, readFile, queryRegistry, loadPty, sendToAppWindow
}: Deps): TerminalRuntime {
  let pty: Pick<typeof NodePty, 'spawn'> | undefined;
  loadPty().then(loaded => {
    pty = loaded;
  }, err => console.error('Terminals unavailable: node-pty failed to load', err));

  let shellList: ShellOption[] | undefined;
  const shells = () => shellList ??= detectShells({
    platform,
    env,
    exists,
    readFile: path => {
      try {
        return readFile(path);
      } catch {
        return undefined;
      }
    },
    /** Each installed distribution has a subkey under Lxss. */
    hasWslDistro: () => /\\Lxss\\\{/.test(queryRegistry(['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss']) ?? ''),
  });

  const terminalHost = createTerminalHost({
    spawnPty: (shell, options) => {
      if (!pty) {
        throw new Error('Terminals are unavailable on this system');
      }
      return pty.spawn(shell, [], { name: 'xterm-256color', ...options });
    },
    defaultShell: () => (platform === 'win32' ? shells()[0].shell : (env.SHELL || '/bin/bash')),
    defaultCwd: homeDir,
    env: Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === 'string')),
    emitData: (id, data, seq) => sendToAppWindow(ipcPtyDataChannel, id, data, seq),
    emitTitle: (id, title) => sendToAppWindow(ipcPtyTitleChannel, id, title),
    emitExit: (id, code) => sendToAppWindow(ipcPtyExitChannel, id, code),
    newId: () => randomUUID(),
    batchMs,
    createMirror: (cols, rows) => createHeadlessMirror(cols, rows, mirrorScrollback),
  });

  return { terminalHost, shells };
}
