/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {createRoot} from 'react-dom/client';
import { init } from './init';
import { logError, logGlobalErrors } from '@/infra/errorLog/errorLog';

function showStartupError(err: unknown) {
  const container = document.getElementById('app') ?? document.body;
  const title = document.createElement('p');
  // The log is next to freeter-data (the folder that Open Data Folder opens), not inside it.
  title.textContent = 'AceDeck could not start. The error was written to logs/error.log, '
    + 'one level above the folder that Open Data Folder opens.';
  const detail = document.createElement('pre');
  detail.textContent = err instanceof Error ? err.message : String(err);
  container.replaceChildren(title, detail);
  container.style.padding = '16px';
}

async function main() {
  const { App } = await init();

  const root = createRoot(document.getElementById('app') as HTMLElement, {
    // Setting this replaces React's default console output, so the console call stays.
    onCaughtError: (err, errorInfo) => {
      console.error(err, errorInfo.componentStack);
      logError('caught by error boundary', err);
    },
  });

  root.render(<App />);
}

logGlobalErrors(window);
main().catch(err => {
  console.error(err);
  logError('startup', err);
  showStartupError(err);
});
