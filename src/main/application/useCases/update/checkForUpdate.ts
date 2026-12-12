/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReleaseProvider } from '@/application/interfaces/releaseProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { DataStorage } from '@common/application/interfaces/dataStorage';

const versionPattern = /^v?(\d+)\.(\d+)\.(\d+)(?:-swh\.(\d+))?$/;

function parseVersion(v: string): number[] | null {
  const m = versionPattern.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 0)] : null;
}

/** True when `latest` is a later release than `current`. False when either does not look like a release version. */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return a[i] > b[i];
    }
  }
  return false;
}

/** appDataStorage key: the last version the user was told about. */
export const updateNotifiedKey = 'update-notified';

interface Deps {
  releaseProvider: ReleaseProvider;
  appDataStorage: DataStorage;
  shellProvider: ShellProvider;
  currentVersion: string;
  /** Shows an OS notification; `onClick` runs when the user clicks it. False when it could not be shown. */
  notify: (title: string, body: string, onClick: () => void) => boolean;
  releasePageUrl: (tag: string) => string;
}

export function createCheckForUpdateUseCase({ releaseProvider, appDataStorage, shellProvider, currentVersion, notify, releasePageUrl }: Deps) {
  return async function checkForUpdateUseCase(): Promise<void> {
    try {
      const tag = await releaseProvider.getLatestTag();
      if (!isNewerVersion(tag, currentVersion)) {
        return;
      }
      const version = tag.replace(/^v/, '');
      if (await appDataStorage.getText(updateNotifiedKey) === version) {
        return;
      }
      const shown = notify(
        `AceDeck ${version} is available`,
        `You have ${currentVersion}. Click to open the download page.`,
        () => { shellProvider.openExternal(releasePageUrl(tag)); }
      );
      if (shown) {
        await appDataStorage.setText(updateNotifiedKey, version);
      }
    } catch {
      // Nothing to do: the next check tries again.
    }
  }
}

export type CheckForUpdateUseCase = ReturnType<typeof createCheckForUpdateUseCase>;
