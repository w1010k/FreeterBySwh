/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AppDataBackup, BackupInfo } from '@/application/interfaces/appDataBackup';
import { tmpSuffix } from '@/infra/utils/atomicFile';

/** Written into every backup folder; a folder without it is not offered for restore. */
export const backupMarkerFile = 'freeter-backup.json';
const backupKind = 'AceDeck backup';
/**
 * Also the kinds written under the earlier names: Freeter-SWH (up to 2.8.0-swh.32) and Acedeck, as it was spelled in
 * 2.8.0-swh.33. The content is the same. D86.
 */
const readableBackupKinds: readonly string[] = [backupKind, 'Freeter-SWH backup', 'Acedeck backup'];

/** Not `telemetry`: it is tens of MB and belongs to this PC. */
export const backedUpEntries = ['app', 'shared', 'widgets', 'window'] as const;

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const isNotFound = (err: unknown) => (err as NodeJS.ErrnoException)?.code === 'ENOENT';

/**
 * Copies a folder that the running app keeps writing to. Widget data is saved by writing `<key>.tmp` and renaming it,
 * and items can be deleted meanwhile: temporary files are skipped, and a file or folder that is gone by the time it is
 * copied is left out instead of failing the whole backup.
 */
async function copyLive(from: string, to: string): Promise<void> {
  let isDir: boolean;
  try {
    isDir = (await stat(from)).isDirectory();
  } catch (err) {
    if (isNotFound(err)) {
      return;
    }
    throw err;
  }
  if (!isDir) {
    try {
      await copyFile(from, to);
    } catch (err) {
      if (!isNotFound(err)) {
        throw err;
      }
    }
    return;
  }
  let names: string[];
  try {
    names = await readdir(from);
  } catch (err) {
    if (isNotFound(err)) {
      return;
    }
    throw err;
  }
  await mkdir(to, { recursive: true });
  for (const name of names) {
    if (!name.endsWith(tmpSuffix)) {
      await copyLive(join(from, name), join(to, name));
    }
  }
}

export function createAppDataBackup(): AppDataBackup {
  return {
    /**
     * Made without `recursive`, so that a folder that exists is an error and no older backup gets mixed in. The marker
     * comes last: a backup that broke off (a full disk) has none and cannot be restored. What it left is deleted, as it
     * could be taken for real data.
     */
    async write(appDataDir, targetDir, info) {
      await mkdir(targetDir);
      try {
        for (const entry of backedUpEntries) {
          await copyLive(join(appDataDir, entry), join(targetDir, entry));
        }
        await writeFile(join(targetDir, backupMarkerFile), JSON.stringify({ kind: backupKind, ...info }, null, 2));
      } catch (err) {
        await rm(targetDir, { recursive: true, force: true }).catch(() => undefined);
        throw err;
      }
    },

    async readInfo(backupDir) {
      try {
        const data: unknown = JSON.parse(await readFile(join(backupDir, backupMarkerFile), 'utf8'));
        if (typeof data !== 'object' || data === null) {
          return null;
        }
        const { kind, version, createdAt } = data as Record<string, unknown>;
        return typeof kind === 'string' && readableBackupKinds.includes(kind) && typeof version === 'string' && typeof createdAt === 'string'
          ? { version, createdAt } satisfies BackupInfo
          : null;
      } catch {
        return null;
      }
    },

    /**
     * No restore is better than half of one: on an error everything goes back, and each step back is tried even if
     * another fails.
     */
    async apply(appDataDir, backupDir, asideDir) {
      await mkdir(asideDir, { recursive: true });
      const movedAside: string[] = [];
      const copiedIn: string[] = [];
      try {
        for (const entry of backedUpEntries) {
          const current = join(appDataDir, entry);
          if (await exists(current)) {
            await rename(current, join(asideDir, entry));
            movedAside.push(entry);
          }
          const fromBackup = join(backupDir, entry);
          if (await exists(fromBackup)) {
            copiedIn.push(entry);
            await cp(fromBackup, current, { recursive: true });
          }
        }
      } catch (err) {
        let putBack = true;
        for (const entry of copiedIn) {
          await rm(join(appDataDir, entry), { recursive: true, force: true }).catch(() => { putBack = false; });
        }
        for (const entry of movedAside) {
          await rename(join(asideDir, entry), join(appDataDir, entry)).catch(() => { putBack = false; });
        }
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(putBack
          ? `${message}. The current data was kept.`
          : `${message}. Some current data could not be put back; it is in ${asideDir}.`);
      }
    },

    async setPending(pendingFile, backupDir) {
      await writeFile(pendingFile, JSON.stringify({ backupDir }));
    },

    /**
     * The request is taken once, so that a failed restore does not run at every start. When the file cannot be removed
     * (locked) it throws and nothing is restored: the restore would run again at each start.
     */
    async takePending(pendingFile) {
      let text: string;
      try {
        text = await readFile(pendingFile, 'utf8');
      } catch {
        return null;
      }
      await rm(pendingFile, { force: true });
      try {
        const { backupDir } = JSON.parse(text) as { backupDir?: unknown };
        return typeof backupDir === 'string' ? backupDir : null;
      } catch {
        return null;
      }
    }
  };
}
