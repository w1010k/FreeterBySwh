/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ErrorReport } from '@common/base/errorReport';

export type ErrorSource = 'main' | 'renderer';

export interface ErrorLog {
  /** Appends the report to the log file. Never rejects: a failed write goes to the console only. */
  write(source: ErrorSource, report: ErrorReport): Promise<void>;
}
