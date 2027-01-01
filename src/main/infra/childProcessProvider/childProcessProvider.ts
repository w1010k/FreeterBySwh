/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { spawn } from 'node:child_process';
import { ChildProcessProvider } from '@/application/interfaces/childProcessProvider';

/**
 * A missing program or folder comes as an `error` event, which without a listener is an uncaught exception and a crash
 * dialog. Node throws EINVAL at once for a .cmd or .bat file started without a shell (after the fix of CVE-2024-27980):
 * uncaught, it would reject the IPC handler.
 */
export function createChildProcessProvider(): ChildProcessProvider {
  return {
    spawnDetached: (cmd, args, opts = {}) => {
      let proc: ReturnType<typeof spawn>;
      try {
        proc = spawn(cmd, args, {
          ...opts,
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
      } catch (err) {
        console.error(`Failed to start '${cmd}':`, err);
        return;
      }
      proc.on('error', err => console.error(`Failed to start '${cmd}':`, err));
      proc.unref();
    }
  }
}
