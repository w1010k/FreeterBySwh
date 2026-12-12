/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const mockReleases: Array<() => void> = [];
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
