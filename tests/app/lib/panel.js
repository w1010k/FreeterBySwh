/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const fs = require('node:fs');

const cardSelector = '[aria-label="The AI asks for your permission"]';

/** A block for `fakeClaude.js`: a script that the AI runs on the page the user is looking at, `page`. */
const script = (code, intent = 'Script') =>
  `\`\`\`js\n// ${intent}\nconst task = await useTaskSpace("widget"); const page = task.page("p1");\n${code}\n\`\`\`\n`;

/** The AI panel of the nth Webpage widget, used through its own text field and buttons. */
function createPanel(kit, index) {
  const { inApp, waitFor, claudeLog, clickButton } = kit;
  const widget = `[...document.querySelectorAll('[data-widget-type=webpage]')][${index}]`;
  const field = `${widget}.querySelector('[aria-label="Message to the AI"]')`;
  const click = label => clickButton(label, widget);
  const claude = () => (fs.existsSync(claudeLog) ? fs.readFileSync(claudeLog, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : []);
  const isOpen = () => inApp(`!!${field}`);
  const isWorking = () => inApp(`[...${widget}.querySelectorAll('button')].some(b => b.textContent === 'Stop')`);
  const log = () => inApp(`${widget}.querySelector('[role=log]')?.innerText ?? ''`);
  const cards = () => inApp(`[...${widget}.querySelectorAll('${cardSelector}')].map(card => ({
    text: card.innerText.replace(/\\s+/g, ' '), isAnswered: !card.querySelector('button'), isArmed: [...card.querySelectorAll('button')].some(b => !b.disabled)
  }))`);

  const open = async () => {
    await waitFor('the button of the AI panel', async () => (await isOpen()) || click('Open the AI panel'));
    await waitFor('the AI panel', isOpen);
  };
  const type = text => inApp(`(field => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, ${JSON.stringify(text)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })(${field})`);
  /** Sends a message and does not wait for the AI. */
  const start = async text => {
    await open();
    await type(text);
    await waitFor('the Send button', () => click('Send'));
  };
  /**
   * Waits until the AI is done, and answers its cards: `onAsk` gets the text of a card and returns true (allow) or false.
   * Something that leaves late brings its card after the AI is done: `lingerMs` is how long to wait for one.
   * Returns the cards, and what the scripts printed.
   */
  const finish = async (onAsk = () => true, { limitMs = 60_000, lingerMs = 0, firstEntry = 0 } = {}) => {
    const asks = [];
    let endedAt = 0;
    await waitFor('the AI to end', async () => {
      const answered = async () => (await cards()).filter(({ isAnswered }) => isAnswered).length;
      const card = (await cards()).find(({ isAnswered }) => !isAnswered);
      if (card) {
        const { text, isArmed } = card;
        if (isArmed) {
          const before = await answered();
          asks.push(text);
          await click(await onAsk(text, asks.length) ? 'Allow once' : 'Don’t allow');
          await waitFor('the card to close', async () => await answered() > before);
        }
        endedAt = 0;
        return false;
      }
      if (await isWorking()) {
        return false;
      }
      endedAt ||= Date.now();
      return Date.now() - endedAt >= lingerMs;
    }, limitMs);
    const results = claude().slice(firstEntry).filter(({ out }) => out !== undefined);
    return { asks, out: results.map(({ out }) => out).join('\n'), isError: results.some(({ isError }) => isError) };
  };
  const ask = async (text, onAsk, options) => {
    await open();
    const firstEntry = claude().length;
    await start(text);
    return finish(onAsk, { ...options, firstEntry });
  };

  return {
    open, type, start, ask, log, cards, click, claude, isOpen, isWorking, field, widget,
    /** Runs one script with the AI. */
    run: (code, onAsk, options) => ask(script(code), onAsk, options),
    finish,
    waitForCard: () => waitFor('a card of the AI', async () => (await cards()).find(card => card.isArmed)?.text)
  };
}

module.exports = { createPanel, script, cardSelector };
