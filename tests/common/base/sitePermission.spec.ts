/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { describeSitePermissionQuestion, SitePermissionKind } from '@common/base/sitePermission';

const own = (origin: string, ...kinds: SitePermissionKind[]) => describeSitePermissionQuestion({ origin, topOrigin: origin, kinds });

describe('describeSitePermissionQuestion()', () => {
  it('names the site and what it wants', () => {
    expect(own('https://meet.test', 'camera', 'microphone')).toBe('meet.test wants to use your camera and microphone.');
    expect(own('https://meet.test', 'microphone')).toBe('meet.test wants to use your microphone.');
    expect(own('https://map.test', 'location')).toBe('map.test wants to know your location.');
    expect(own('https://doc.test', 'clipboard')).toBe('doc.test wants to read your clipboard.');
  });

  it('shows the scheme of a page that is not encrypted, the port, and a local file', () => {
    expect(own('http://localhost:3000', 'camera')).toBe('http://localhost:3000 wants to use your camera.');
    expect(own('file://', 'camera')).toBe('A local file wants to use your camera.');
  });

  it('names both sites when an embedded page asks', () => {
    expect(describeSitePermissionQuestion({ origin: 'https://call.test', topOrigin: 'https://shop.test', kinds: ['camera'] }))
      .toBe('call.test, embedded in shop.test, wants to use your camera.');
  });
});
