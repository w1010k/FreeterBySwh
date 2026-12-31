/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { SitePermissions } from '@/application/sitePermissions/sitePermissions';
import { Controller } from '@/controllers/controller';
import {
  IpcAnswerSitePermissionArgs, ipcAnswerSitePermissionChannel, IpcAnswerSitePermissionRes,
  IpcChangeSitePermissionArgs, ipcChangeSitePermissionChannel, IpcChangeSitePermissionRes
} from '@common/ipc/channels';

type Deps = {
  sitePermissions: SitePermissions;
}

export function createSitePermissionControllers({ sitePermissions }: Deps): [
  Controller<IpcAnswerSitePermissionArgs, IpcAnswerSitePermissionRes>,
  Controller<IpcChangeSitePermissionArgs, IpcChangeSitePermissionRes>
] {
  return [{
    channel: ipcAnswerSitePermissionChannel,
    handle: async (_event, guestId, questionId, answer) => sitePermissions.answer(guestId, questionId, answer)
  }, {
    channel: ipcChangeSitePermissionChannel,
    handle: async (_event, guestId, site, kind, decision) => sitePermissions.change(guestId, site, kind, decision)
  }];
}
