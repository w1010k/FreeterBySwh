/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  WindowState, prepareWindowState, createPersistentWindowState, mergeWindowStateWithPersistentWindowState, PersistentWindowState, isPersistentWindowState,
  isWindowPositionVisible
} from '@/base/state/window';
import { fixtureWindowState } from '@tests/base/state/fixtures/windowState';

describe('WindowState', () => {
  describe('prepareWindowState', () => {
    it('should return the state without changes', async () => {
      const state = fixtureWindowState({});

      const gotState = prepareWindowState(state);

      expect(gotState).toEqual(state);
    })
  })

  describe('createPersistentWindowState', () => {
    it('should return the state without changes', async () => {
      const state = fixtureWindowState({});

      const gotState = createPersistentWindowState(state);

      expect(gotState).toEqual(state);
    })
  })

  describe('mergeWindowStateWithPersistentWindowState', () => {
    it('correctly merges WindowState with all PersistentWindowState props', () => {
      const state = fixtureWindowState({
        isFull: false,
        x: 55
      })
      const persistentState: PersistentWindowState = {
        ...state,
        isFull: true,
        x: 77
      }
      const expectState: WindowState = {
        ...state,
        ...persistentState
      }

      const gotState = mergeWindowStateWithPersistentWindowState(state, persistentState);

      expect(gotState).toEqual(expectState);
    })
  })

  describe('isPersistentWindowState', () => {
    it('should return true for a well-formed state', () => {
      expect(isPersistentWindowState(fixtureWindowState({}))).toBe(true);
    })

    it('should return false when a numeric field is missing', () => {
      const { x: _x, ...rest } = fixtureWindowState({});
      expect(isPersistentWindowState(rest as PersistentWindowState)).toBe(false);
    })

    it('should return false when a boolean field has the wrong type', () => {
      const bad = { ...fixtureWindowState({}), isFull: 'nope' } as unknown as PersistentWindowState;
      expect(isPersistentWindowState(bad)).toBe(false);
    })
  })

  describe('isWindowPositionVisible', () => {
    const primary = { x: 0, y: 0, width: 1920, height: 1040 };
    const left = { x: -1920, y: 0, width: 1920, height: 1040 };

    it.each([
      ['inside the primary screen', { x: 100, y: 100, w: 1200 }, [primary], true],
      ['on a second screen that is still attached', { x: -1500, y: 50, w: 1200 }, [primary, left], true],
      ['on a second screen that was detached', { x: -1500, y: 50, w: 1200 }, [primary], false],
      ['with only a sliver of the top strip on screen', { x: -1150, y: 50, w: 1200 }, [primary], false],
      ['maximized on a second screen, its frame above the screen top', { x: -1928, y: -8, w: 1936 }, [primary, left], true],
      ['with the top strip above the screen', { x: 100, y: -200, w: 1200 }, [primary], false],
      ['with the top strip below the screen bottom', { x: 100, y: 1020, w: 1200 }, [primary], false],
      ['with no screens', { x: 100, y: 100, w: 1200 }, [], false],
    ])('handles a window %s', (_label, state, areas, expected) => {
      expect(isWindowPositionVisible(state, areas)).toBe(expected);
    });
  })
})
