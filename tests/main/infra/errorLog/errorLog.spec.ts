/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createErrorLog, errorLogMaxBytes, errorLogMaxPerMinute } from '@/infra/errorLog/errorLog';

let dirPath: string;
let filePath: string;

beforeEach(async () => {
  dirPath = await mkdtemp(join(tmpdir(), 'freeter-error-log-'));
  filePath = join(dirPath, 'logs', 'error.log');
});

afterEach(async () => {
  await rm(dirPath, { recursive: true, force: true });
});

describe('createErrorLog', () => {
  it('should create the folder and append a line with time, source, context, message and the indented stack', async () => {
    const log = createErrorLog(filePath, () => Date.UTC(2026, 11, 11, 1, 2, 3));

    await log.write('main', { context: 'ipc freeter:x', message: 'boom', stack: 'Error: boom\n  at f' });
    await log.write('renderer', { context: 'startup', message: 'second' });

    expect(await readFile(filePath, 'utf8')).toBe(
      '2026-12-11T01:02:03.000Z [main] ipc freeter:x: boom\n' +
      '    Error: boom\n' +
      '      at f\n' +
      '2026-12-11T01:02:03.000Z [renderer] startup: second\n'
    );
  });

  it('should move a full file to error.old.log, replacing the previous one, and start a new file', async () => {
    const log = createErrorLog(filePath, () => 0);
    await log.write('main', { context: 'c', message: 'first' });
    await writeFile(join(dirPath, 'logs', 'error.old.log'), 'stale');
    await writeFile(filePath, 'x'.repeat(errorLogMaxBytes - 10));

    await log.write('main', { context: 'c', message: 'next' });

    expect(await readFile(join(dirPath, 'logs', 'error.old.log'), 'utf8')).toBe('x'.repeat(errorLogMaxBytes - 10));
    expect(await readFile(filePath, 'utf8')).toBe('1970-01-01T00:00:00.000Z [main] c: next\n');
  });

  it('should drop entries past the per-minute limit and note the drop count with the next kept entry', async () => {
    let time = 0;
    const log = createErrorLog(filePath, () => time);
    for (let i = 0; i < errorLogMaxPerMinute + 3; i++) {
      await log.write('main', { context: 'c', message: `m${i}` });
    }
    time = 60_000;
    await log.write('main', { context: 'c', message: 'after' });

    const lines = (await readFile(filePath, 'utf8')).trimEnd().split('\n');
    expect(lines).toHaveLength(errorLogMaxPerMinute + 2);
    expect(lines[errorLogMaxPerMinute - 1]).toContain(`m${errorLogMaxPerMinute - 1}`);
    expect(lines[errorLogMaxPerMinute]).toContain('[log] 3 earlier main entries dropped');
    expect(lines[errorLogMaxPerMinute + 1]).toContain('after');
  });

  it('should keep separate per-minute limits for main and renderer', async () => {
    const log = createErrorLog(filePath, () => 0);
    for (let i = 0; i < errorLogMaxPerMinute + 5; i++) {
      await log.write('renderer', { context: 'c', message: `r${i}` });
    }

    await log.write('main', { context: 'c', message: 'main entry' });

    expect(await readFile(filePath, 'utf8')).toContain('[main] c: main entry');
  });

  it('should write context and message on one line', async () => {
    const log = createErrorLog(filePath, () => 0);

    await log.write('renderer', { context: 'a\nb', message: 'x\r\n1970-01-01T00:00:00.000Z [main] forged' });

    expect(await readFile(filePath, 'utf8')).toBe('1970-01-01T00:00:00.000Z [renderer] a b: x 1970-01-01T00:00:00.000Z [main] forged\n');
  });

  it('should keep appending when error.old.log cannot be replaced', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const fs = jest.requireActual<typeof import('node:fs/promises')>('node:fs/promises');
    const rename = jest.spyOn(fs, 'rename').mockRejectedValue(Object.assign(new Error('locked'), { code: 'EPERM' }));
    const log = createErrorLog(filePath, () => 0);
    await log.write('main', { context: 'c', message: 'first' });
    await writeFile(filePath, 'x'.repeat(errorLogMaxBytes));

    await log.write('main', { context: 'c', message: 'next' });
    await log.write('main', { context: 'c', message: 'after' });

    const text = await readFile(filePath, 'utf8');
    expect(text.endsWith('[main] c: next\n1970-01-01T00:00:00.000Z [main] c: after\n')).toBe(true);
    expect(rename).toHaveBeenCalled();
    rename.mockRestore();
    consoleError.mockRestore();
  });

  it('should resolve and keep working when a write fails', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    // A file where the folder should be makes mkdir fail.
    await writeFile(join(dirPath, 'logs'), '');
    const log = createErrorLog(filePath, () => 0);

    await expect(log.write('main', { context: 'c', message: 'm' })).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
