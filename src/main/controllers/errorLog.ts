/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { IpcLogErrorArgs, ipcLogErrorChannel, IpcLogErrorRes } from '@common/ipc/channels';
import { LogRendererErrorUseCase } from '@/application/useCases/errorLog/logRendererError';

type Deps = {
  logRendererErrorUseCase: LogRendererErrorUseCase;
}

export function createErrorLogControllers({
  logRendererErrorUseCase,
}: Deps): [
    Controller<IpcLogErrorArgs, IpcLogErrorRes>,
  ] {
  return [{
    channel: ipcLogErrorChannel,
    handle: async (_event, report) => logRendererErrorUseCase(report)
  }]
}
