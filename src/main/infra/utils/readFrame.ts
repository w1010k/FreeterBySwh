/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Reads a `WebFrameMain`, or finds one. Null when it is gone: every property of such a frame throws then, also right after
 * another one could be read, and an exception in an event handler of main shows the user an error window.
 */
export function readFrame<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}
