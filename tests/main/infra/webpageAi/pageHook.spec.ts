/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { answerHookExpression, armHookExpression, dropHookExpression, HookNews, pageHook, removeHookExpression } from '@/infra/webpageAi/pageHook';
import { createContext, runInContext } from 'node:vm';

function setup(send = 'send(data) { reach(data); }') {
  const news: HookNews[] = [];
  const reached: string[] = [];
  const page = createContext({ btoa, reach: (text: string) => reached.push(text), WebTransport: class {} });
  runInContext(`globalThis.WebSocket = class { readyState = 1; url = 'wss://a.test/ws'; ${send} close() { reach('closed'); this.readyState = 3; } };
    globalThis.before = [WebSocket.prototype.send, WebSocket.prototype.close, WebTransport];`, page);
  const putIn = () => {
    Object.assign(page, { tell: (json: string) => news.push(JSON.parse(json)) });
    runInContext(pageHook('tell', 'control'), page);
  };
  putIn();
  return { news, reached, putIn, run: (code: string) => runInContext(code, page) };
}

describe('pageHook()', () => {
  it('holds what a socket sends until the gate lets it go', () => {
    const { news, reached, run } = setup();
    run('s = new WebSocket(); s.send("hello")');
    expect(news).toEqual([{ id: 1, channel: 'ws', url: 'wss://a.test/ws', text: 'hello' }]);
    expect(reached).toEqual([]);
    run(answerHookExpression('control', 1, true));
    expect(reached).toEqual(['hello']);
  });

  it('drops what is refused', () => {
    const { reached, run } = setup();
    run('new WebSocket().send("delete")');
    run(answerHookExpression('control', 1, false));
    expect(reached).toEqual([]);
  });

  it('closes a socket only after what was sent before', () => {
    const { reached, run } = setup();
    run('s = new WebSocket(); s.send("last"); s.close()');
    expect(reached).toEqual([]);
    run(answerHookExpression('control', 1, true));
    expect(reached).toEqual(['last', 'closed']);
  });

  it('leaves no way around: neither the function to tell, nor the original send, nor a transport it cannot hold', () => {
    const { news, run } = setup();
    expect(run('typeof tell + typeof WebTransport')).toBe('undefinedundefined');
    run('WebSocket.prototype.send.call(new WebSocket(), "x")');
    expect(news).toHaveLength(1);
  });

  it('puts everything back when the AI is done, and lets go what waits', () => {
    const { news, reached, run } = setup();
    run('s = new WebSocket(); s.send("a")');
    run(removeHookExpression('control'));
    run('s.send("b")');
    expect(reached).toEqual(['a', 'b']);
    expect(news).toHaveLength(1);
    expect(run('typeof control + Object.getOwnPropertySymbols(WebSocket.prototype).length')).toBe('undefined0');
    expect(run('before[0] === WebSocket.prototype.send && before[1] === WebSocket.prototype.close && before[2] === WebTransport')).toBe(true);
  });

  it('leaves what the page itself put in the place of a function', () => {
    const { reached, run } = setup();
    run('own = function () { reach("own"); }; WebSocket.prototype.send = own');
    run(removeHookExpression('control'));
    run('new WebSocket().send("a")');
    expect(reached).toEqual(['own']);
  });

  it('is there once, also when it is put in again', () => {
    const { reached, run, putIn } = setup();
    putIn();
    expect(run('typeof tell')).toBe('undefined');
    run('new WebSocket().send("a")');
    run(answerHookExpression('control', 1, true));
    expect(reached).toEqual(['a']);
  });

  describe('for a function the page kept from before', () => {
    const call = (cutOff: boolean) => `s[Symbol.for('control')](['pay'], ${cutOff})`;

    it('tells of the call, stops the page for it, and closes the channel when it may not go', () => {
      const { news, reached, run } = setup();
      run('s = new WebSocket()');
      expect(run(call(false))).toBe(true);
      expect(news).toEqual([{ captured: 1, channel: 'ws', url: 'wss://a.test/ws', text: 'pay', isStopped: false }]);
      run(dropHookExpression('control', 1));
      expect(reached).toEqual(['closed']);
    });

    it('closes the channel at once, also while another message waits', () => {
      const { reached, run } = setup();
      run('s = new WebSocket(); s.send("waits")');
      run(call(false));
      run(dropHookExpression('control', 2));
      expect(reached).toEqual(['closed']);
    });

    it('cuts the call off itself where nothing can stop it, but only after an action', () => {
      const { news, reached, run } = setup();
      run('s = new WebSocket()');
      expect(run(call(true))).toBe(false);
      expect(news).toEqual([]);
      run(armHookExpression('control'));
      run(call(true));
      expect(reached).toEqual(['closed']);
      expect(news).toEqual([expect.objectContaining({ captured: 1, isStopped: true })]);
    });

    it('does not see its own calls', () => {
      const { news, run } = setup('send(data) { this[Symbol.for("control")]?.([data], false); reach(data); }');
      run('s = new WebSocket(); s.send("a")');
      run(answerHookExpression('control', 1, true));
      expect(news).toHaveLength(1);
    });
  });
});
