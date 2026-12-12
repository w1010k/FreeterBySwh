/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { toErrorReport } from '@common/base/errorReport';
import { IpcLogErrorArgs, ipcLogErrorChannel, IpcLogErrorRes } from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';

/** Sends the error to the main error log. Reporting must never throw or reject into the caller. */
export function logError(context: string, err: unknown): void {
  electronIpcRenderer.invoke<IpcLogErrorArgs, IpcLogErrorRes>(ipcLogErrorChannel, toErrorReport(context, err))
    .catch(() => undefined);
}

/**
 * Uncaught errors and unhandled rejections. React 19 reports an uncaught render error with
 * `window.reportError`, which fires the `error` event, so this also covers the root's uncaught errors.
 * The browser still prints them to the console.
 */
export function logGlobalErrors(target: Window): void {
  target.addEventListener('error', event => {
    // Chromium's harmless ResizeObserver notice comes without an Error and fires on every resize.
    if (!event.error && String(event.message).startsWith('ResizeObserver loop')) {
      return;
    }
    logError('uncaught error', event.error ?? event.message);
  });
  target.addEventListener('unhandledrejection', event => {
    // A failed invoke is already in the log: main records every IPC handler error.
    if (event.reason instanceof Error && event.reason.message.startsWith('Error invoking remote method')) {
      return;
    }
    logError('unhandled rejection', event.reason);
  });
}
