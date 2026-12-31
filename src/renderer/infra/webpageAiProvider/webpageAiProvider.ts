/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WebpageAiProvider } from '@/application/interfaces/webpageAiProvider';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import {
  IpcWebpageAiAnswerArgs, ipcWebpageAiAnswerChannel, IpcWebpageAiAnswerRes, IpcWebpageAiCloseArgs, ipcWebpageAiCloseChannel, IpcWebpageAiCloseRes,
  IpcWebpageAiReloadArgs, ipcWebpageAiReloadChannel, IpcWebpageAiReloadRes,
  IpcWebpageAiSendArgs, ipcWebpageAiSendChannel, IpcWebpageAiSendRes, IpcWebpageAiStopArgs, ipcWebpageAiStopChannel, IpcWebpageAiStopRes,
  IpcWebpageAiTabOpenedArgs, ipcWebpageAiTabOpenedChannel, IpcWebpageAiTabOpenedRes
} from '@common/ipc/channels';

export function createWebpageAiProvider(): WebpageAiProvider {
  return {
    send: (...args) => electronIpcRenderer.invoke<IpcWebpageAiSendArgs, IpcWebpageAiSendRes>(ipcWebpageAiSendChannel, ...args),
    stop: (...args) => electronIpcRenderer.invoke<IpcWebpageAiStopArgs, IpcWebpageAiStopRes>(ipcWebpageAiStopChannel, ...args),
    answer: (...args) => electronIpcRenderer.invoke<IpcWebpageAiAnswerArgs, IpcWebpageAiAnswerRes>(ipcWebpageAiAnswerChannel, ...args),
    tabOpened: (...args) => electronIpcRenderer.invoke<IpcWebpageAiTabOpenedArgs, IpcWebpageAiTabOpenedRes>(ipcWebpageAiTabOpenedChannel, ...args),
    reload: (...args) => electronIpcRenderer.invoke<IpcWebpageAiReloadArgs, IpcWebpageAiReloadRes>(ipcWebpageAiReloadChannel, ...args),
    close: (...args) => electronIpcRenderer.invoke<IpcWebpageAiCloseArgs, IpcWebpageAiCloseRes>(ipcWebpageAiCloseChannel, ...args)
  };
}
