/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { contextBridge, ipcRenderer } from 'electron';

const channel = 'webpage-ai-sandbox';

contextBridge.exposeInMainWorld('sandbox', {
  send: (message: unknown) => ipcRenderer.send(channel, message),
  onMessage: (listener: (message: unknown) => void) => { ipcRenderer.on(channel, (_event, message) => listener(message)); }
});
