/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CdpParams, CdpResult } from '@/infra/webpageAi/aiPage';

/** What `pageHook` wraps, as the engine made it: the page may have kept these functions from before the hook was there. */
const natives = [['WebSocket', 'send'], ['RTCDataChannel', 'send'], ['BroadcastChannel', 'postMessage']] as const;

/**
 * Finds the engine's own function. When the page (an error reporter, for example) put its own one in front, an empty frame has it
 * still: the functions of all frames of a page share one breakpoint. Undefined: there is no such class here. Null: not found.
 */
const nativeFunction = (className: string, method: string) => String.raw`(() => {
  const ofClass = owner => {
    for (let prototype = owner?.prototype; prototype; prototype = Object.getPrototypeOf(prototype)) {
      const found = Object.getOwnPropertyDescriptor(prototype, '${method}')?.value;
      if (typeof found === 'function' && /^function ${method}\(\) \{\s*\[native code\]\s*\}$/.test(Function.prototype.toString.call(found))) {
        return found;
      }
    }
    return null;
  };
  if (!globalThis.${className}) {
    return undefined;
  }
  const own = ofClass(${className});
  if (own || typeof document === 'undefined' || !document.documentElement) {
    return own;
  }
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  document.documentElement.append(frame);
  try {
    return ofClass(frame.contentWindow.${className});
  } finally {
    frame.remove();
  }
})()`;

/**
 * Runs right before a call of the engine's function, and sees its `this` and `arguments`. In a frame that is gone already the
 * debugger does not stop, so the hook has to decide at once.
 */
const capturedCondition = (control: string) => (
  `this!=null&&typeof this[Symbol.for('${control}')]==='function'`
  + `&&this[Symbol.for('${control}')](arguments,typeof document!=='undefined'&&document.defaultView===null)===true`
);

type Send = (method: string, params?: CdpParams) => Promise<CdpResult>;

/**
 * Sets breakpoints on the engine's functions in one page or worker. The scripts of the page are marked as not of interest, so its
 * own `debugger` statements do not stop it. Returns false when a function was not found: what leaves there cannot be held.
 */
export async function guardNatives(send: Send, control: string): Promise<boolean> {
  await send('Debugger.enable');
  await send('Debugger.setBlackboxPatterns', { patterns: ['.*'] });
  let isGuarded = true;
  for (const [className, method] of natives) {
    const { result } = await send('Runtime.evaluate', { expression: nativeFunction(className, method) });
    if (result.objectId) {
      await send('Debugger.setBreakpointOnFunctionCall', { objectId: result.objectId, condition: capturedCondition(control) })
        .catch((error: Error) => { isGuarded &&= /already exists/.test(error.message); });
    } else if (result.type !== 'undefined') {
      isGuarded = false;
    }
  }
  return isGuarded;
}

/** Counts the open connections of a kind that cannot be held at all. */
export async function countUnholdable(send: Send): Promise<number> {
  let count = 0;
  for (const className of ['WebTransport', 'WebSocketStream']) {
    const { result } = await send('Runtime.evaluate', { expression: `globalThis.${className}?.prototype` });
    if (result.objectId) {
      const { objects } = await send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
      const { result: length } = await send('Runtime.callFunctionOn', {
        objectId: objects.objectId, functionDeclaration: 'function () { return this.length; }', returnByValue: true
      });
      count += length.value;
    }
  }
  return count;
}
