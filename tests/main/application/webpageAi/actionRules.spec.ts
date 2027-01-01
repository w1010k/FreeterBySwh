/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { classifyAction, decideOutgoing } from '@/application/webpageAi/actionRules';
import { classifyOutgoing, Outgoing } from '@/application/webpageAi/outgoingRules';
import { fixtureElementFacts } from '@tests/application/webpageAi/fixtures/elementFacts';

const click = (facts: Parameters<typeof fixtureElementFacts>[0]) => classifyAction({ kind: 'click' }, fixtureElementFacts(facts)).cls;
const form = { method: 'post', action: '', search: false, fields: [] };

describe('classifyAction()', () => {
  it.each(['보내기', '메시지 보내기', '삭제', '결제하기', '승인', '저장', '로그아웃', 'Send', 'Delete message', 'Place order'])('asks before pressing “%s”', text => {
    expect(click({ text })).toBe('ask');
  });

  it.each([
    ['a link to a page', { link: true, href: 'https://app.test/orders/3', sameOrigin: true, text: '주문 3' }],
    ['a tab', { role: 'tab', text: '파일' }],
    ['an entry of the navigation', { tag: 'a', inNav: true, text: '# 디자인' }],
    ['a menu opener that is named after an action', { expander: true, text: '삭제' }],
  ])('moves with %s', (_, facts) => {
    expect(click(facts)).toBe('move');
  });

  it('asks for an irreversible name in a side bar too', () => {
    expect(click({ tag: 'a', inNav: true, link: true, href: 'https://app.test/list#', text: '결제하기' })).toBe('ask');
  });

  it('asks for a link that does something when it is opened', () => {
    expect(click({ link: true, href: 'https://app.test/delete?id=3', sameOrigin: true, text: '3번' })).toBe('ask');
    expect(click({ link: true, href: 'https://app.test/m?token=abc', sameOrigin: true, text: '메일 확인' })).toBe('ask');
    expect(click({ link: true, href: 'mailto:a@b.test', text: '연락' })).toBe('ask');
  });

  it('cannot tell what a button without a name does, and suspects it', () => {
    expect(classifyAction({ kind: 'click' }, fixtureElementFacts())).toMatchObject({ cls: 'unknown', suspect: true });
  });

  it('leaves passwords and files to the user', () => {
    expect(classifyAction({ kind: 'fill' }, fixtureElementFacts({ secret: true, editable: true })).cls).toBe('refuse');
    expect(click({ file: true })).toBe('refuse');
  });

  it('asks before Enter in a field, except in a search field', () => {
    const enter = (facts: Parameters<typeof fixtureElementFacts>[0]) => classifyAction({ kind: 'press', key: 'Enter' }, fixtureElementFacts(facts)).cls;
    expect(enter({ editable: true })).toBe('ask');
    expect(enter({ editable: true, searchBox: true })).toBe('move');
  });

  it('does not take a list, a date or a slider for typing: the page may save it at once', () => {
    const date = fixtureElementFacts({ tag: 'input', picks: true, editable: true });
    expect(classifyAction({ kind: 'fill' }, date)).toMatchObject({ cls: 'unknown', suspect: false });
    expect(classifyAction({ kind: 'press', key: 'ArrowDown' }, fixtureElementFacts({ tag: 'select', picks: true })).cls).toBe('unknown');
    expect(classifyAction({ kind: 'press', key: 'Tab' }, date).cls).toBe('typing');
    expect(classifyAction({ kind: 'fill' }, fixtureElementFacts({ picks: true, secret: true })).cls).toBe('refuse');
  });

  it('takes Ctrl with a caret key as a move of the caret only in a text field', () => {
    const press = (key: string, facts: Parameters<typeof fixtureElementFacts>[0]) => classifyAction({ kind: 'press', key }, fixtureElementFacts(facts)).cls;
    expect(press('Control+End', { tag: 'textarea', editable: true })).toBe('typing');
    expect(press('Control+End', { tag: 'div' })).toBe('ask');
    expect(press('Control+ArrowUp', { tag: 'textarea', editable: true })).toBe('ask');
  });

  it('asks before a form is sent', () => {
    expect(click({ submit: true, form, text: '다음' })).toBe('ask');
  });

  it('never puts text of the page in its reason', () => {
    const text = '홍길동에게 보내기';
    const facts = [{ text }, { text, filledNear: true }, { text, link: true, href: 'https://app.test/send' }, { text, submit: true, form }];
    facts.forEach(fact => expect(classifyAction({ kind: 'click' }, fixtureElementFacts(fact)).why).not.toContain('홍길동'));
  });
});

describe('what may turn out harmless, or not', () => {
  it('waits for the screen after Enter in a document, and holds everything unclear until then', () => {
    const enter = (facts: Parameters<typeof fixtureElementFacts>[0]) => classifyAction({ kind: 'press', key: 'Enter' }, fixtureElementFacts({ editable: true, ...facts }));
    expect(enter({ isDocument: true })).toMatchObject({ cls: 'unknown', suspect: true, mayAddLine: true });
    expect(enter({}).cls).toBe('ask');
    expect(enter({ isDocument: true, searchBox: true }).cls).toBe('move');
  });

  it('trusts nothing that leaves after a drop, whatever was dragged', () => {
    expect(classifyAction({ kind: 'drop' }, fixtureElementFacts({ role: 'tab', text: '파일' }))).toMatchObject({ cls: 'unknown', suspect: true });
  });
});

describe('decideOutgoing()', () => {
  const out = (cls: Outgoing['cls'], names: string[] = []): Outgoing => ({ cls, names, key: '', why: '' });
  const move = classifyAction({ kind: 'click' }, fixtureElementFacts({ role: 'tab', text: '파일' }));
  const unknown = classifyAction({ kind: 'click' }, fixtureElementFacts({ text: '적용' }));
  const typing = classifyAction({ kind: 'fill' }, fixtureElementFacts({ editable: true }));

  it('lets reading through, and asks for a change or for text of the user, whatever was pressed', () => {
    expect([move, unknown].map(action => decideOutgoing(action, out('read'), 'ws', false))).toEqual(['release', 'release']);
    expect([move, unknown].map(action => decideOutgoing(action, out('write'), 'ws', false))).toEqual(['ask', 'ask']);
    expect([move, unknown].map(action => decideOutgoing(action, out('content'), 'ws', false))).toEqual(['ask', 'ask']);
  });

  it('lets a message of unknown meaning through only with a sure move, else looks at the screen', () => {
    expect(decideOutgoing(move, out('unknown'), 'ws', false)).toBe('release');
    expect(decideOutgoing(unknown, out('unknown'), 'ws', false)).toBe('look');
    expect(decideOutgoing({ ...unknown, suspect: true }, out('unknown'), 'ws', false)).toBe('ask');
  });

  describe('after a button, for a request named with “select”', () => {
    const decide = (text: string, path: string) => decideOutgoing(
      classifyAction({ kind: 'click' }, fixtureElementFacts({ tag: 'button', text })),
      classifyOutgoing({ channel: 'http', method: 'POST', url: `https://app.test${path}`, data: '' }, new Set(), []),
      'http',
      false
    );

    it.each(['조회', '회원 조회', '검색', '상세보기', '주문 내역', 'Search'])('lets “%s” look up a user, and nothing that may do something', text => {
      const paths = ['/user/selectUser.do', '/a/selectDelete.do', '/a/selectApprove.do', '/a/selectMemberMove.do', '/plans/3/select'];
      expect(paths.map(path => decide(text, path))).toEqual(['release', 'ask', 'look', 'look', 'look']);
    });

    it.each(['', '플랜 선택', '적용', '10개', '다음', 'Switch to Pro', 'View plan', 'Join waitlist', 'Add to list', '결제하고 보기', '선택 내역', 'Delete history'])('does not let “%s” choose something', text => {
      expect(['/user/selectUser.do', '/api/selectPlan'].map(path => decide(text, path))).not.toContain('release');
    });
  });

  it('does not ask while text is typed, except when it is sent', () => {
    expect(decideOutgoing(typing, out('content'), 'http', false)).toBe('release');
    expect(decideOutgoing(typing, out('write', ['message.send']), 'ws', false)).toBe('ask');
  });
});
