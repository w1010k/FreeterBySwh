/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { countUnholdable, guardNatives } from '@/infra/webpageAi/nativeGuard';
import { runInNewContext } from 'node:vm';

const answers = (more: Record<string, unknown> = {}) => jest.fn(async (method: string, _params: Record<string, unknown> = {}) => (
  { 'Runtime.evaluate': { result: { type: 'function', objectId: 'f' } }, ...more }[method] ?? {}
) as never);

describe('guardNatives()', () => {
  it('sets a breakpoint on each function that sends, and lets the page keep its own breakpoints to itself', async () => {
    const send = answers();
    expect(await guardNatives(send, 'control')).toBe(true);
    expect(send).toHaveBeenCalledWith('Debugger.setBlackboxPatterns', { patterns: ['.*'] });
    const conditions = send.mock.calls.filter(([method]) => method === 'Debugger.setBreakpointOnFunctionCall').map(([, params]) => String(params?.condition));
    expect(conditions).toHaveLength(3);
    expect(conditions[0]).toContain("Symbol.for('control')");
  });

  it('says so when a function was not found, but not when the page has no such class', async () => {
    expect(await guardNatives(answers({ 'Runtime.evaluate': { result: { type: 'object', subtype: 'null' } } }), 'control')).toBe(false);
    expect(await guardNatives(answers({ 'Runtime.evaluate': { result: { type: 'undefined' } } }), 'control')).toBe(true);
  });

  it('stops the page only where the hook wants it', () => {
    let condition = '';
    const send = jest.fn(async (method: string, params: Record<string, unknown> = {}) => {
      condition = method === 'Debugger.setBreakpointOnFunctionCall' ? String(params.condition) : condition;
      return { result: { type: 'function', objectId: 'f' } } as never;
    });
    return guardNatives(send, 'control').then(() => {
      const stops = (self: string) => runInNewContext(`(function () { return ${condition}; }).call(${self})`);
      expect(stops('{}')).toBe(false);
      expect(stops("{ [Symbol.for('control')]: () => true }")).toBe(true);
      expect(stops("{ [Symbol.for('control')]: () => false }")).toBe(false);
    });
  });
});

describe('countUnholdable()', () => {
  it('counts the open connections that no hook can hold', async () => {
    const send = answers({ 'Runtime.queryObjects': { objects: { objectId: 'all' } }, 'Runtime.callFunctionOn': { result: { value: 1 } } });
    expect(await countUnholdable(send)).toBe(2);
    expect(await countUnholdable(answers({ 'Runtime.evaluate': { result: { type: 'undefined' } } }))).toBe(0);
  });
});
