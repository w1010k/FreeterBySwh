/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {createRoot} from 'react-dom/client';
import { init } from './init';
import { logError, logGlobalErrors } from '@/infra/errorLog/errorLog';

/** The log lies next to freeter-data, the folder Open Data Folder opens, so the text says "one level up". */
function showStartupError(err: unknown) {
  const container = document.getElementById('app') ?? document.body;
  const title = document.createElement('p');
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
