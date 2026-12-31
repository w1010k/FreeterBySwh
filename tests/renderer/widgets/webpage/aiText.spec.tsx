/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { render } from '@testing-library/react';
import { AiText } from '@/widgets/webpage/aiText';

const htmlOf = (text: string) => render(<AiText text={text}/>).container.innerHTML;

describe('<AiText />', () => {
  it.each([
    ['One\ntwo\n\nThree **bold** `code`', '<p>One\ntwo</p><p>Three <strong>bold</strong> <code>code</code></p>'],
    ['## Head\n- a\n- b\n1. c', '<p><strong>Head</strong></p><ul><li>a</li><li>b</li></ul><ol><li>c</li></ol>'],
    ['```js\n**x**\n```\nend', '<pre>**x**</pre><p>end</p>'],
    ['| A | B |\n|---|---|\n| 1 | 2 |\nend', '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table><p>end</p>'],
    ['```\nnot closed', '<pre>not closed</pre>']
  ])('shows %j', (text, html) => {
    expect(htmlOf(text)).toBe(html);
  });

  it('never makes HTML, links or pictures of what it says', () => {
    const { container } = render(<AiText text={'<img src=x onerror=alert(1)> [here](https://evil.test) ![](https://evil.test/a.png)'}/>);
    expect(container.querySelector('img,a')).toBeNull();
  });
});
