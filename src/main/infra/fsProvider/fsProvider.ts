/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { stat, readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { homedir } from 'node:os';
import { FsProvider } from '@/application/interfaces/fsProvider';

const imageMimeByExt: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
};
/** Checked before the file is read, so that a huge one is not loaded into the memory of main. */
const maxImageBytes = 20 * 1024 * 1024;

export function createFsProvider(): FsProvider {
  return {
    getHomeDir: () => homedir(),
    getImageDataUrl: async (path): Promise<string | null> => {
      const mime = imageMimeByExt[extname(path).toLowerCase()];
      if (!mime) {
        return null;
      }
      try {
        if ((await stat(path)).size > maxImageBytes) {
          return null;
        }
        const buf = await readFile(path);
        return `data:${mime};base64,${buf.toString('base64')}`;
      } catch {
        return null;
      }
    },
  }
}
