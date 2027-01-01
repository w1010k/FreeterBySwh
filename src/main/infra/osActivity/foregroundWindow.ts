/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ChildProcessByStdio, spawn } from 'node:child_process';
import { Readable } from 'node:stream';

export interface ForegroundWindowSample {
  /** Process name of the foreground window's owner (e.g. "Code", "chrome"). */
  app: string;
  /** Window title text. */
  title: string;
}

export interface ForegroundWindowReader {
  /** Begin emitting samples at a fixed cadence. No-op on unsupported platforms. */
  start(onSample: (sample: ForegroundWindowSample) => void): void;
  stop(): void;
}

/**
 * One long-lived PowerShell loop that prints a JSON line per tick: one process, and no native module to package.
 * `$procId`, because `$pid` is read-only in PowerShell. The traps (output encoding, CharSet, the parent id) are in
 * docs/dev/pitfalls.md.
 */
const psScript = (intervalSec: number, parentPid: number) => `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class FgWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
while ($true) {
  if (-not (Get-Process -Id ${parentPid} -ErrorAction SilentlyContinue)) { break }
  $h = [FgWin]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][FgWin]::GetWindowText($h, $sb, 512)
  $title = $sb.ToString()
  $procId = 0
  [void][FgWin]::GetWindowThreadProcessId($h, [ref]$procId)
  $name = ''
  try { $name = (Get-Process -Id $procId).ProcessName } catch {}
  (@{ app = $name; title = $title } | ConvertTo-Json -Compress)
  Start-Sleep -Seconds ${intervalSec}
}
`;

const restartDelayMs = 30_000;
const maxConsecutiveFailures = 5;

export function createForegroundWindowReader(intervalSec = 5): ForegroundWindowReader {
  let proc: ChildProcessByStdio<null, Readable, null> | null = null;
  let exitKiller: (() => void) | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let stopped = true;

  const removeExitKiller = () => {
    if (exitKiller) {
      process.removeListener('exit', exitKiller);
      exitKiller = null;
    }
  };

  const scheduleRestart = (respawn: () => void) => {
    failures++;
    if (stopped || failures >= maxConsecutiveFailures) {
      return;
    }
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (!stopped) {
        respawn();
      }
    }, restartDelayMs);
  };

  const spawnLoop = (onSample: (sample: ForegroundWindowSample) => void) => {
    let child: ChildProcessByStdio<null, Readable, null>;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript(intervalSec, process.pid)], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      proc = null;
      scheduleRestart(() => spawnLoop(onSample));
      return;
    }
    proc = child;
    exitKiller = () => { try { child.kill(); } catch { } }; // eslint-disable-line no-empty
    process.once('exit', exitKiller);
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buf += chunk;
      let nl = buf.indexOf('\n');
      while (nl >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        nl = buf.indexOf('\n');
        if (line) {
          try {
            const obj = JSON.parse(line);
            if (obj && typeof obj.app === 'string') {
              failures = 0;
              onSample({ app: obj.app, title: typeof obj.title === 'string' ? obj.title : '' });
            }
          // eslint-disable-next-line no-empty
          } catch {
          }
        }
      }
    });
    /**
     * One end can send both 'error' and 'exit': only the first for the current child counts. stop() clears `proc`
     * first, so its own kill does not count.
     */
    const onEnd = () => {
      if (proc !== child) {
        return;
      }
      proc = null;
      removeExitKiller();
      scheduleRestart(() => spawnLoop(onSample));
    };
    child.on('error', onEnd);
    child.on('exit', onEnd);
  };

  return {
    start: (onSample) => {
      if (process.platform !== 'win32' || proc || !stopped) {
        return;
      }
      stopped = false;
      failures = 0;
      spawnLoop(onSample);
    },
    stop: () => {
      stopped = true;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      removeExitKiller();
      if (proc) {
        const child = proc;
        proc = null;
        try { child.kill(); } catch { } // eslint-disable-line no-empty
      }
    }
  }
}
