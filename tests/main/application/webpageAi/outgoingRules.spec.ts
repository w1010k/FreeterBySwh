/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { classifyOutgoing, getDoesSomething, OutgoingMessage, senseOf, saysIrreversible } from '@/application/webpageAi/outgoingRules';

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

  it.each([
    '/board/selectDelete.do', '/api/syncDelete', '/api/browseDelete', '/mail/viewDelete.do', '/mail/listDelete.do', '/mail/searchDelete.do', '/api/getDelete',
    '/board/selectDeleteAll.do', '/board/listDeleteProc.do', '/board.do?action=deleteList', '/getBoard.do?action=selectDelete', '/getBoard.do?action=cancel',
    '/api/unsubscribeNewsletter', '/api/unsubscribeMarketing', '/unsubscribeAll.do', '/getBoard.do?mode=save', '/getBoard.do?action=logout'
  ])('sees that %s does something, although a word for reading is in its name', path => {
    expect(classOf(http('POST', path))).toBe('write');
  });

  it.each([
    '/order/selectCancel.do', '/approval/selectApprove.do', '/api/selectWinner', '/api/selectPlan', '/api/plans/3/select', '/cart/delete/select',
    '/board/selectDeleteItems.do', '/board/selectDeleteList.do', '/board/boardDeleteView.do', '/board/listSave.do', '/mail/viewSend.do', '/getBoard.do?action=selectPlan',
    '/board/selectDeleteOne.do', '/board/selectDeleteByIds.do', '/appr/selectApproveAll.do', '/appr/listApproveAll.do', '/pay/selectPayOne.do', '/mail/listMoveTrash.do', '/mail/listMove.do', '/appr/listApproveDoc.do',
    '/cart/delete/selectAll', '/orders/approve/select', '/plans/select/3'
  ])('cannot tell whether %s reads', path => {
    expect(classOf(http('POST', path))).toBe('unknown');
  });

  it.each([
    '/api/selectProductList', '/board/selectBoardList.do', '/api/getDeleteReasons', '/api/listDeleted', '/api/getCancelHistory', '/order/selectOrderCancelInfo.do',
    '/api/searchApprovals', '/api/getSendStatus', '/api/getCancel', '/board/select.do', '/board/selectRecent', '/user/selectUserById.do', '/board/listReply.do',
    '/approval/popApproveForm.do', '/api/v3/syncRecordValues', '/api/unsubscribeChannel', '/getOrders.do?action=cancelList',
    '/board/selectBoardListAjax.do', '/cmm/selectUserListJson.do', '/board/selectBoardArticle.do', '/board/selectAll.do', '/a/previewDelete', '/a/countDelete',
    '/a/getListForDelete', '/a/getIsDel', '/board/selectDeleteHistory.do', '/a/listReport.do', '/a/viewRequest.do'
  ])('still reads %s', path => {
    expect(classOf(http('POST', path))).toBe('read');
  });

  it.each([
    ['/getBoard.do?do=delete'], ['/getBoard.do?command=delete'], ['/getBoard.do?task=remove'], ['/getBoard.do?delete=3'], ['/getBoard.do', 'job=delete&id=3'],
    ['/getBoard.do', 'delete=3'], ['/getBoard.do', 'delete[]=3&delete[]=4'], ['/api/getBoard', { delete: [3], query: 'x' }], ['/api/getBoard', { data: { action: 'cancel' } }],
    ['/getBoard.do?do=save'], ['/viewOrder.do', 'mode=cancel'], ['/board/list.do?mode=list', 'do=delete'], ['/api/drafts/save?do=delete'],
    ['/board/delete/proc.do?flag=view'], ['/order/cancel/process.do?job=list'], ['/api/orders', { productId: 3, flag: 'view' }], ['/order/cancel.do', 'flag=draft'], ['/api/orders', 'type=selectPlan'], ['/board/list.do', 'action=deleteHeartbeat'], ['/board/list.do', 'delete=3'],
    ['/proc.php', 'job=update'], ['/api/getBoard', { do: 'delete', id: 3 }], ['/api/getBoard', { delete: [3, 4] }],
    ['/getBoard.do', '--x\r\nContent-Disposition: form-data; name="id"\r\n\r\n3\r\n--x\r\nContent-Disposition: form-data; name="command"\r\n\r\ndelete\r\n--x--\r\n']
  ])('sees what the query or the body calls the action: %s %j', (path, body = '') => {
    expect(classOf(http('POST', path, body))).toBe('write');
  });

  it.each([
    ['/getBoard.do?do=list'], ['/board/list.do', 'flag=Y&page=2'], ['/board/list.do', 'del=N'], ['/getUserList.do', 'job=manager'], ['/api/list', { delete: false, page: 1 }],
    ['/api/list', { delete: [] }], ['/api/list', { task: 'order', page: 1 }], ['/getOrderList.do?type=cancel'], ['/mail/ajax.do?cmd=sendReadReceipt', 'mailId=3'],
    ['/common/process.do', 'cmd=getOrderList'], ['/board/proc.php', 'mode=reply_list'], ['/api/track', { action: 'submit' }], ['/log?action=delete'],
    ['/board/selectBoardView.do', 'mode=modify&no=3'], ['/selectOrderList.do', 'flag=cancel'], ['/getOrderList.do', 'mode=cancel'], ['/chat/ajax.do', 'cmd=sendHeartbeat'],
    ['/getBoardForm.do', 'mode=update'], ['/getBoardView.do', 'mode=update&no=3'], ['/getUserList.do', 'del=Y'], ['/api/getUserList', { delete: true, page: 1 }],
    ['/api/getOrderList', { search: { mode: 'cancel' } }], ['/getOrderList/3', { process: 'cancel' }]
  ])('still reads when such a field does nothing: %s %j', (path, body = '') => {
    expect(classOf(http('POST', path, body))).toBe('read');
  });

  it('does not take a deed for what the same script sends all the time', () => {
    const known = new Set([http('POST', '/ajax.do?cmd=poll'), http('POST', '/ajax.do', 'do=list'), http('POST', '/a', { delete: false })].map(m => classifyOutgoing(m, new Set(), []).key));
    expect([http('POST', '/ajax.do?cmd=poll')].map(m => classOf(m, [], known))).toEqual(['background']);
    expect([http('POST', '/ajax.do?cmd=delete&id=3'), http('POST', '/ajax.do', 'do=delete'), http('POST', '/a', { delete: true })].map(m => classOf(m, [], known)))
      .toEqual(['write', 'write', 'write']);
  });

  it('tells a name of no more than “select” and a noun apart', () => {
    const unclear = (path: string) => classifyOutgoing(http('POST', path), new Set(), []).unclear;
    expect(['/user/selectUser.do', '/api/selectPlan', '/a/selectApprove.do', '/a/selectMemberMove.do', '/plans/3/select', '/plans/cancel/selectPlan', '/a/selectUserList.do'].map(unclear))
      .toEqual(['select', 'select', 'deed', 'deed', 'deed', 'deed', undefined]);
  });

  it('reads the name of a socket message in the same way', () => {
    const names = ['mail.listDelete', 'selectDelete', 'selectPlan', 'selectList', 'select', 'unsubscribe'];
    expect(names.map(type => classOf(ws({ type })))).toEqual(['write', 'write', 'unknown', 'read', 'read', 'read']);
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
    '/order/detail.do?mode=cancel&no=3', '/order/list.do?mode=cancel&no=3', '/member/info.do?mode=withdraw', '/monitor/ajax.do?action=deleteHeartbeat&id=3',
    '/viewDelete.do?no=3', '/board/listDeleteProc.do?no=3', '/selectApproveProc.do?no=3', '/write_ok.php?a=1', '/proc.php?mode=update', '/order/cancelOrder.do;jsessionid=9A?no=3', '/logout'
  ])('takes %s for doing something, also when it opens a page', path => {
    expect([says(path, true), says(path, false)]).toEqual([true, true]);
  });

  it.each(['/pay', '/transfer?lang=ko', '/confirm', '/delete-account'])('takes %s for a page when it opens one', path => {
    expect([says(path, true), says(path, false)]).toEqual([false, true]);
  });

  it.each([
    '/orders/3', '/delete.png', '/remove-icon.svg?v=3', '/js/delete.js?v=2', '/cancel-policy?lang=ko', '/order/cancelList.do?page=2', '/callback?code=abc&state=x',
    '/auth/confirm?code=abc', '/view.do?no=3', '/b.php?del_yn=N&page=2', '/b.php?delete=false', '/delivery?id=3', '/deleted-items?p=1', '/search?q=delete',
    '/api/getCancel?id=3', '/api/canDelete?id=3', '/selectApprove.do?id=3', '/previewDelete.do?no=3', '/embed/x/preview?rm=minimal', '/help/delete-account?hl=en', '/locales/ko/confirm.json',
    '/_next/data/bA12/docs/how-to-delete.json', '/login?logout', '/b.php?del=&page=2', '/docs/delete/overview', '/api/v2/items?x=1', '/board/update.do?no=3', '/deleteForm.do?no=3', '/blog/how-to-delete-a-file-in-windows', '/track/collect?action=delete'
  ])('does not take %s for it', path => {
    expect([says(path, true), says(path, false)]).toEqual([false, false]);
  });
});

describe('saysIrreversible()', () => {
  const says = (method: string, path: string, data = '') => saysIrreversible({ channel: 'http', method, url: `https://a.test${path}`, data });

  it.each([
    ['POST', '/board/delete.do', 'no=3'], ['POST', '/bbs/delete_proc.php', 'no=3'], ['POST', '/board/proc.do', 'mode=delete&no=3'], ['DELETE', '/api/posts/3', ''],
    ['POST', '/appr/approve.do', 'docId=3'], ['POST', '/api/orders/3/pay', '{}'], ['POST', '/order/cancel.do', 'orderNo=3'], ['POST', '/member/withdraw.do', 'id=a'],
    ['POST', '/api/account/deactivate', '{}'], ['POST', '/api', '{"method":"item.delete","id":3}'], ['POST', '/graphql', '{"query":"mutation DeleteRepo { deleteRepo(id: 3) { ok } }"}'],
    ['GET', '/item/delete?id=3', ''], ['GET', '/proc.php?mode=delete&no=3', ''],
    ['POST', '/ajax?action=delete', 'id=3'], ['POST', '/index.php?mode=delete&no=3', ''], ['POST', '/api/chat.delete', '{}'], ['POST', '/rpc/item.delete', ''],
    ['POST', '/posts/3', '_method=delete'], ['POST', '/board.php', 'do=delete&no=3'], ['POST', '/grid/edit', 'oper=del&id=3'], ['POST', '/board.php', 'delete=3'],
    ['POST', '/graphql', '{"query":"mutation { deleteRepo(id: 3) { ok } }"}'], ['POST', '/graphql', '{"query":"mutation M($id: ID!) { gone: deleteRepo(id: $id) { ok } }"}'],
    ['POST', '/graphql', JSON.stringify({ query: 'mutation {\n  deletePost(id: 3) { id }\n}' })], ['POST', '/graphql', '{"query":"mutation M { a: __typename deleteRepo(id:1) { ok } }"}'],
    ['POST', '/graphql', '{"query":"mutation M($i: I = {a: 1}) { deleteRepo(i: $i) { ok } }"}'], ['POST', '/board.php', 'delete[]=3&delete[]=4'], ['POST', '/board.php', 'mode=rm&no=3'],
    ['POST', '/api/auth/delete-user', '{}'], ['DELETE', '/api/auth/account', ''], ['POST', '/api/token/transfer', '{}'], ['POST', '/sessions/3/cancel', ''],
    ['DELETE', '/sessions/3/members', ''], ['POST', '/workLog/delete.do', 'no=3'], ['POST', '/board/delete/all', ''], ['POST', '/board/delete/confirm', 'no=3'], ['POST', '/orders/3/cancel/submit', '']
  ])('is sure about %s %s %s', (method, path, data) => {
    expect(says(method, path, data)).toBe(true);
  });

  it.each([
    ['POST', '/login.do', 'userId=a&pwd=b'], ['POST', '/saml/acs', 'SAMLResponse=x'], ['POST', '/oauth/token', 'grant_type=refresh_token'], ['POST', '/oauth2/approve', 'scope=email'],
    ['POST', '/api/auth/logout', '{}'], ['POST', '/oauth/revoke', 'token=x'], ['DELETE', '/api/session', ''], ['POST', '/common/deleteSession.do', ''],
    ['POST', '/g/collect', 'en=page_view'], ['POST', '/api/sendBeacon', '{"t":"view"}'], ['POST', '/common/insertAccessLog.do', 'menuId=1'], ['POST', '/board/updateHit.do', 'no=3'],
    ['POST', '/api/sendHeartbeat', '{}'], ['DELETE', '/api/presence/u_1', ''], ['POST', '/fcm/deleteToken.do', 'token=old'], ['POST', '/api/push/unsubscribe', '{}'],
    ['POST', '/common/deleteTempFile.do', ''], ['DELETE', '/api/locks/3', ''], ['POST', '/api/consent/accept', '{}'], ['POST', '/order/cancelList.do', 'page=1'],
    ['POST', '/x7', '{"a":1}'], ['GET', '/img/input_del.png', ''], ['GET', '/p/js/pay.js', ''], ['GET', '/p/ui/pay?client=web', ''],
    ['POST', '/batch/', '{"batch":[{"event":"todo_delete","properties":{}}]}'], ['POST', '/e/', '[{"event":"click_cancel","properties":{}}]'],
    ['POST', '/graphql', '{"query":"mutation M { save(id: 1) { deletedAt removeUrl } }"}'], ['POST', '/graphql', JSON.stringify({ query: 'mutation M { addNote(text: "a) delete me") { id } }' })], ['DELETE', '/api/auth/session/expired', ''], ['DELETE', '/api/rooms/3/viewers/me', ''], ['DELETE', '/api/typing', ''], ['POST', '/api/refresh-tokens/delete', '{}']
  ])('leaves %s %s %s to the page: what it does for itself while it opens, or what is not clear', (method, path, data) => {
    expect(says(method, path, data)).toBe(false);
  });
});
