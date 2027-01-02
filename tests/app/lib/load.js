/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** Keeps the processors of this process busy: `node load.js <threads> <seconds>`. */
const { Worker, isMainThread, workerData } = require('node:worker_threads');

if (isMainThread) {
  const [threads, seconds] = process.argv.slice(2).map(Number);
  Array.from({ length: threads }, () => new Worker(__filename, { workerData: seconds }));
} else {
  const end = Date.now() + workerData * 1000;
  while (Date.now() < end) {
    continue;
  }
}
