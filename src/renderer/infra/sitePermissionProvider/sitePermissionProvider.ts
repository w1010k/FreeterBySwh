/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { SitePermissionProvider } from '@/application/interfaces/sitePermissionProvider';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import {
  IpcAnswerSitePermissionArgs, ipcAnswerSitePermissionChannel, IpcAnswerSitePermissionRes,
  IpcChangeSitePermissionArgs, ipcChangeSitePermissionChannel, IpcChangeSitePermissionRes
} from '@common/ipc/channels';

export function createSitePermissionProvider(): SitePermissionProvider {
  return {
    answer: (...args) => electronIpcRenderer.invoke<IpcAnswerSitePermissionArgs, IpcAnswerSitePermissionRes>(ipcAnswerSitePermissionChannel, ...args),
    change: (...args) => electronIpcRenderer.invoke<IpcChangeSitePermissionArgs, IpcChangeSitePermissionRes>(ipcChangeSitePermissionChannel, ...args)
  };
}
