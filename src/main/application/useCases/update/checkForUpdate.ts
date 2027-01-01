/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReleaseProvider } from '@/application/interfaces/releaseProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { DataStorage } from '@common/application/interfaces/dataStorage';

/** A version without the suffix (upstream, 2.8.0) counts as fork release 0. */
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

/**
 * Never rejects: it runs from a timer, and the next check tries again (offline, blocked, rate limited, repository
 * error). The tag comes from the network, so only one that looks like a version is shown or put in a URL
 * (isNewerVersion). The version is recorded only when the notification was shown. D79.
 */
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
    // eslint-disable-next-line no-empty
    } catch {
    }
  }
}

export type CheckForUpdateUseCase = ReturnType<typeof createCheckForUpdateUseCase>;
