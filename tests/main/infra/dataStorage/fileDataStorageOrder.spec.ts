/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const mockReleases: Array<() => void> = [];
/**
 * The "disk" is this one value. Every write of a temp file is held until the test releases it, so the test decides when
 * the bytes land and what a read issued meanwhile gives.
 */
let mockDisk = 'old';
jest.mock('node:fs/promises', () => ({
  mkdir: jest.fn(async () => undefined),
  readFile: jest.fn(async () => mockDisk),
  open: jest.fn(async () => ({
    writeFile: (data: string) => new Promise<void>(resolve => {
      mockReleases.push(() => {
        mockDisk = data;
        resolve();
      });
    }),
    sync: async () => undefined,
    close: async () => undefined,
  })),
  rename: jest.fn(async () => undefined),
}));
jest.mock('node:original-fs', () => ({ existsSync: () => false }), { virtual: true });

import { readFile } from 'node:fs/promises';
import { createFileDataStorage } from '@/infra/dataStorage/fileDataStorage';

describe('FileDataStorage operation order', () => {
  it('should make a read issued right after a write wait for that write', async () => {
    const storage = await createFileDataStorage('string', 'dir');
    const write = storage.setText('sheet', 'new');
    const read = storage.getText('sheet');
    await new Promise(resolve => setImmediate(resolve));
    expect(mockReleases).toHaveLength(1);

    mockReleases[0]();
    await write;
    expect(await read).toBe('new');
  });
});

describe('FileDataStorage reads of a locked file', () => {
  const failWith = (code: string) => Object.assign(new Error(code), { code });
  const readFileMock = jest.mocked(readFile);

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    readFileMock.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('should read again after a temporary lock', async () => {
    const storage = await createFileDataStorage('string', 'dir');
    readFileMock.mockRejectedValueOnce(failWith('EBUSY')).mockRejectedValueOnce(failWith('EPERM')).mockResolvedValueOnce('text');
    expect(await storage.getText('note')).toBe('text');
    expect(readFileMock).toHaveBeenCalledTimes(3);
  });

  it.each([['EBUSY', 4], ['EIO', 1]])('should pass a lasting %s on after %d reads', async (code, reads) => {
    const storage = await createFileDataStorage('string', 'dir');
    const error = failWith(code);
    for (let i = 0; i < reads; i++) {
      readFileMock.mockRejectedValueOnce(error);
    }
    await expect(storage.getText('note')).rejects.toBe(error);
    expect(readFileMock).toHaveBeenCalledTimes(reads);
  });
});
