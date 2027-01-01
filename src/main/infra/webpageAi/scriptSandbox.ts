/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { FromSandbox, sandboxPage, ToSandbox } from '@/infra/webpageAi/sandboxPage';
import { BrowserWindow, session } from 'electron';

const channel = 'webpage-ai-sandbox';
const maxLogLength = 200_000;

export interface ScriptResult {
  output: string;
  error?: string;
}

interface Run {
  output: string[];
  length: number;
  finish: (error?: string) => void;
}

interface Deps {
  /** The file of the preload that gives the page its messages. */
  preload: string;
  /** Runs what a script asks for. */
  onCall: (handle: number, method: string, args: unknown[]) => Promise<unknown>;
}

/**
 * Where the scripts of the AI run: a hidden page in a process without Node.js, in the sandbox of the OS, and with its network
 * cut. A script has nothing but the functions of ego-browser, which main runs for it. A new script ends the one before.
 * Messages come by `page.ipc`, so those of other pages do not mix in.
 */
export async function createScriptSandbox({ preload, onCall }: Deps) {
  const own = session.fromPartition('webpage-ai-sandbox');
  own.webRequest.onBeforeRequest(({ url }, callback) => callback({ cancel: !/^(data|blob):/.test(url) }));
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, session: own, preload }
  });
  const page = win.webContents;
  let current: Run | null = null;
  let isGone = false;
  const send = (message: ToSandbox) => {
    if (!win.isDestroyed()) {
      page.send(channel, message);
    }
  };

  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  page.on('will-navigate', event => event.preventDefault());
  page.on('render-process-gone', () => {
    isGone = true;
    current?.finish('The script used too much memory and was stopped.');
  });
  page.ipc.on(channel, (_event, message: FromSandbox) => {
    const run = current;
    if (!run) {
      return;
    }
    if (message.type === 'log') {
      run.length += message.text.length;
      if (run.length <= maxLogLength) {
        run.output.push(message.text);
      }
    } else if (message.type === 'done') {
      run.finish(message.error);
    } else {
      const { id, handle, method, args } = message;
      onCall(Number(handle), String(method), Array.isArray(args) ? args : []).then(
        value => ({ type: 'answer' as const, id, value }),
        error => ({ type: 'answer' as const, id, error: error instanceof Error ? error.message : String(error) })
      ).then(answer => {
        if (current === run) {
          send(answer);
        }
      });
    }
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(sandboxPage));

  return {
    run: (code: string): Promise<ScriptResult> => new Promise(resolve => {
      const run: Run = {
        output: [], length: 0,
        finish: error => {
          if (current === run) {
            current = null;
            send({ type: 'kill' });
            resolve({ output: run.output.join('\n'), error });
          }
        }
      };
      current?.finish('Another script started.');
      current = run;
      send({ type: 'run', code });
    }),
    isAlive: (): boolean => !isGone && !win.isDestroyed(),
    stop: (why: string): void => current?.finish(why),
    close: (): void => {
      current?.finish('The conversation ended.');
      if (!win.isDestroyed()) {
        win.destroy();
      }
    }
  };
}
export type ScriptSandbox = Awaited<ReturnType<typeof createScriptSandbox>>;
