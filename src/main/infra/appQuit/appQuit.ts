/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { within } from '@/infra/webpageAi/within';
import { app } from 'electron';

interface Deps {
  /** Starts the last saves and stops what runs besides the app. Called once. */
  stop: () => void;
  /** Resolves when no save is under way any more. */
  saved: () => Promise<unknown>;
  maxWaitMs?: number;
}

/**
 * Every way out of the running app comes by here. Electron kills the file operations that still run after `will-quit`, so a save
 * that was only started is lost. It waits no longer than `maxWaitMs`: a broken disk must not keep the app from quitting. D35.
 */
export function stopBeforeQuit({ stop, saved, maxWaitMs = 3000 }: Deps): void {
  let state: 'running' | 'saving' | 'done' = 'running';
  app.on('will-quit', async event => {
    if (state === 'done') {
      return;
    }
    event.preventDefault();
    if (state === 'saving') {
      return;
    }
    state = 'saving';
    try {
      stop();
    } catch (err) {
      console.error('Something could not be stopped before the quit.', err);
    }
    await within(saved(), maxWaitMs).catch(err => console.error('Could not wait for the saves.', err));
    state = 'done';
    app.quit();
  });
}
