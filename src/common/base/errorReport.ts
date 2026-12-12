/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** One error for the error log. `context` says where it happened (e.g. an IPC channel). */
export interface ErrorReport {
  context: string;
  message: string;
  stack?: string;
}

export function toErrorReport(context: string, err: unknown): ErrorReport {
  if (err instanceof Error) {
    return { context, message: err.message, stack: err.stack };
  }
  return { context, message: String(err) };
}
