/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiPage } from '@/infra/webpageAi/aiPage';
import { captureSnapshot } from '@/infra/webpageAi/snapshot';

const node = (nodeId: string, role: string, name: string, more: object = {}) => (
  { nodeId, role: { value: role }, name: { value: name }, backendDOMNodeId: Number(nodeId), ...more }
);

function setup() {
  const nodes = [
    node('1', 'RootWebArea', 'Pay', { childIds: ['2', '3', '5', '6'] }),
    node('2', 'heading', 'Pay here', { childIds: ['7'] }),
    node('7', 'StaticText', 'Pay here'),
    node('3', 'textbox', 'Card number', { value: { value: '4111' }, childIds: ['4'], properties: [{ name: 'focusable', value: { value: true } }] }),
    node('4', 'StaticText', '4111'),
    node('5', 'textbox', 'Name', { value: { value: 'Kim' } }),
    node('6', 'link', 'Help', { properties: [{ name: 'url', value: { value: 'https://a.test/help' } }] })
  ];
  const sendCommand = jest.fn(async (method: string) => {
    switch (method) {
      case 'Page.getFrameTree': return { frameTree: { frame: { id: 'f' } } };
      case 'Accessibility.getFullAXTree': return { nodes };
      default: return {};
    }
  });
  const page = { guest: { debugger: { sendCommand }, getURL: () => 'https://a.test/pay' }, children: new Map() } as unknown as AiPage;
  return (isSecret: (id: number) => Promise<boolean>) => captureSnapshot(page, { scope: 'full_page' }, (_session, _frame, id) => isSecret(id));
}

describe('captureSnapshot()', () => {
  it('writes the page as lines, with refs for what can be acted on', async () => {
    const { content, refs } = await setup()(async () => false);
    expect(content.split('\n').map(line => line.replace(/ref=\d+/, 'ref=N'))).toEqual([
      expect.stringMatching(/^root/), '  heading "Pay here"',
      '  textbox "Card number" value="4111" [ref=N, loc=role:textbox[name="Card number"]]', '    text "4111"',
      '  textbox "Name" value="Kim" [ref=N, loc=role:textbox[name="Name"]]', '  link "Help" [ref=N, loc=href:/help, url=https://a.test/help]'
    ]);
    expect(refs.map(({ backendNodeId }) => backendNodeId)).toEqual([3, 5, 6]);
  });

  it('hides the value of a secret field, and of one it cannot read', async () => {
    const { content } = await setup()(async id => {
      if (id === 5) {
        throw new Error('gone');
      }
      return true;
    });
    expect(content).toContain('textbox "Card number" value="(hidden)"');
    expect(content).toContain('textbox "Name" value="(hidden)"');
    expect(content).not.toContain('4111');
  });
});
