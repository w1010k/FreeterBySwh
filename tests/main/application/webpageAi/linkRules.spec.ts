/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { addressRisk, linkRisk } from '@/application/webpageAi/linkRules';
import { fixtureElementFacts } from './fixtures/elementFacts';

const site = 'https://app.test';

describe('addressRisk()', () => {
  it.each([
    '/orders/3/delete', '/del?id=3', '/logout', '/pay', '/checkout', '/claim/7', '/claim?code=x', '/rsvp?answer=yes', '/orders/PO-2615/accept', '/m?token=abc',
    '/coupons/0f8fad5b-d9cb-469f-a165-70867728950e/claim'
  ])('asks before %s is opened', path => {
    expect(addressRisk(site + path, `${site}/orders`)).not.toBeNull();
  });

  it.each(['/claim', '/apply', '/join', '/orders', '/orders/3', '/orders?page=2', '/orders#cancel', '/start'])('opens %s', path => {
    expect(addressRisk(site + path, `${site}/orders`)).toBeNull();
  });
});

describe('a board of a server that runs scripts', () => {
  const list = `${site}/bbs/list.do`;
  const link = (path: string, text = 'Third') => linkRisk(fixtureElementFacts({ tag: 'a', text, name: text, href: site + path, url: list }));

  it.each([
    '/bbs/view.do?no=3', '/bbs/list.do?page=2', '/bbs/list.do?sort=hit&mode=list', '/bbs/write.do', '/bbs/view.do?no=3&tab=file', '/bbs/view.do;jsessionid=9A?no=3',
    '/post/view.action?id=3', '/bbs/view.jsp?no=3', '/bbs/view.php?id=a&no=12'
  ])('opens %s', path => {
    expect([link(path), addressRisk(site + path, list)]).toEqual([null, null]);
  });

  it.each([
    '/bbs/delete.do?no=3', '/bbs/delete.action?id=3', '/invite/3/accept.do', '/member/join.do?code=x', '/bbs/write_ok.do?no=3', '/do/3', '/index?do=3', '/bbs/x.do?action=3', '/rsvp?answer=no', '/vote?no=x'
  ])('asks before %s', path => {
    expect([link(path), addressRisk(site + path, list)]).toEqual([expect.any(String), expect.any(String)]);
  });

  it('still asks about a link whose name says that it changes something', () => {
    expect(link('/member/out.do', '회원 탈퇴')).not.toBeNull();
  });
});
