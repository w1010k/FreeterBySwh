/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { addressIn, usePastedAddress } from '@/widgets/webpage/pastedAddress';
import { renderHook } from '@testing-library/react';

function paste(text: string, target: EventTarget = document.body) {
  const getData = jest.fn((type: string) => (type === 'text/plain' ? text : ''));
  const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData } });
  target.dispatchEvent(e);
  return { getData, isTaken: e.defaultPrevented };
}

describe('addressIn()', () => {
  it.each([
    ['https://example.com/a?b=1#c', 'https://example.com/a?b=1#c'],
    ['  http://example.com/a \r\n', 'http://example.com/a'],
    ['HTTPS://Example.com', 'https://example.com/'],
    ['http://intranet/board/view.do?no=3', 'http://intranet/board/view.do?no=3'],
    ['https://example.com/회의록', 'https://example.com/%ED%9A%8C%EC%9D%98%EB%A1%9D'],
    ['example.com', 'https://example.com/'],
    ['example.com/a', 'https://example.com/a'],
    ['www.example.co.kr?q=1', 'https://www.example.co.kr/?q=1'],
    ['example.com:8080/a', 'https://example.com:8080/a'],
    ['nas.local:5000', 'http://nas.local:5000/'],
    ['wiki.team.corp/a', 'http://wiki.team.corp/a'],
    ['notion.so', 'https://notion.so/'],
    ['www.tokopedia.co.id', 'https://www.tokopedia.co.id/'],
    ['shop.example.co.id?a', 'https://shop.example.co.id/?a'],
    ['www.example.design', 'https://www.example.design/'],
    ['example.museum/a', 'https://example.museum/a'],
    ['bun.sh/docs', 'https://bun.sh/docs'],
    ['localhost', 'http://localhost/'],
    ['localhost:3000', 'http://localhost:3000/'],
    ['LOCALHOST:3000/a', 'http://localhost:3000/a'],
    ['192.168.0.10:5000/a', 'http://192.168.0.10:5000/a'],
  ])('reads %j as %s', (text, url) => {
    expect(addressIn(text)).toBe(url);
  });

  it.each([
    '', '  \n ', 'hello', '오늘 회의 자료', 'https://a.com 여기 보세요', 'https://a.com\nhttps://b.com', 'example.com is down', '안녕.하세요', '한국.kr',
    'javascript:alert(1)', 'JAVASCRIPT:alert(1)//a.com', 'file:///C:/a.html', 'data:text/html,<p>a', 'mailto:kim@example.com', 'about:blank',
    'view-source:https://a.com', 'slack://open', 'C:\\work\\a.com', '//example.com/a', '/a/b.com', 'kim@example.com', 'https://', 'http:///a', 'https:example.com',
    'report.pdf', 'report.pdf?', 'photo.heic', '보고서.hwp', 'widget.tsx#L42', 'README.md#install', 'main.ts:42', 'Object.keys', 'logger.info', 'main.tf', 'a.tar.xz', 'user.id', 'first.last',
    'widget.tsx:42', 'README.md', '3.14', '1.2.3', '2.8.0-swh.42', '999.1.1.1', 'e.g', 'a..com', '-a.com', 'src/main.ts', 'example.com.',
    'example.com:pw@evil.test', 'localhostess', 'foo.bar()'
  ])('does not take %j for an address', text => {
    expect(addressIn(text)).toBe('');
  });
});

describe('usePastedAddress()', () => {
  function setup(isOn = true) {
    document.body.innerHTML = '<div id="tab" tabindex="0"><input></div><input id="other">';
    const tab = document.getElementById('tab') as HTMLElement;
    const onAddress = jest.fn();
    const hook = renderHook(props => usePastedAddress({ current: tab }, props.isOn, onAddress), { initialProps: { isOn } });
    return { tab, onAddress, hook };
  }

  it('hands over the address that is pasted while the focus is on the element', () => {
    const { tab, onAddress } = setup();
    tab.focus();
    expect(paste(' https://a.test/ ').isTaken).toBe(true);
    expect(onAddress.mock.calls).toEqual([['https://a.test/']]);
  });

  it('leaves other text alone', () => {
    const { tab, onAddress } = setup();
    tab.focus();
    expect(paste('회의 자료').isTaken).toBe(false);
    expect(onAddress).not.toHaveBeenCalled();
  });

  it('does not even read what is pasted anywhere else', () => {
    const { tab, onAddress } = setup();
    for (const el of [document.getElementById('other'), tab.querySelector('input')]) {
      el?.focus();
      const { getData, isTaken } = paste('https://a.test/', el ?? undefined);
      expect(getData).not.toHaveBeenCalled();
      expect(isTaken).toBe(false);
    }
    (document.activeElement as HTMLElement).blur();
    expect(paste('https://a.test/').getData).not.toHaveBeenCalled();
    expect(onAddress).not.toHaveBeenCalled();
  });

  it('listens only while it is on', () => {
    const { tab, onAddress, hook } = setup(false);
    tab.focus();
    paste('https://a.test/');
    expect(onAddress).not.toHaveBeenCalled();
    hook.rerender({ isOn: true });
    hook.unmount();
    expect(paste('https://a.test/').getData).not.toHaveBeenCalled();
  });
});
