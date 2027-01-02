/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const fs = require('node:fs');
const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

const isRunning = pid => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

const inbox = `<title>Inbox</title><h1>Received mail</h1><a href="/next">Next page</a>
<form onsubmit="event.preventDefault(); fetch('/send', { method: 'POST', body: JSON.stringify({ to: to.value, text: text.value }) }).then(() => out.textContent = 'It is sent')">
  <label for=to>To</label><input id=to><label for=text>Text</label><textarea id=text></textarea><button>Send</button>
</form>
<input id=chat aria-label=Chat onkeydown="if (event.key === 'Enter') { add(value); W.send(JSON.stringify({ type: 'message.send', text: value })); value = '' }">
<button id=tidy onclick="add('archived'); W.send(JSON.stringify({ type: 'item.archive', id: 3 }))">Tidy up</button>
<ul id=list></ul><p id=out></p>
<script>const add = text => list.append(Object.assign(document.createElement('li'), { textContent: text })); const W = new WebSocket('ws://' + location.host + '/ws')</script>`;

const work = {
  keeps: 'the AI panel as a whole: it reads and moves without a question, and nothing is sent without the user',
  limit: 90,
  seed: ({ seed }) => {
    work.site = serve({ '/': inbox, '/next': '<title>Next</title><h1>The next page</h1>' });
    seed([{ type: 'webpage', name: 'Mail', settings: { url: `${work.site.base}/`, urlName: 'Mail' } }]);
  },
  run: async ({ check, panel, tab, tabs, sleep, waitFor }) => {
    const { base, received } = work.site;
    const ai = panel();
    await tab('/');

    let result = await ai.ask(script('console.log(await page.title()); console.log(await page.snapshot())', 'Read the mail'));
    check('reading: no question', !result.asks.length && /Received mail/.test(result.out), result.out);
    check('the panel tells what it does', /Read the mail/.test(await ai.log()));
    check('the AI works in the tab of the user, not in a new one', tabs().length === 1);

    result = await ai.run(`await page.goto("${base}/next"); console.log("at", await page.title())`);
    check('moving: no question', !result.asks.length && /at Next/.test(result.out), result.out);

    const fill = `await page.goto("${base}/"); await page.fill("#to", "hana@example.com"); await page.fill("#text", "We meet at three"); await page.click('text="Send"');`;
    result = await ai.run(`${fill} await page.waitForSelector("text=It is sent", { timeout: 5000 }); console.log("done")`, () => true);
    check('sending, allowed: one question with what will be sent', result.asks.length === 1 && /hana@example\.com/.test(result.asks[0]) && /We meet at three/.test(result.asks[0]), result.asks);
    check('sending, allowed: it leaves once, as it is on the card', received.length === 1 && received[0].includes('We meet at three'), received);

    received.length = 0;
    result = await ai.ask(script(fill) + script('await page.press("#to", "Enter")', 'Another way'), () => false);
    await sleep(500);
    check('sending, refused: nothing leaves, and another way is closed too', !received.length && result.asks.length === 1 && result.isError, [received, result.asks, result.out]);

    result = await ai.run(`await page.goto("${base}/"); await page.click("#tidy")`, () => false);
    await sleep(500);
    check('a WebSocket message, refused: it does not leave', !received.length && result.asks.length === 1 && /item\.archive/.test(result.asks[0]), [received, result.asks]);
    check('the panel tells that the page may still show it', /It was not sent/.test(await ai.log()));

    result = await ai.run('await page.fill("#chat", "hello"); await page.press("#chat", "Enter")', () => true);
    await waitFor('the chat message', () => received.some(line => /message\.send.*hello/.test(line)));
    check('a WebSocket message, allowed: it leaves once', received.length === 1 && result.asks.length === 1, [received, result.asks]);

    const pids = () => new Set(ai.claude().map(({ pid }) => pid)).size;
    const { args } = ai.claude()[0];
    check('one conversation is one Claude Code', pids() === 1);
    check('Claude Code gets no tool but ours, and keeps no session', args[args.indexOf('--tools') + 1] === ''
      && ['--strict-mcp-config', '--no-session-persistence'].every(arg => args.includes(arg)), args.slice(0, 12));
    await ai.click('New chat');
    await waitFor('an empty panel', async () => !/Read the mail/.test(await ai.log()));
    await ai.ask('SAY: A new start');
    check('a new chat is a new Claude Code that knows nothing of the last one', pids() === 2 && !/Read the mail/.test(ai.claude().at(-1).text));
  }
};

const quit = {
  keeps: 'the temp folder clean: Claude Code and the folders of the AI go away with the app',
  limit: 60,
  seed: ({ seed }) => {
    quit.site = serve({ '/': '<title>Page</title><button>Button</button>' });
    seed([{ type: 'webpage', settings: { url: `${quit.site.base}/` } }]);
  },
  run: async ({ panel, tab, quit: quitApp }) => {
    await tab('/');
    await panel().run('console.log(await page.snapshot())');
    await quitApp();
  },
  after: ({ check, tempDir, claudeLog }) => {
    const left = fs.readdirSync(tempDir).filter(name => name.startsWith('acedeck-'));
    check('no folder of ours is left', !left.length, left);
    const [{ pid, out }] = fs.readFileSync(claudeLog, 'utf8').split('\n').slice(1).map(line => JSON.parse(line || '{}'));
    check('the AI did work', /Button/.test(out), out);
    check('Claude Code ended', !isRunning(pid), pid);
  }
};

module.exports = { 'ai-work': work, 'ai-quit': quit };
