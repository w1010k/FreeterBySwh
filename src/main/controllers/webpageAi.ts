/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import type { WebpageAi } from '@/infra/webpageAi/webpageAi';
import {
  IpcWebpageAiAnswerArgs, ipcWebpageAiAnswerChannel, IpcWebpageAiAnswerRes, IpcWebpageAiCloseArgs, ipcWebpageAiCloseChannel, IpcWebpageAiCloseRes,
  IpcWebpageAiReloadArgs, ipcWebpageAiReloadChannel, IpcWebpageAiReloadRes,
  IpcWebpageAiSendArgs, ipcWebpageAiSendChannel, IpcWebpageAiSendRes, IpcWebpageAiStopArgs, ipcWebpageAiStopChannel, IpcWebpageAiStopRes,
  IpcWebpageAiTabOpenedArgs, ipcWebpageAiTabOpenedChannel, IpcWebpageAiTabOpenedRes
} from '@common/ipc/channels';

type Deps = {
  webpageAi: Pick<WebpageAi, 'send' | 'stop' | 'answer' | 'tabOpened' | 'reload' | 'close'>;
}

/**
 * An answer to a question of the gate comes only from the app's own page: `ipcMain` checks the sender of every call.
 * Only `true` allows.
 */
export function createWebpageAiControllers({ webpageAi }: Deps): [
  Controller<IpcWebpageAiSendArgs, IpcWebpageAiSendRes>,
  Controller<IpcWebpageAiStopArgs, IpcWebpageAiStopRes>,
  Controller<IpcWebpageAiAnswerArgs, IpcWebpageAiAnswerRes>,
  Controller<IpcWebpageAiTabOpenedArgs, IpcWebpageAiTabOpenedRes>,
  Controller<IpcWebpageAiReloadArgs, IpcWebpageAiReloadRes>,
  Controller<IpcWebpageAiCloseArgs, IpcWebpageAiCloseRes>
] {
  return [{
    channel: ipcWebpageAiSendChannel,
    handle: async (_event, widgetId, text, guestId) => { webpageAi.send(widgetId, text, guestId); }
  }, {
    channel: ipcWebpageAiStopChannel,
    handle: async (_event, widgetId) => webpageAi.stop(widgetId)
  }, {
    channel: ipcWebpageAiAnswerChannel,
    handle: async (_event, widgetId, askId, isAllowed) => webpageAi.answer(widgetId, askId, isAllowed === true)
  }, {
    channel: ipcWebpageAiTabOpenedChannel,
    handle: async (_event, widgetId, requestId, guestId) => webpageAi.tabOpened(widgetId, requestId, guestId)
  }, {
    channel: ipcWebpageAiReloadChannel,
    handle: async (_event, widgetId, guestId) => webpageAi.reload(widgetId, guestId)
  }, {
    channel: ipcWebpageAiCloseChannel,
    handle: async (_event, widgetId) => webpageAi.close(widgetId)
  }];
}
