/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { execFileSync } from 'node:child_process';

/** Output of `reg query <args>` (Windows), or undefined when the key or value is not there or cannot be read. */
export type QueryRegistry = (args: string[]) => string | undefined;

export const queryRegistry: QueryRegistry = args => {
  try {
    return execFileSync('reg', ['query', ...args], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  } catch {
    return undefined;
  }
};
