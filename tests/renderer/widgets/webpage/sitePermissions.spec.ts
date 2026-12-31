/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSitePermissionMenu } from '@/widgets/webpage/sitePermissions';

describe('createSitePermissionMenu()', () => {
  it('is empty when nothing was decided', () => {
    expect(createSitePermissionMenu([], jest.fn())).toEqual([]);
  });

  it('lists the decisions of each site, and changes them', async () => {
    const onChange = jest.fn();
    const own = { origin: 'https://a.test', topOrigin: 'https://a.test', decisions: { microphone: 'block', camera: 'allow' } } as const;
    const embedded = { origin: 'https://b.test', topOrigin: 'https://a.test', decisions: { location: 'allow' } } as const;

    const [{ label, submenu = [] }] = createSitePermissionMenu([own, embedded], onChange);

    expect(label).toBe('Site permissions');
    expect(submenu.map(item => item.label ?? '-')).toEqual([
      'a.test', 'Camera: allowed', 'Microphone: blocked', '-', 'b.test in a.test', 'Location: allowed', '-', 'Reload the page to apply a change'
    ]);
    const choices = submenu[2].submenu ?? [];
    expect(choices.map(({ label: choice, checked }) => [choice, checked])).toEqual([['Allow', false], ['Block', true], ['Ask next time', false]]);
    await choices[2].doAction?.();
    expect(onChange).toHaveBeenCalledWith(own, 'microphone', null);
  });
});
