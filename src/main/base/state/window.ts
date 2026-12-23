/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MigrateVersionedObject } from '@common/base/versionedObject';

export const currentWindowStateVersion = 1;

export interface WindowState {
  x: number;
  y: number;
  w: number;
  h: number;
  isMaxi: boolean;
  isMini: boolean;
  isFull: boolean;
}

export function prepareWindowState(windowState: WindowState): WindowState {
  return windowState;
}

export function createPersistentWindowState(windowState: WindowState): WindowState {
  return windowState;
}

export type PersistentWindowState = ReturnType<typeof createPersistentWindowState>;

export function isPersistentWindowState(state: PersistentWindowState): boolean {
  const s = state as Partial<PersistentWindowState>;
  return typeof s.x === 'number' && typeof s.y === 'number'
    && typeof s.w === 'number' && typeof s.h === 'number'
    && typeof s.isMaxi === 'boolean' && typeof s.isMini === 'boolean' && typeof s.isFull === 'boolean';
}

export function mergeWindowStateWithPersistentWindowState(
  windowState: WindowState,
  persistentWindowState: PersistentWindowState
): WindowState {
  return {
    ...windowState,
    ...persistentWindowState
  }
}

export interface ScreenArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

const minVisibleWidth = 100;
const minVisibleTop = 40;
const maxFrameOverhang = 16;

/**
 * Whether the window's top strip (where it is dragged from) is at least partly inside one of the screen areas.
 * A maximized Windows window sits a few pixels above its screen (its invisible frame), so a small overhang counts as inside.
 * False when the monitor the window was on is gone or the layout changed, so the saved position would open it off screen.
 */
export function isWindowPositionVisible(state: Pick<WindowState, 'x' | 'y' | 'w'>, areas: ScreenArea[]): boolean {
  return areas.some(a => {
    const overlapW = Math.min(state.x + state.w, a.x + a.width) - Math.max(state.x, a.x);
    return overlapW >= minVisibleWidth && state.y >= a.y - maxFrameOverhang && state.y <= a.y + a.height - minVisibleTop;
  });
}

export const migrateWindowState: MigrateVersionedObject<object, PersistentWindowState> = (data) => data as PersistentWindowState;
