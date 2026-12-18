/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFsProvider } from '@/infra/fsProvider/fsProvider';

let dirPath: string;

beforeEach(async () => {
  dirPath = await mkdtemp(join(tmpdir(), 'freeter-fs-'));
})

afterEach(async () => {
  await rm(dirPath, { recursive: true, force: true });
})

describe('FsProvider', () => {
  describe('getHomeDir()', () => {
    it('should return the OS home directory', () => {
      const provider = createFsProvider();

      expect(provider.getHomeDir()).toBe(homedir());
    })
  })

  describe('getImageDataUrl()', () => {
    it('should read a supported image as a base64 data URL with the mime from its extension', async () => {
      const provider = createFsProvider();
      const path = join(dirPath, 'bg.png');
      await writeFile(path, Buffer.from([1, 2, 3, 4]));

      expect(await provider.getImageDataUrl(path)).toBe(`data:image/png;base64,${Buffer.from([1, 2, 3, 4]).toString('base64')}`);
    })

    it('should return null for an unsupported extension (without reading the file)', async () => {
      const provider = createFsProvider();

      expect(await provider.getImageDataUrl(join(dirPath, 'note.txt'))).toBeNull();
    })

    it('should return null when the file does not exist', async () => {
      const provider = createFsProvider();

      expect(await provider.getImageDataUrl(join(dirPath, 'missing.png'))).toBeNull();
    })
  })

})
