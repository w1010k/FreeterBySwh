import { resolve } from "node:path";

// Changed for AceDeck: the host always sets the state folder, and no `.env`
// file or skill folder is read.
export function agentWorkspace() {
  return runtimeStateDir();
}

/** Folder of the state kept between rounds: Page ledgers and downloads. */
export function runtimeStateDir() {
  const dir = process.env.EGO_BROWSER_STATE_DIR;
  if (!dir) throw new Error("EGO_BROWSER_STATE_DIR is not set");
  return resolve(dir);
}

export function loadEnv() {}
