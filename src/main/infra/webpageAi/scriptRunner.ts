/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiPage } from '@/infra/webpageAi/aiPage';
import { EgoBridge, EgoBrowserError, spaceName } from '@/infra/webpageAi/egoBridge';
import { EgoError, FromEgoWorker, ToEgoWorker } from '@/infra/webpageAi/egoProtocol';
import { FocusKeeper } from '@/infra/webpageAi/focusKeeper';
import { Gate } from '@/infra/webpageAi/gate';
import { createScriptSandbox } from '@/infra/webpageAi/scriptSandbox';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

/** Without the time the user takes to answer a question. */
const scriptTimeoutMs = 90_000;
const checkMs = 50;
const workerGone = 'The browser part ended. Run the script again.';

export interface RunResult {
  text: string;
  isError: boolean;
  /** PNG pictures, in base64. */
  images: readonly string[];
}

export interface EgoFiles {
  /** The bundle of `egoWorker.ts`. */
  worker: string;
  sandboxPreload: string;
}

interface Deps {
  files: EgoFiles;
  bridge: EgoBridge;
  gate: Gate;
  focusKeeper: FocusKeeper;
}

/**
 * Runs the scripts of the AI for one message of the user. A script goes through three places: the sandbox runs its code, a worker thread
 * runs the ego-browser SDK, and main drives the pages behind the gate.
 */
export async function createScriptRunner({ files, bridge, gate, focusKeeper }: Deps) {
  const stateDir = await mkdtemp(join(tmpdir(), 'acedeck-ai-'));
  const worker = new Worker(await readFile(files.worker, 'utf8'), {
    eval: true, env: { EGO_BROWSER_STATE_DIR: stateDir, TEMP: tmpdir(), TMP: tmpdir(), TMPDIR: tmpdir() }, stdout: true, stderr: true
  });
  const post = (message: ToEgoWorker) => worker.postMessage(message);
  bridge.connect(json => post({ type: 'event', json }));

  let lastId = 0;
  let isWorkerGone = false;
  let images: string[] = [];
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  const ask = <T>(messageOf: (id: number) => ToEgoWorker): Promise<T> => new Promise<T>((resolve, reject) => {
    if (isWorkerGone) {
      reject(new Error(workerGone));
      return;
    }
    const id = ++lastId;
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
    post(messageOf(id));
  });
  const settle = (id: number, value: unknown, error?: string) => {
    const caller = waiting.get(id);
    waiting.delete(id);
    if (error === undefined) {
      caller?.resolve(value);
    } else {
      caller?.reject(new Error(error));
    }
  };

  const callBrowser = async (method: string, args: unknown[]): Promise<unknown> => {
    if (method !== 'evaluate') {
      return bridge.call(method, args);
    }
    const [targetId, source, isFunction, values] = args as [string | undefined, string, boolean, unknown[]];
    const page = bridge.pageById(targetId);
    if (!page) {
      throw new EgoBrowserError('There is no page', 'EGO_WEB_CONTENTS_UNAVAILABLE');
    }
    return gate.evaluate(page, source, isFunction, values);
  };
  worker.on('message', (message: FromEgoWorker) => {
    switch (message.type) {
      case 'browser':
        callBrowser(message.method, message.args).then(
          value => post({ type: 'answer', id: message.id, value }),
          (error: Error & { code?: string }) => {
            const answer: EgoError = { message: error.message, code: error.code };
            post({ type: 'answer', id: message.id, error: answer });
          }
        );
        break;
      case 'send':
        bridge.send(message.json);
        break;
      case 'called':
        if (message.image) {
          images.push(message.image);
        }
        settle(message.id, message.value, message.error);
        break;
      case 'roundEnded':
        settle(message.id, message.text);
        break;
    }
  });
  const fail = (why: string) => {
    waiting.forEach(({ reject }) => reject(new Error(why)));
    waiting.clear();
  };
  worker.on('error', (error: Error) => fail(error.message));
  worker.on('exit', () => {
    isWorkerGone = true;
    fail(workerGone);
  });

  /**
   * The folder has the names of page elements that the SDK wrote down. It is removed at once, because the app may be
   * quitting and cannot wait, and once more after the worker ended.
   */
  const closeWorker = async (): Promise<void> => {
    const ended = worker.terminate();
    try {
      rmSync(stateDir, { recursive: true, force: true });
    } catch (error) {
      console.warn('The folder of the AI could not be removed yet', error);
    }
    await ended;
    if (existsSync(stateDir)) {
      await rm(stateDir, { recursive: true, force: true }).catch(() => undefined);
    }
  };
  const sandbox = await createScriptSandbox({
    preload: files.sandboxPreload,
    onCall: (handle, method, args) => ask(id => ({ type: 'call', call: { id, handle, method, args } }))
  }).catch(async (error: unknown) => {
    await closeWorker();
    throw error;
  });

  return {
    /** Gives the SDK a tab as `p1`. */
    openSpace: async (guest: Electron.WebContents): Promise<AiPage> => {
      const page = await bridge.addPage(guest, undefined, true);
      await ask(id => ({ type: 'createSpace', id, name: spaceName }));
      return page;
    },
    /** False: it cannot run anything any more, or the user closed its pages. A new one is needed. */
    isUsable: (): boolean => bridge.pages().length > 0 && !isWorkerGone && sandbox.isAlive(),
    /** Ends when all that left the page is judged, so the AI hears of a refusal. */
    run: async (code: string): Promise<RunResult> => {
      images = [];
      post({ type: 'startRound' });
      const start = Date.now();
      const askedBefore = gate.askedMs();
      let isClockStopped = false;
      const timer = setInterval(() => {
        const waitsForUser = gate.isAsking() || focusKeeper.isWaiting();
        if (waitsForUser !== isClockStopped) {
          isClockStopped = waitsForUser;
          post({ type: 'clock', runs: !waitsForUser });
        }
        if (!gate.isAsking() && Date.now() - start - (gate.askedMs() - askedBefore) > scriptTimeoutMs) {
          sandbox.stop(`The script ran longer than ${scriptTimeoutMs / 1000} seconds and was stopped.`);
        }
      }, checkMs);
      try {
        const { output, error } = await sandbox.run(code);
        await gate.settled();
        const status = await ask<string>(id => ({ type: 'endRound', id, failed: error !== undefined })).catch(() => '');
        const text = [output, status.trim(), error && `Error: ${error}`, ...gate.takeNews().map(item => `Note: ${item}`)].filter(Boolean).join('\n');
        return { text: text || 'Done. The script printed nothing.', isError: error !== undefined, images };
      } finally {
        clearInterval(timer);
        post({ type: 'clock', runs: true });
      }
    },
    stop: (why: string): void => sandbox.stop(why),
    close: async (): Promise<void> => {
      sandbox.close();
      await closeWorker();
    }
  };
}
export type ScriptRunner = Awaited<ReturnType<typeof createScriptRunner>>;
