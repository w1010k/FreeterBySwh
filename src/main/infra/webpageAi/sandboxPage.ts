/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { offMethods, pageMethods, spaceStarters, taskMethods } from '@/infra/webpageAi/egoProtocol';

/** The sandbox page → main. */
export type FromSandbox =
  | { type: 'log'; text: string }
  | { type: 'call'; id: number; handle: number; method: string; args: unknown[] }
  | { type: 'done'; error?: string };

/** Main → the sandbox page. */
export type ToSandbox =
  | { type: 'run'; code: string }
  | { type: 'answer'; id: number; value?: unknown; error?: string }
  | { type: 'kill' };

/**
 * The worker that runs one script. It has nothing but `console` and functions that send a message to main.
 * `console.log` of a promise prints its value when it is there, in order: without that the AI saw only `{}` for a page
 * address it forgot to await, in 31 of 90 scripts. Other values are printed as they are at that moment.
 */
const workerSource = String.raw`(() => {
  const post = self.postMessage.bind(self);
  const waiting = new Map();
  let lastId = 0;
  const off = ${JSON.stringify(offMethods)};
  const methods = { task: ${JSON.stringify(taskMethods)}, page: ${JSON.stringify(pageMethods)} };
  const toMain = value => {
    if (typeof value === 'function') {
      return { source: Function.prototype.toString.call(value) };
    }
    return value && value.handle !== undefined ? { handle: value.handle } : value;
  };
  const call = (handle, method, args) => new Promise((resolve, reject) => {
    const id = ++lastId;
    waiting.set(id, { resolve, reject });
    post({ type: 'call', id, handle, method, args: args.map(toMain) });
  });
  const put = (target, name, value) => {
    const [part, inner] = name.split('.');
    if (inner) {
      (target[part] ||= {})[inner] = value;
    } else {
      target[part] = value;
    }
  };
  const fill = (target, kind, run) => {
    for (const name of methods[kind]) {
      put(target, name, (...args) => run(name, args));
    }
    for (const name in off) {
      put(target, name, () => { throw new Error(off[name]); });
    }
    return target;
  };
  const wrap = value => {
    if (Array.isArray(value)) {
      return value.map(wrap);
    }
    if (!value || value.handle === undefined) {
      return value;
    }
    const { handle, kind, props } = value;
    const target = fill({ handle, ...props }, kind, (name, args) => call(handle, name, args));
    if (kind === 'task') {
      target.page = label => {
        let page = null;
        return fill({ label }, 'page', async (name, args) => {
          page ||= call(handle, 'page', [label]);
          return call((await page).handle, name, args);
        });
      };
    }
    return target;
  };
  const show = value => {
    if (typeof value === 'string') {
      return value;
    }
    try {
      return JSON.stringify(value, (key, item) => (
        typeof item === 'function' ? undefined : item instanceof Promise ? '(not awaited: put await before it)' : item
      )) ?? String(value);
    } catch {
      return String(value);
    }
  };
  const print = texts => post({ type: 'log', text: texts.join(' ') });
  let printing = null;
  const log = (...args) => {
    if (!printing && !args.some(arg => arg instanceof Promise)) {
      print(args.map(show));
      return;
    }
    const values = Promise.all(args.map(arg => (arg instanceof Promise ? arg.then(show, error => 'Error: ' + ((error && error.message) || error)) : show(arg))));
    const own = Promise.all([values, printing]).then(([ready]) => {
      print(ready);
      printing = printing === own ? null : printing;
    });
    printing = own;
  };
  const given = { console: { log, info: log, warn: log, error: log, debug: log } };
  for (const name of ${JSON.stringify(spaceStarters)}) {
    given[name] = (...args) => call(0, name, args);
  }
  self.onmessage = async ({ data }) => {
    if (data.type === 'answer') {
      const answer = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error === undefined) {
        answer?.resolve(wrap(data.value));
      } else {
        answer?.reject(new Error(data.error));
      }
      return;
    }
    try {
      const AsyncFunction = (async () => {}).constructor;
      await new AsyncFunction(...Object.keys(given), '"use strict";\n' + data.code)(...Object.values(given));
      await printing;
      post({ type: 'done' });
    } catch (error) {
      await printing;
      post({ type: 'done', error: String((error && error.message) || error) });
    }
  };
})();`;

/**
 * The page that holds the worker. `sandbox` comes from its preload. The preload (`aiSandbox.ts`) opens only these
 * messages, and no API of the app. Each script gets a new worker, so an endless loop can be ended.
 */
export const sandboxPage = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:">
<script>
  const source = ${JSON.stringify(workerSource).replace(/</g, '\\u003c')};
  let worker = null;
  const end = () => { worker?.terminate(); worker = null; };
  sandbox.onMessage(message => {
    if (message.type === 'answer') { worker?.postMessage(message); return; }
    end();
    if (message.type === 'run') {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = event => sandbox.send(event.data);
      worker.onerror = event => sandbox.send({ type: 'done', error: event.message });
      worker.postMessage(message);
    }
  });
</script>`;
