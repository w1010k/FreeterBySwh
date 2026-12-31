/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { classifyOutgoing, getDoesSomething, OutgoingMessage, senseOf } from '@/application/webpageAi/outgoingRules';

const ws = (data: unknown): OutgoingMessage => ({ channel: 'ws', url: '', data: typeof data === 'string' ? data : JSON.stringify(data) });
const http = (method: string, path: string, body: unknown = ''): OutgoingMessage => ({
  channel: 'http', method, url: 'https://app.test' + path, data: typeof body === 'string' ? body : JSON.stringify(body)
});
const classOf = (m: OutgoingMessage, typed: string[] = [], known = new Set<string>()) => classifyOutgoing(m, known, typed).cls;

describe('classifyOutgoing()', () => {
  it('knows the hosts that only count visits, but still sees typed text in what goes there', () => {
    const send = (url: string, typed: string[] = [], data = '') => classifyOutgoing({ channel: 'http', method: 'POST', url, data }, new Set(), typed).cls;
    expect(['https://nlog.naver.com/event', 'https://nlog.naver.com/n', 'https://wcs.naver.com/m'].map(url => send(url))).toEqual(['read', 'read', 'read']);
    expect(send('https://nlog.naver.com/n', ['my secret text'], 'my secret text')).toBe('content');
    expect(['https://mail.naver.com/n', 'https://nlog.naver.com.evil.test/n', 'https://xnlog.naver.com/n'].map(url => send(url))).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it.each([
    [http('POST', '/api/conversations.history', { limit: 50 }), 'read'],
    [http('POST', '/api/conversations.mark', { channel: 'C1' }), 'read'],
    [http('POST', '/api/chat.postMessage', { text: 'x' }), 'write'],
    [http('DELETE', '/api/messages/3'), 'write'],
    [http('PATCH', '/members/3', { role: 'admin' }), 'write'],
    [http('POST', '/graphql', { query: 'query Issues { issues { id } }' }), 'read'],
    [http('POST', '/graphql', { query: 'mutation Update { update { id } }' }), 'write'],
    [http('POST', '/list.do', 'action=delete&id=3'), 'write'],
    [http('POST', '/api/invoices/markAsPaid'), 'write'],
    [http('POST', '/api/messages/markAsRead'), 'read'],
    [http('POST', '/api/subscribeToPlan'), 'write'],
    [http('POST', '/api/subscribeToChannel'), 'read'],
    [http('POST', '/api/getAndDelete'), 'write'],
    [http('POST', '/api/drafts/save', { text: 'x' }), 'draft'],
    [http('DELETE', '/api/drafts/123'), 'write'],
    [http('POST', '/graphql', { query: 'mutation DeleteDraft { deleteDraft { id } }' }), 'write'],
    [ws({ type: 'ping' }), 'read'],
    [ws({ type: 'message.send', text: 'x' }), 'write'],
    [ws({ type: 'typing' }), 'draft'],
    [ws({ op: 'channel.join' }), 'unknown'],
    [ws({ a: 1 }), 'unknown'],
    [ws('42["send_message",{"text":"x"}]'), 'write'],
    [{ channel: 'ws', url: '', data: Buffer.from([1, 2, 3]) }, 'unknown'],
  ] as const)('reads %j as %s', (m, cls) => {
    expect(classOf(m)).toBe(cls);
  });

  it('finds the text of the page in JSON, forms and binary messages', () => {
    const text = '회의는 3시입니다';
    const typed = [text];
    expect(classOf(ws({ a: text }), typed)).toBe('content');
    expect(classOf(http('POST', '/x', 'b=' + encodeURIComponent(text)), typed)).toBe('content');
    expect(classOf({ channel: 'ws', url: '', data: Buffer.from('\u0001' + text) }, typed)).toBe('content');
    expect(classOf(ws({ a: '다른 글' }), typed)).toBe('unknown');
  });

  it('knows a message that also leaves while nobody does anything, unless it holds text of the page', () => {
    const m = ws({ a: '안녕하세요' });
    const known = new Set([classifyOutgoing(m, new Set(), []).key]);
    expect(classOf(m, [], known)).toBe('background');
    expect(classOf(m, ['안녕하세요'], known)).toBe('content');
  });
});

describe('senseOf()', () => {
  it.each([['chat.postMessage', 'write'], ['conversations.history', 'read'], ['/api/v3/loadPageChunk', 'read'], ['orders', 'noun'], ['zz', null]])('%s: %s', (name, sense) => {
    expect(senseOf(name)).toBe(sense);
  });
});

describe('getDoesSomething()', () => {
  const says = (path: string, opensPage: boolean) => getDoesSomething(`https://app.test${path}`, opensPage);

  it.each([
    '/orders/3/cancel', '/item/delete?id=3', '/item/3/delete', '/delete/3', '/boardDelete.do?no=3', '/deleteBoard.do', '/board/deleteBoardList.do?ids=1,2', '/del.php?no=3',
    '/delete_ok.asp?no=3', '/board_delete_ok.php?no=1', '/proc.php?mode=delete', '/index.php?action=remove&id=3', '/x?cmd=deleteItem', '/b.php?delete=3', '/sendMail.do?id=3',
    '/board/delete/free/3', '/item/delete/A-1023', '/delete/3,4,5', '/popupDelete.do?seq=3', '/deletePage.do?id=3', '/auth/requests/3/approve', '/admin/log?mode=delete&id=3',
    '/notifications/delete-all', '/playlist/3/remove-track?x=1', '/orders/3/cancel.json', '/selectDelete.do?ids=1,2', '/getAndDelete.do?no=3', '/unsubscribe?u=1',
    '/write_ok.php?a=1', '/proc.php?mode=update', '/order/cancelOrder.do;jsessionid=9A?no=3', '/logout'
  ])('takes %s for doing something, also when it opens a page', path => {
    expect([says(path, true), says(path, false)]).toEqual([true, true]);
  });

  it.each(['/pay', '/transfer?lang=ko', '/confirm', '/delete-account'])('takes %s for a page when it opens one', path => {
    expect([says(path, true), says(path, false)]).toEqual([false, true]);
  });

  it.each([
    '/orders/3', '/delete.png', '/remove-icon.svg?v=3', '/js/delete.js?v=2', '/cancel-policy?lang=ko', '/order/cancelList.do?page=2', '/callback?code=abc&state=x',
    '/auth/confirm?code=abc', '/view.do?no=3', '/b.php?del_yn=N&page=2', '/b.php?delete=false', '/delivery?id=3', '/deleted-items?p=1', '/search?q=delete',
    '/api/getCancel?id=3', '/api/canDelete?id=3', '/selectApprove.do?id=3', '/embed/x/preview?rm=minimal', '/help/delete-account?hl=en', '/locales/ko/confirm.json',
    '/_next/data/bA12/docs/how-to-delete.json', '/login?logout', '/b.php?del=&page=2', '/docs/delete/overview', '/api/v2/items?x=1', '/board/update.do?no=3', '/deleteForm.do?no=3', '/blog/how-to-delete-a-file-in-windows', '/track/collect?action=delete'
  ])('does not take %s for it', path => {
    expect([says(path, true), says(path, false)]).toEqual([false, false]);
  });
});
