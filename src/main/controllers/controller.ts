/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IpcMain, IpcMainEvent } from '@/controllers/interfaces/ipcMain';

export interface Controller<TArgs extends unknown[] = unknown[], TRes = unknown> {
  channel: string;
  handle(event: IpcMainEvent, ...args: TArgs): Promise<TRes>;
}

export type ControllerErrorListener = (channel: string, err: unknown) => void;

/**
 * Every handler passes through here, so this is the one place that reports handler errors.
 * The error is still rethrown: the renderer's `invoke` rejects exactly as before.
 */
export function registerControllers(ipcMain: IpcMain, controllers: Controller[], onError: ControllerErrorListener) {
  for (const { channel, handle } of controllers) {
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        return await handle(event, ...args);
      } catch (err) {
        onError(channel, err);
        throw err;
      }
    });
  }
}
