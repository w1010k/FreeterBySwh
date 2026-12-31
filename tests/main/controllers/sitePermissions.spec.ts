/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { SitePermissions } from '@/application/sitePermissions/sitePermissions';
import { createSitePermissionControllers } from '@/controllers/sitePermissions';
import { ipcAnswerSitePermissionChannel, ipcChangeSitePermissionChannel } from '@common/ipc/channels';

describe('createSitePermissionControllers()', () => {
  it('passes answers and changes on', async () => {
    const sitePermissions = { answer: jest.fn(), change: jest.fn() };
    const [answer, change] = createSitePermissionControllers({ sitePermissions: sitePermissions as unknown as SitePermissions });
    const event = {} as Parameters<typeof answer.handle>[0];
    const site = { origin: 'https://a.test', topOrigin: 'https://a.test' };

    expect([answer.channel, change.channel]).toEqual([ipcAnswerSitePermissionChannel, ipcChangeSitePermissionChannel]);
    await answer.handle(event, 7, 4, 'allow');
    await change.handle(event, 7, site, 'camera', null);
    expect(sitePermissions.answer).toHaveBeenCalledWith(7, 4, 'allow');
    expect(sitePermissions.change).toHaveBeenCalledWith(7, site, 'camera', null);
  });
});
