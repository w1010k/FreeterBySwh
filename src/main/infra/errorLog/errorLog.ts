/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { appendFile, mkdir, rename, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ErrorLog, ErrorSource } from '@/application/interfaces/errorLog';
import { ErrorReport } from '@common/base/errorReport';

/** When a write would pass this size, the file becomes `<name>.old.log` (replacing the previous one). */
export const errorLogMaxBytes = 1024 * 1024;
/** A failing poll or a render loop must not flood the disk: per source, entries past this count per minute are only counted. */
export const errorLogMaxPerMinute = 20;

/** Keeps an entry header on one line, so a message cannot start what looks like another entry. */
function oneLine(text: string): string {
  return text.replace(/\r?\n/g, ' ');
}

function indent(text: string): string {
  return text.split('\n').map(line => `    ${line}`).join('\n');
}

export function createErrorLog(filePath: string, now: () => number = Date.now): ErrorLog {
  const oldFilePath = filePath.replace(/\.log$/, '') + '.old.log';
  // Separate limits, so a renderer flood cannot crowd out main entries (and the other way round).
  const limits: Record<ErrorSource, { windowStart: number; count: number; dropped: number }> = {
    main: { windowStart: 0, count: 0, dropped: 0 },
    renderer: { windowStart: 0, count: 0, dropped: 0 },
  };
  // Appends run one after another, so the size check and the rotation never race.
  let queue: Promise<void> = Promise.resolve();

  async function append(text: string) {
    await mkdir(dirname(filePath), { recursive: true });
    const size = await stat(filePath).then(s => s.size, () => 0);
    if (size > 0 && size + Buffer.byteLength(text) > errorLogMaxBytes) {
      // A locked error.old.log (an open viewer, antivirus) must not stop the log: keep appending past the cap.
      await rename(filePath, oldFilePath).catch(err => console.error('Failed to rotate the error log', err));
    }
    await appendFile(filePath, text, 'utf8');
  }

  return {
    write(source: ErrorSource, report: ErrorReport) {
      const time = now();
      const limit = limits[source];
      if (time - limit.windowStart >= 60_000) {
        limit.windowStart = time;
        limit.count = 0;
      }
      if (limit.count >= errorLogMaxPerMinute) {
        limit.dropped++;
        return queue;
      }
      limit.count++;

      const stamp = new Date(time).toISOString();
      let text = '';
      if (limit.dropped > 0) {
        text += `${stamp} [log] ${limit.dropped} earlier ${source} entries dropped (more than ${errorLogMaxPerMinute} per minute)\n`;
        limit.dropped = 0;
      }
      text += `${stamp} [${source}] ${oneLine(report.context)}: ${oneLine(report.message)}\n`;
      if (report.stack) {
        text += indent(report.stack) + '\n';
      }

      queue = queue
        .then(() => append(text))
        .catch(err => console.error('Failed to write the error log', err));
      return queue;
    }
  };
}
