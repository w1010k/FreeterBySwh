/**
 * @jest-environment jsdom
 */
/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { pageFactsScript } from '@/application/webpageAi/pageFacts';

const api = window.eval(pageFactsScript);
const add = (html: string): Element => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as Element;
};

describe('pageFactsScript', () => {
  it.each([
    '<input type="password">', '<input autocomplete="cc-number">', '<input autocomplete="one-time-code">', '<input name="cardNumber">', '<input id="card_no_1">',
    '<input name="cardNo4">', '<input name="otp1">', '<input name="loginOtp">', '<input name="totp">', '<input name="otpCode">', '<input name="ssn2">',
    '<input placeholder="주민등록번호">', '<input name="cvc">'
  ])('takes %s for a secret field', html => {
    expect(api.secret(add(html))).toBe(true);
  });

  it.each([
    '<input name="footprint">', '<input name="discardNote">', '<input type="checkbox" name="otpEnabled">', '<input type="hidden" name="cardNumber">',
    '<input name="cardNote">', '<input name="missnumber">', '<textarea name="otp"></textarea>'
  ])('does not take %s for one', html => {
    expect(api.secret(add(html))).toBe(false);
  });

  it('knows what the user may have typed, but not a field that came filled in, a search field or a secret', () => {
    jest.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector.includes(':user-valid') ? this.id === 'react' : this.webkitMatchesSelector(selector);
    });
    add(`<div><input value="filled in"><input id="typed"><input id="react" value="copied by React"><input type="search" id="search"><input type="password" id="secret">
      <textarea>a letter</textarea><textarea></textarea></div>`);
    for (const id of ['typed', 'search', 'secret']) {
      (document.getElementById(id) as HTMLInputElement).value = `in ${id}`;
    }
    expect(api.drafts()).toEqual(['in typed', 'copied by React', 'a letter']);
    jest.restoreAllMocks();
  });

  it('finds filled secret fields in frames and shadow trees, and hides the cookies', () => {
    document.cookie = 'sid=1';
    add('<div></div>');
    expect(api.filledSecrets()).toEqual({ some: false, shown: false });
    expect(document.cookie).toBe('');
    const host = document.body.firstElementChild as HTMLElement;
    host.attachShadow({ mode: 'open' }).innerHTML = '<input type="password">';
    (host.shadowRoot?.querySelector('input') as HTMLInputElement).value = 'x';
    expect(api.filledSecrets()).toEqual({ some: true, shown: false });
  });

  it('knows a part of a button for the button itself', () => {
    const list = add('<div><button><b>a</b><i>b</i></button><button>c</button></div>');
    const [first, second] = list.querySelectorAll('button');
    expect(api.same(first.querySelector('b'), first.querySelector('i'))).toBe(true);
    expect(api.same(first, second)).toBe(false);
  });

  describe('around()', () => {
    const around = (html: string, selector = 'button') => api.around(add(html).querySelector(selector));
    const row = (who: string, sum: string) => `<tr><td>${who}</td><td>${sum}</td><td><button>승인</button><button>반려</button></td></tr>`;

    it('tells the row of a button that every row has', () => {
      expect(around(`<table><tbody>${row('박지우', '32,000원')}${row('김하늘', '18,000원')}</tbody></table>`, 'tr:nth-child(2) button'))
        .toEqual({ text: '김하늘 18,000원', isItem: true, file: '' });
    });

    it('tells the whole row also from a cell with text of its own, and from a box inside of a row', () => {
      const cells = (who: string) => `<tr><td>${who}</td><td>18,000원</td><td>대기 중인 결제 요청입니다 <button>승인</button></td></tr>`;
      expect(around(`<table><tbody>${cells('박지우')}${cells('김하늘')}</tbody></table>`, 'tr:nth-child(2) button'))
        .toEqual({ text: '김하늘 18,000원 대기 중인 결제 요청입니다', isItem: true, file: '' });
      const card = (who: string) => `<div class="row"><div>${who}</div><div><div>대기 중인 결제 요청입니다</div><button>승인</button></div></div>`;
      expect(around(`<div>${card('박지우')}${card('김하늘')}</div>`, '.row:nth-child(2) button')).toEqual({ text: '김하늘 대기 중인 결제 요청입니다', isItem: true, file: '' });
      const columns = (who: string) => `<div class="row"><div class="cell">${who}</div><div class="cell">대기 중 <button>승인</button></div></div>`;
      expect(around(`<main>${columns('박지우')}${columns('김하늘')}</main>`, '.row:nth-child(2) button')).toEqual({ text: '김하늘 대기 중', isItem: true, file: '' });
      const plain = (who: string) => `<div>${who} 1원 <button>승인</button></div>`;
      expect(around(`<main>${plain('박지우')}${plain('김하늘')}</main>`, 'div:nth-child(2) button')).toEqual({ text: '김하늘 1원', isItem: true, file: '' });
      const column = (name: string, ...who: string[]) => `<div class="col"><h3>${name}</h3>${who.map(each => `<div class="card">${each} <button>승인</button></div>`).join('')}</div>`;
      expect(around(`<main>${column('대기', '박지우', '김하늘')}${column('끝', '정하늘')}</main>`, '.card:nth-of-type(2) button')).toEqual({ text: '김하늘', isItem: true, file: '' });
      const long = (who: string) => `<article><b>${who}</b><p>${'설명 '.repeat(200)}</p><div>대기 중인 결제 요청입니다 <button>승인</button></div></article>`;
      expect(around(`<div>${long('박지우')}${long('김하늘')}</div>`, 'article:nth-child(2) button')).toMatchObject({ text: expect.stringMatching(/^김하늘 설명/), isItem: true });
    });

    it('does not stop at a list of buttons inside of the row', () => {
      const row = (who: string) => `<tr><td>${who}</td><td><ul><li><button>승인</button></li><li><button>반려</button></li></ul></td></tr>`;
      expect(around(`<table><tbody>${row('박지우')}${row('김하늘')}</tbody></table>`, 'tr:nth-child(2) button')).toEqual({ text: '김하늘', isItem: true, file: '' });
    });

    it('does not take parts of the page that have nothing alike for items of a list', () => {
      expect(around(`<section><div id="root"><header>menu links</header><main><div class="detail"><p>김하늘 18,000원 결제 요청</p><button>승인</button></div></main></div>
        <div id="portal"></div></section>`)).toEqual({ text: '김하늘 18,000원 결제 요청', isItem: false, file: '' });
    });

    it('tells what was chosen without a field, but not what other buttons are called, nor what is in fields', () => {
      const { text, isItem } = around(`<div><h2>일정</h2><input value="in a field"><div contenteditable="true">typed</div><span>이서연 <u>×</u></span>
        <div role="radio" aria-checked="true" aria-label="Every day"></div><div role="radio" aria-checked="false" aria-label="Never"></div>
        <p><button>저장</button><button>삭제</button></p><script>secret()</script></div>`);
      expect(text).toBe('일정 이서연 × ✓ Every day');
      expect(isItem).toBe(false);
    });

    it('goes on to a larger part of the page while there is hardly any text', () => {
      expect(around('<div><h3># 디자인 채널입니다</h3><p>좋아요</p><div><i>글</i><button></button></div></div>').text).toBe('# 디자인 채널입니다 좋아요 글');
      expect(around('<div><button>x</button></div>')).toEqual({ text: '', isItem: false, file: '' });
    });

    it('leaves the text of a dialog to the card, which shows it anyway', () => {
      expect(around('<div>a long text around it<div role="dialog">Delete it?<button>OK</button></div></div>').text).toBe('');
    });

    it('names the picture of a button that has no name', () => {
      expect(around('<div>report of May <img src="https://a.test/i/btn_x1.gif?v=2"></div>', 'img').file).toBe('btn_x1.gif');
      expect(around('<div>report of May <img alt="Delete" src="https://a.test/i/btn_x1.gif"></div>', 'img').file).toBe('');
    });

    it('hides card and resident numbers, not other numbers, and cuts a long text', () => {
      expect(around('<div>4111 1111 1111 1111, 5500-0000-0000-0004, 900101-1234567 <button>x</button></div>').text).toBe('(hidden), (hidden), (hidden)');
      expect(around('<div>계좌 110-123-456789, 주문 2026123100012345 <button>x</button></div>').text).toBe('계좌 110-123-456789, 주문 2026123100012345');
      expect(around(`<div>${'가나다 '.repeat(200)}<button>x</button></div>`).text.length).toBeLessThan(330);
    });

    it('reads what is in shadow trees and slots', () => {
      const host = add('<div><b>on</b></div>') as HTMLElement;
      host.attachShadow({ mode: 'open' }).innerHTML = '<p>Mail notifications</p><slot></slot><button></button>';
      expect(api.around(host.shadowRoot?.querySelector('button')).text).toBe('Mail notifications on');
    });

    it('names the place something is dropped on', () => {
      expect(api.placeName(add('<div><section><h3>완료</h3><i></i><button>더하기</button></section></div>').querySelector('button'))).toBe('완료');
      const list = add('<ul><li><b>가나다</b></li><li>라마바</li></ul>');
      expect(api.placeName(list.querySelector('b'), list.querySelector('li'))).toBe('');
      expect(api.placeName(list.querySelector('li:last-child'), list.querySelector('b'))).toBe('라마바');
      const board = add('<div><div class="todo"><div class="card">문서</div></div><div class="done">완료</div></div>');
      expect(api.placeName(board.querySelector('.done'), board.querySelector('.card'))).toBe('완료');
    });
  });
});
