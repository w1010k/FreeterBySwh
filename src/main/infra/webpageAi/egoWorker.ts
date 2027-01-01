/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { addressRisk } from '@/application/webpageAi/linkRules';
import { EgoError, FromEgoWorker, offMethods, pageMethods, ScriptCall, spaceStarters, taskMethods, ToEgoWorker } from '@/infra/webpageAi/egoProtocol';
import { installPausableClock } from '@/infra/webpageAi/pausableClock';
import type { EgoPage, EgoTaskSpace } from '@ego-browser';
import { readFile, unlink } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';

/**
 * Runs the ego-browser SDK, one worker for each widget: the SDK keeps its state in the globals of the thread, like in the
 * process that ego lite starts for a script. The SDK reads `globalThis.ego` when it loads, so that comes first.
 */
const port = parentPort;
if (!port) {
  throw new Error('This is a worker');
}
const post = (message: FromEgoWorker) => port.postMessage(message);
const clock = installPausableClock();

type AnyFunction = (...args: unknown[]) => unknown;
interface BrowserPart extends Record<string, unknown> {
  onCDPMessage?: (json: string) => void;
  onSendCDPMessageError?: (message: string, code: string) => void;
}

let lastId = 0;
const answers = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

const browserMethods = [
  'getBrowserVersion', 'listProfiles', 'listTaskSpaces', 'createTaskSpace', 'setAgentTaskState', 'animationHighlightMouseToPosition', 'createTab', 'listTabs', 'snapshot'
];
const askBrowser = (method: string) => (...args: unknown[]) => new Promise((resolve, reject) => {
  const id = ++lastId;
  answers.set(id, { resolve, reject });
  post({ type: 'browser', id, method, args });
});
const ego: BrowserPart = {
  ...Object.fromEntries(browserMethods.map(method => [method, askBrowser(method)])),
  useTaskSpace: () => undefined,
  sendCDPMessage: (json: string) => post({ type: 'send', json }),
  onCDPMessage: undefined,
  onSendCDPMessageError: undefined
};
Object.assign(globalThis, { ego });
const sdk = import(/* webpackMode: "eager" */ '@ego-browser');

/** By number: a script never touches the objects themselves. Emptied for each script. */
const handles = new Map<number, EgoTaskSpace | EgoPage>();
const isTask = (value: object): value is EgoTaskSpace => 'newPage' in value && 'finish' in value;
const isPage = (value: object): value is EgoPage => 'snapshot' in value && 'click' in value;

/** What a script gets: plain values, and handles for a space or a page. */
function toScript(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(toScript);
  }
  if (typeof value !== 'object' || value === null) {
    return typeof value === 'function' ? undefined : value;
  }
  if (isTask(value) || isPage(value)) {
    const handle = handles.size + 1;
    handles.set(handle, value);
    const props = isTask(value)
      ? { spaceId: value.spaceId, name: value.name, ownership: value.ownership }
      : { label: value.label, spaceId: value.spaceId, openedBy: value.openedBy, targetId: value.targetId };
    return { handle, kind: isTask(value) ? 'task' : 'page', props };
  }
  if ('suggestedFilename' in value && typeof value.suggestedFilename === 'function') {
    return { download: true, suggestedFilename: value.suggestedFilename() };
  }
  return Object.fromEntries(Object.entries(value).filter(([key, item]) => key !== 'page' && typeof item !== 'function').map(([key, item]) => [key, toScript(item)]));
}

function fromScript(value: unknown): unknown {
  if (typeof value === 'object' && value !== null) {
    if ('source' in value) {
      throw new Error('Functions work only in page.evaluate() and page.waitForFunction() here.');
    }
    if ('handle' in value) {
      return handles.get(value.handle as number);
    }
  }
  return value;
}

const imageOf = async (path: string): Promise<string> => {
  const image = await readFile(path);
  await unlink(path);
  return image.toString('base64');
};

/** A GET can do something by itself as well, so its address is checked too. */
async function readOnlyFetch(page: Record<string, AnyFunction>, [address, options]: unknown[]): Promise<unknown> {
  const { method = 'GET' } = (options ?? {}) as { method?: unknown };
  if (!/^(GET|HEAD)$/i.test(String(method))) {
    throw new Error('page.fetch() is read-only here (GET). Use the page itself to change something.');
  }
  const here = new URL(String(await page.url()));
  const { origin, href } = new URL(String(address), here);
  if (origin !== here.origin) {
    throw new Error('page.fetch() reads only from the site the page is on.');
  }
  if (addressRisk(href, here.href)) {
    throw new Error('Opening this address may do something by itself. Use the page itself.');
  }
  return page.fetch(address, options);
}

const evaluateInPage = askBrowser('evaluate');

/** The gate runs the page code of a script, not the SDK: it has to be read-only. */
async function evaluate(page: EgoPage, code: unknown, args: unknown[]): Promise<unknown> {
  const functionSource = typeof code === 'object' && code !== null && 'source' in code ? String(code.source) : null;
  await (page as unknown as Record<string, AnyFunction>).url();
  return evaluateInPage(page.targetId, functionSource ?? String(code), functionSource !== null, args);
}

const defaultWaitMs = 10_000;
const defaultPollMs = 100;

async function waitForFunction(page: EgoPage, [code, argument, options]: unknown[]): Promise<true> {
  const { timeout = defaultWaitMs, polling = defaultPollMs } = (options ?? {}) as { timeout?: number; polling?: number };
  const end = Date.now() + timeout;
  for (;;) {
    if (await evaluate(page, code, [argument])) {
      return true;
    }
    if (Date.now() > end) {
      throw new Error(`page.waitForFunction timed out after ${timeout}ms`);
    }
    await new Promise(resolve => setTimeout(resolve, polling));
  }
}

async function runCall({ handle, method, args }: ScriptCall): Promise<{ value: unknown; image?: string }> {
  if (handle === 0) {
    if (!(spaceStarters as readonly string[]).includes(method)) {
      throw new Error(`${method} is not available here`);
    }
    const start = (await sdk)[method as typeof spaceStarters[number]] as AnyFunction;
    return { value: toScript(await start(...args)) };
  }
  const target = handles.get(handle);
  if (!target) {
    throw new Error('It belongs to an earlier script. Get it again from the task space.');
  }
  const allowed: readonly string[] = isTask(target) ? taskMethods : pageMethods;
  if (!allowed.includes(method)) {
    throw new Error(offMethods[method] ?? `${method} is not available here`);
  }
  const functions = target as unknown as Record<string, AnyFunction>;
  if (isPage(target)) {
    switch (method) {
      case 'evaluate':
        return { value: await evaluate(target, args[0], args.slice(1)) };
      case 'waitForFunction':
        return { value: await waitForFunction(target, args) };
      case 'fetch':
        return { value: toScript(await readOnlyFetch(functions, args)) };
      case 'screenshot': {
        const { path: _path, ...options } = (args[0] ?? {}) as Record<string, unknown>;
        return { value: 'The picture is attached.', image: await imageOf(String(await functions.screenshot(options))) };
      }
    }
  }
  const [part, inner] = method.split('.');
  const owner = inner ? target[part] as Record<string, AnyFunction> : functions;
  return { value: toScript(await owner[inner ?? part](...args.map(fromScript))) };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Collects the status lines that the SDK adds after a script. */
async function endRound(id: number, failed: boolean): Promise<void> {
  const { finalizeRoundStatus, flushSink } = await sdk;
  let text = '';
  await finalizeRoundStatus();
  flushSink({ write: chunk => { text += chunk; } }, failed);
  post({ type: 'roundEnded', id, text });
}

port.on('message', (message: ToEgoWorker) => {
  switch (message.type) {
    case 'event':
      ego.onCDPMessage?.(message.json);
      break;
    case 'sendError':
      ego.onSendCDPMessageError?.(message.message, message.code);
      break;
    case 'answer': {
      const { id, value, error } = message;
      const answer = answers.get(id);
      answers.delete(id);
      if (error) {
        const { message: text, code } = error as EgoError;
        answer?.reject(Object.assign(new Error(text), { error_code: code }));
      } else {
        answer?.resolve(value);
      }
      break;
    }
    case 'call': {
      const { id } = message.call;
      runCall(message.call).then(result => post({ type: 'called', id, ...result }), error => post({ type: 'called', id, error: messageOf(error) }));
      break;
    }
    case 'createSpace': {
      const { id, name } = message;
      sdk.then(({ createTaskSpace }) => createTaskSpace(name))
        .then(() => post({ type: 'called', id }), error => post({ type: 'called', id, error: messageOf(error) }));
      break;
    }
    case 'clock':
      if (message.runs) {
        clock.go();
      } else {
        clock.stop();
      }
      break;
    case 'startRound':
      handles.clear();
      sdk.then(({ resetSink }) => resetSink());
      break;
    case 'endRound':
      endRound(message.id, message.failed).catch(() => post({ type: 'roundEnded', id: message.id, text: '' }));
      break;
  }
});
