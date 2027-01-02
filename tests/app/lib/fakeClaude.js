/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Speaks the stream protocol of Claude Code, but does what the message says: it runs each ```js block with our `run` tool
 * and says each line that starts with `SAY:`. What it got and what came back goes to `FAKE_CLAUDE_LOG`, one JSON per line.
 */
const fs = require('node:fs');
const { createInterface } = require('node:readline');

const send = message => process.stdout.write(`${JSON.stringify(message)}\n`);
const log = entry => fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify({ pid: process.pid, ...entry })}\n`);
const waiting = new Map();
let lastId = 0;
let isStopped = false;

function callTool(name, args) {
  const id = ++lastId;
  return new Promise(resolve => {
    waiting.set(`c${id}`, resolve);
    const message = { jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } };
    send({ type: 'control_request', request_id: `c${id}`, request: { subtype: 'mcp_message', server_name: 'page', message } });
  });
}
const sayText = text => send({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

async function follow(text) {
  isStopped = false;
  log({ args: process.argv.slice(2), text });
  for (const part of text.split(/(```js\n[\s\S]*?```|^SAY:.*$)/m)) {
    const code = /^```js\n([\s\S]*?)```$/.exec(part)?.[1];
    if (code) {
      const { content, isError } = await callTool('run', { intent: /^\/\/ (.*)/.exec(code)?.[1] ?? 'Script', code });
      if (isStopped) {
        return;
      }
      const out = content.map(item => item.text ?? '(picture)').join('\n');
      log({ out, isError: !!isError });
      sayText(out || '(nothing)');
    } else if (part.startsWith('SAY:')) {
      sayText(part.slice(4).trim());
    }
  }
  send({ type: 'result', subtype: 'success', is_error: false, result: '' });
}

createInterface({ input: process.stdin }).on('line', line => {
  const message = JSON.parse(line);
  if (message.type === 'control_response') {
    const { request_id: id, response } = message.response;
    waiting.get(id)?.(response.mcp_response.result);
    waiting.delete(id);
  } else if (message.type === 'control_request' && message.request.subtype === 'interrupt') {
    isStopped = true;
    send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: {} } });
    send({ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'interrupted' });
  } else if (message.type === 'user') {
    follow(message.message.content);
  }
});
