/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { app, session as electronSession, Session } from 'electron';
import { existsSync } from 'node:original-fs';
import { join, extname, basename, resolve, isAbsolute } from 'node:path';
import { DownloadManager } from '@/application/interfaces/downloadManager';

/**
 * Resolve a non-colliding save path inside `dir` for `filename`, browser-style:
 * `a.txt`, then `a (1).txt`, `a (2).txt`, … `exists` is injected so the core
 * logic stays testable without touching the real filesystem.
 */
export function resolveUniqueSavePath(dir: string, filename: string, exists: (p: string) => boolean): string {
  const first = join(dir, filename);
  if (!exists(first)) {
    return first;
  }
  const ext = extname(filename);
  const base = basename(filename, ext);
  let n = 1;
  let candidate: string;
  do {
    candidate = join(dir, `${base} (${n})${ext}`);
    n += 1;
  } while (exists(candidate));
  return candidate;
}

/**
 * Routes all downloads (from the app window and every <webview> partition) to a
 * fixed folder instead of prompting with a save dialog each time. Defaults to
 * the OS Downloads folder; `setDownloadDir` overrides it (empty or a relative
 * path restores the default). Filename collisions get a ` (n)` suffix. A relative path would resolve against the
 * process's current folder, which may be the install folder or a system one.
 */
export function createDownloadManager(): DownloadManager {
  let customDir = '';
  const targetDir = () => (customDir.trim() !== '' && isAbsolute(customDir) ? customDir : app.getPath('downloads'));
  const reservedPaths = new Set<string>();
  const pathKey = (path: string) => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);

  /**
   * A failure leaves the download to Electron's own save dialog. Every later session is attached too
   * (`session-created`): a webview partition is created when its webview first loads.
   */
  const attach = (ses: Session) => {
    ses.on('will-download', (_event, item) => {
      let reserved: string | undefined;
      try {
        const path = resolveUniqueSavePath(targetDir(), item.getFilename(), candidate =>
          reservedPaths.has(pathKey(candidate)) || existsSync(candidate));
        const key = pathKey(path);
        reserved = key;
        reservedPaths.add(key);
        item.setSavePath(path);
        item.once('done', () => { reservedPaths.delete(key); });
      } catch {
        if (reserved !== undefined) {
          reservedPaths.delete(reserved);
        }
      }
    });
  };

  attach(electronSession.defaultSession);
  app.on('session-created', attach);

  return {
    setDownloadDir: (dir) => { customDir = typeof dir === 'string' ? dir : ''; }
  };
}
