/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ErrorLog } from '@/application/interfaces/errorLog';

interface Deps {
  errorLog: ErrorLog;
}

const maxContext = 200;
const maxMessage = 2000;
const maxStack = 8000;

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

/** The report comes over IPC, so its shape is checked and its size capped before it reaches the file. */
export function createLogRendererErrorUseCase({ errorLog }: Deps) {
  return async function logRendererErrorUseCase(report: unknown): Promise<void> {
    if (typeof report !== 'object' || report === null) {
      return;
    }
    const { context, message, stack } = report as Record<string, unknown>;
    if (!isString(context) || !isString(message) || (stack !== undefined && !isString(stack))) {
      return;
    }
    await errorLog.write('renderer', {
      context: context.slice(0, maxContext),
      message: message.slice(0, maxMessage),
      stack: stack?.slice(0, maxStack),
    });
  };
}

export type LogRendererErrorUseCase = ReturnType<typeof createLogRendererErrorUseCase>;
