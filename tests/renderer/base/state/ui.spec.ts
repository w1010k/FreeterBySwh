/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createUiState, EditTogglePos, isTopBarMerged } from '@/base/state/ui';
import { currentAppStateVersion, mergeAppStateWithPersistentAppState, migrateAppState, PersistentAppState } from '@/base/state/app';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';

describe('createUiState()', () => {
  it('starts a new install with one bar at the top: the Top Bar merged in, its widgets on the left', () => {
    const ui = createUiState();
    expect(ui.topBar).toBe(true);
    expect(ui.appConfig.workflowBarPos).toBe('top');
    expect(ui.appConfig.mergeTopBar).toBe(true);
    expect(ui.appConfig.mergedTopBarSide).toBe('left');
    expect(isTopBarMerged(ui)).toBe(true);
  });

  it('keeps the Edit Mode toggle at the right end of the tab bar', () => {
    expect(createUiState().editTogglePos).toBe(EditTogglePos.TabBarRight);
  });

  it('lets saved settings win over the new defaults', () => {
    const defaults = fixtureAppState({ ui: createUiState() });
    const saved = {
      ui: {
        topBar: false,
        appConfig: { ...defaults.ui.appConfig, workflowBarPos: 'left', mergeTopBar: false, mergedTopBarSide: 'right' }
      }
    } as unknown as PersistentAppState;
    const merged = mergeAppStateWithPersistentAppState(defaults, saved);
    expect(merged.ui.topBar).toBe(false);
    expect(merged.ui.appConfig.workflowBarPos).toBe('left');
    expect(merged.ui.appConfig.mergeTopBar).toBe(false);
    expect(merged.ui.appConfig.mergedTopBarSide).toBe('right');
  });
});

describe('migrateAppState() to version 4 (the 16x8 grid)', () => {
  const rect = { x: 8, y: 4, w: 4, h: 2 };
  const migrate = (ver: number, workflows: unknown) => {
    const saved = { entities: { projects: {}, workflows }, ui: { appConfig: createUiState().appConfig } };
    return migrateAppState(saved, ver).entities.workflows as Record<string, unknown>;
  };
  const saved = () => ({ W: { id: 'W', settings: { name: 'Work' }, layout: [{ id: 'L', widgetId: 'WGT', rect }] } });

  it('is the current version', () => {
    expect(currentAppStateVersion).toBe(4);
  });

  it.each([2, 3])('halves the layouts of version %i data, saved on the 32x16 grid', ver => {
    expect(migrate(ver, saved())).toEqual({
      W: { id: 'W', settings: { name: 'Work' }, layout: [{ id: 'L', widgetId: 'WGT', rect: { x: 4, y: 2, w: 2, h: 1 } }] }
    });
  });

  it('leaves version 1 data alone, which was saved on the 16x8 grid', () => {
    expect(migrate(1, saved())).toMatchObject({ W: { layout: [{ rect }] } });
  });

  it('keeps damaged workflows and drops layout items without a usable rect', () => {
    const layout = [null, { id: 'X', widgetId: 'X' }, { id: 'Y', widgetId: 'Y', rect: { ...rect, w: null } }, ...saved().W.layout];
    expect(migrate(3, { N: null, M: { id: 'M' }, W: { id: 'W', layout } })).toEqual({
      N: null, M: { id: 'M' }, W: { id: 'W', layout: [{ id: 'L', widgetId: 'WGT', rect: { x: 4, y: 2, w: 2, h: 1 } }] }
    });
  });

  it('does not throw when the workflows are missing', () => {
    expect(() => migrate(3, undefined)).not.toThrow();
  });
});

describe('migrateAppState() to version 3 (the new layout defaults)', () => {
  const load = (savedUi: object, ver = 2) => {
    const saved = { entities: {}, ui: savedUi } as unknown as PersistentAppState;
    return mergeAppStateWithPersistentAppState(fixtureAppState({ ui: createUiState() }), migrateAppState(saved, ver)).ui;
  };
  const savedAppConfig = () => {
    const { mergeTopBar: _m, mergedTopBarSide: _s, ...rest } = createUiState().appConfig;
    return rest;
  };

  it('keeps the side of a merge turned on in 2.8.0-swh.32 to .34 (saved without mergedTopBarSide) on the right', () => {
    const ui = load({ topBar: true, appConfig: { ...savedAppConfig(), workflowBarPos: 'top', mergeTopBar: true } });
    expect(ui.appConfig.mergeTopBar).toBe(true);
    expect(ui.appConfig.mergedTopBarSide).toBe('right');
  });

  it('does not turn the merge on for data saved before it existed (2.8.0-swh.31 or older)', () => {
    const ui = load({ topBar: true, appConfig: { ...savedAppConfig(), workflowBarPos: 'top' } });
    expect(isTopBarMerged(ui)).toBe(false);
    expect(ui.appConfig.mergedTopBarSide).toBe('right');
  });

  it('gives a missing Top Bar flag and bar position the old defaults (hidden, left)', () => {
    const { workflowBarPos: _p, ...appConfig } = savedAppConfig();
    const ui = load({ appConfig });
    expect(ui.topBar).toBe(false);
    expect(ui.appConfig.workflowBarPos).toBe('left');
  });

  it('keeps saved values', () => {
    const ui = load({ topBar: true, appConfig: { ...savedAppConfig(), workflowBarPos: 'top', mergeTopBar: true, mergedTopBarSide: 'left' } });
    expect(ui.appConfig.mergedTopBarSide).toBe('left');
    expect(isTopBarMerged(ui)).toBe(true);
  });

  it('leaves version 3 data to the new defaults', () => {
    const ui = load({ appConfig: savedAppConfig() }, 3);
    expect(ui.appConfig.mergeTopBar).toBe(true);
    expect(ui.appConfig.mergedTopBarSide).toBe('left');
  });
});
