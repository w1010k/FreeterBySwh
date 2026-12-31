/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { sandboxPage } from '@/infra/webpageAi/sandboxPage';
import { runInNewContext } from 'node:vm';

type Message = { type: string; id?: number; text?: string; error?: string; method?: string };

/** Runs a script in the source of the worker. `answers`: what main says to each function the script calls. */
async function run(code: string, answers: Record<string, unknown>): Promise<Message[]> {
  const source = JSON.parse(/const source = (".*");/.exec(sandboxPage)?.[1] ?? '""') as string;
  const said: Message[] = [];
  const self: { onmessage?: (event: { data: object }) => Promise<void>; postMessage: (message: Message) => void } = {
    postMessage: message => {
      said.push(message);
      if (message.type === 'call') {
        const value = answers[message.method ?? ''];
        setTimeout(() => self.onmessage?.({ data: { type: 'answer', id: message.id, ...(value instanceof Error ? { error: value.message } : { value }) } }), 5);
      }
    }
  };
  runInNewContext(source, { self });
  await self.onmessage?.({ data: { type: 'run', code } });
  return said.filter(({ type }) => type !== 'call');
}

describe('sandboxPage', () => {
  const answers = { useTaskSpace: { handle: 1, kind: 'task', props: {} }, page: { handle: 2, kind: 'page', props: {} }, url: 'https://a.test/', title: new Error('gone') };
  const start = 'const page = (await useTaskSpace("widget")).page("p1");';

  it('prints what a script forgot to await, in the order of the script', async () => {
    expect(await run(`${start} console.log("at", page.url()); console.log("next"); console.log(page.title());`, answers)).toEqual([
      { type: 'log', text: 'at https://a.test/' }, { type: 'log', text: 'next' }, { type: 'log', text: 'Error: gone' }, { type: 'done' }
    ]);
  });

  it('prints each thing as it was when it was printed', async () => {
    const said = await run(`${start} console.log(page.url()); const row = { sum: 1 }; console.log(row); row.sum = 2; console.log(row);`, answers);
    expect(said.map(({ text }) => text)).toEqual(['https://a.test/', '{"sum":1}', '{"sum":2}', undefined]);
  });

  it('says so inside of an object, and still prints before an error of the script', async () => {
    expect(await run(`${start} console.log({ url: page.url() }); console.log(page.url()); throw new Error("no");`, answers)).toEqual([
      { type: 'log', text: '{"url":"(not awaited: put await before it)"}' }, { type: 'log', text: 'https://a.test/' }, { type: 'done', error: 'no' }
    ]);
  });
});
