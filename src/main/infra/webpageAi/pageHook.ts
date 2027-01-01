/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** What the hook tells the gate. */
export type HookNews =
  /** A message that waits. The gate answers with `id`. */
  | { id: number; channel: 'ws' | 'bc'; url: string; text?: string; bytes?: string }
  /**
   * The page calls the engine's own function, which it kept from before. The call goes on at once: the page stands still in a
   * breakpoint until the gate says so, or `isStopped`, the channel is closed already.
   */
  | { captured: number; channel: 'ws' | 'bc'; url: string; text?: string; bytes?: string; isStopped: boolean };

const maxTextLength = 200_000;
const maxBinaryLength = 65_536;

const command = (control: string, name: string, ...values: unknown[]) => (
  `globalThis['${control}']?.(${[name, ...values].map(value => JSON.stringify(value)).join()})`
);
export const answerHookExpression = (control: string, id: number, ok: boolean) => command(control, 'answer', id, ok);
/** The AI did something on the page: from now on a call that no breakpoint can stop is cut off. */
export const armHookExpression = (control: string) => command(control, 'arm');
/** Closes the channel of a captured call, so the call sends nothing. */
export const dropHookExpression = (control: string, id: number) => command(control, 'drop', id);
/**
 * Puts everything back as it was. What was not judged yet may go: nothing of the AI waits any more by then. Has to come
 * before the debugger is detached, or what is held never leaves.
 */
export const removeHookExpression = (control: string) => command(control, 'remove');

/**
 * Runs in the world of a page or worker, before its scripts or while they run already. It wraps the ways out that `webRequest`
 * does not see, tells the gate through the function named `tell`, and sends only when the gate says so through the function
 * named `control`. `capturedCondition` calls it for the engine's own functions. The page never sees `tell`: it is
 * deleted first. A socket closes only after what is held was judged, and is cut off with the engine's own `close`,
 * because the wrapped one would wait for that. `WebTransport` and `WebSocketStream` cannot be held, so the page does
 * not have them meanwhile.
 */
export const pageHook = (tell: string, control: string) => String.raw`(() => {
  if (globalThis['${control}']) {
    delete globalThis['${tell}'];
    return;
  }
  const send = globalThis['${tell}'];
  if (typeof send !== 'function') {
    return;
  }
  delete globalThis['${tell}'];
  const { stringify } = JSON;
  const { apply } = Reflect;
  const Bytes = Uint8Array;
  const waiting = new Map();
  const undo = [];
  const captured = new Map();
  let isOpen = false;
  let isArmed = false;
  let passing = 0;
  let lastId = 0;
  const base64 = bytes => {
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return btoa(text);
  };
  const contentOf = data => {
    if (typeof data === 'string') {
      return { text: data.slice(0, ${maxTextLength}) };
    }
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      const bytes = data instanceof ArrayBuffer ? new Bytes(data) : new Bytes(data.buffer, data.byteOffset, data.byteLength);
      return { bytes: base64(bytes.slice(0, ${maxBinaryLength})) };
    }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      return { bytes: '' };
    }
    try {
      return { text: stringify(data) ?? String(data) };
    } catch {
      return { bytes: '' };
    }
  };
  const pass = (original, self, args) => {
    passing++;
    try {
      return apply(original, self, args);
    } finally {
      passing--;
    }
  };
  const hold = (channel, url, data, decide) => {
    if (isOpen) {
      decide(true);
      return;
    }
    const id = ++lastId;
    waiting.set(id, decide);
    send(stringify({ id, channel, url: String(url || ''), ...contentOf(data) }));
  };
  const copy = data => {
    if (data instanceof ArrayBuffer) {
      return data.slice(0);
    }
    return ArrayBuffer.isView(data) ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data;
  };
  const replace = (target, name, value) => {
    const before = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: before ? before.enumerable : false });
    undo.push(() => {
      if (Object.getOwnPropertyDescriptor(target, name)?.value === value) {
        if (before) {
          Object.defineProperty(target, name, before);
        } else {
          delete target[name];
        }
      }
    });
  };

  const held = Symbol();
  const closing = Symbol();
  const seenBy = Symbol.for('${control}');
  const classes = [
    ['WebSocket', 'send', 'ws', socket => socket.url],
    ['RTCDataChannel', 'send', 'ws', channel => 'rtc:' + channel.label],
    ['BroadcastChannel', 'postMessage', 'bc', channel => 'bc:' + channel.name],
    ['ServiceWorker', 'postMessage', 'bc', () => 'sw']
  ];
  const isClosed = (channel, target) => channel === 'ws' && (typeof target.readyState === 'number' ? target.readyState !== 1 : target.readyState !== 'open');
  for (const [className, method, channel, urlOf] of classes) {
    const prototype = globalThis[className]?.prototype;
    const original = prototype?.[method];
    const close = prototype?.close;
    if (!original) {
      continue;
    }
    const wrapped = {
      [method](...args) {
        const isGone = typeof document !== 'undefined' && document.defaultView === null;
        if (isGone) {
          this[seenBy]?.(args, true);
        }
        if (isOpen || isGone || isClosed(channel, this)) {
          return apply(original, this, args);
        }
        const later = [copy(args[0]), ...args.slice(1)];
        this[held] = (this[held] || 0) + 1;
        hold(channel, urlOf(this), args[0], ok => {
          this[held]--;
          if (ok) {
            try {
              pass(original, this, later);
            } catch {
            }
          }
          if (!this[held] && this[closing]) {
            const close = this[closing];
            this[closing] = null;
            close();
          }
        });
      }
    }[method];
    replace(prototype, method, wrapped);

    let native = prototype;
    for (let next = native; next && next !== Object.prototype; next = Object.getPrototypeOf(next)) {
      native = Object.getOwnPropertyDescriptor(next, method) ? next : native;
    }
    replace(native, seenBy, function (args, isCutOff) {
      if (passing || isOpen || isClosed(channel, this) || (isCutOff && !isArmed)) {
        return false;
      }
      const id = ++lastId;
      const cutOff = () => close && apply(close, this, []);
      const isStopped = isCutOff && !!close;
      if (isStopped) {
        cutOff();
      } else {
        captured.clear();
        captured.set(id, cutOff);
      }
      send(stringify({ captured: id, channel, url: String(urlOf(this) || ''), ...contentOf(args[0]), isStopped }));
      return !isStopped;
    });
  }
  if (globalThis.WebSocket) {
    const { close } = WebSocket.prototype;
    replace(WebSocket.prototype, 'close', function (...args) {
      if (this[held]) {
        this[closing] = () => apply(close, this, args);
        return undefined;
      }
      return apply(close, this, args);
    });
  }
  for (const name of ['WebTransport', 'WebSocketStream']) {
    if (globalThis[name]) {
      replace(globalThis, name, undefined);
    }
  }

  const answer = (id, ok) => {
    const decide = waiting.get(id);
    waiting.delete(id);
    decide?.(ok);
  };
  Object.defineProperty(globalThis, '${control}', {
    configurable: true,
    value: (name, first, second) => {
      switch (name) {
        case 'answer':
          answer(first, second);
          break;
        case 'arm':
          isArmed = true;
          break;
        case 'drop':
          captured.get(first)?.();
          captured.clear();
          break;
        case 'remove':
          isOpen = true;
          [...waiting.keys()].forEach(id => answer(id, true));
          undo.reverse().forEach(restore => restore());
          delete globalThis['${control}'];
          break;
      }
    }
  });
})()`;
