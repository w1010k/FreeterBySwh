/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createVersionedObject, MigrateVersionedObject, VersionedObject } from '@common/base/versionedObject'
import { createStateStorage } from '@common/data/stateStorage'
import { withJson } from '@common/infra/dataStorage/withJson';
import { createInMemoryDataStorage } from '@common/infra/dataStorage/inMemoryDataStorage'

jest.useFakeTimers();

const stateKeyInDataStorage = 'state-key';

describe('StateStorage', () => {
  describe('loadState', () => {
    it('should keep a copy of data saved by a newer version before loading it, so saving here does not lose its new fields', async () => {
      const stored = JSON.stringify(createVersionedObject({ state: 'from v3', newField: 1 }, 3));
      const dataStorage = withJson(createInMemoryDataStorage({ [stateKeyInDataStorage]: stored }));
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, 2, 5000, d => d as { state: string }, s => s);

      await stateStorage.loadState();

      const keys = await dataStorage.getKeys();
      const backupKey = keys.find(k => k.startsWith(`${stateKeyInDataStorage}-newer-v3-`));
      expect(backupKey).toBeDefined();
      expect(await dataStorage.getText(backupKey!)).toBe(stored);
    })

    it('should keep a copy of data saved by an older version before migrating it', async () => {
      const stored = JSON.stringify(createVersionedObject({ state: 'from v1' }, 1));
      const dataStorage = withJson(createInMemoryDataStorage({ [stateKeyInDataStorage]: stored }));
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, 2, 5000, () => ({ state: 'migrated' }), s => s);

      expect(await stateStorage.loadState()).toEqual({ state: 'migrated' });
      expect(await dataStorage.getText(`${stateKeyInDataStorage}-old-v1`)).toBe(stored);
    })

    it('should return state from DataStorage as-is without calling the migrate function, when the stored version equals to the current one', async () => {
      const state = { state: 'test' };
      const migrate: MigrateVersionedObject<object, typeof state> = jest.fn(() => ({ state: 'migrate to state' }));
      const curVer = 1;
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          [stateKeyInDataStorage]: JSON.stringify(createVersionedObject(state, curVer))
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        migrate,
        state => state
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toEqual(state);
      expect(migrate).not.toHaveBeenCalled();
    })

    it('should migrate the state from DataStorage to the current version with the migrate function, when the stored version is outdated', async () => {
      const state = { state: 'test' };
      const migrateToState = { state: 'migrate to state' }
      const migrate: MigrateVersionedObject<object, typeof state> = jest.fn(() => migrateToState);
      const stateVer = 1;
      const curVer = 2;
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          [stateKeyInDataStorage]: JSON.stringify(createVersionedObject(state, stateVer))
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        migrate,
        state => state
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toEqual(migrateToState);
      expect(migrate).toHaveBeenCalled();
      expect(migrate).toHaveBeenCalledWith(state, 1);
    })

    it('should return null, when DataStorage does not have data with the specified state key', async () => {
      const curVer = 1;
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          ['no-such-key']: JSON.stringify(createVersionedObject({ state: 'test' }, curVer))
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        state => state,
        state => state
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toBeNull();
    })

    it('should return null, when DataStorage has an invalid VersionedObject', async () => {
      const curVer = 1;
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          [stateKeyInDataStorage]: JSON.stringify({})
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        state => state,
        state => state
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toBeNull();
    })

    it('should return null, when the unwrapped state fails the validatePersistentState guard', async () => {
      const curVer = 1;
      const validate = jest.fn(() => false);
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          [stateKeyInDataStorage]: JSON.stringify(createVersionedObject({ state: 'invalid' }, curVer))
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        state => state,
        state => state,
        validate
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toBeNull();
      expect(validate).toHaveBeenCalledWith({ state: 'invalid' });
    })

    it('should return the unwrapped state, when the validatePersistentState guard passes', async () => {
      const state = { state: 'valid' };
      const curVer = 1;
      const validate = jest.fn(() => true);
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          [stateKeyInDataStorage]: JSON.stringify(createVersionedObject(state, curVer))
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        s => s,
        s => s,
        validate
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toEqual(state);
      expect(validate).toHaveBeenCalledWith(state);
    })

    it('should return null, when the migrate function throws on corrupt data', async () => {
      const stateVer = 1;
      const curVer = 2;
      const migrate: MigrateVersionedObject<object, { state: string }> = () => { throw new Error('corrupt'); };
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage({
          [stateKeyInDataStorage]: JSON.stringify(createVersionedObject({ broken: true }, stateVer))
        })),
        stateKeyInDataStorage,
        curVer,
        5000,
        migrate,
        s => s
      )

      const gotState = await stateStorage.loadState();

      expect(gotState).toBeNull();
    })
  })

  describe('loadState backup', () => {
    it.each([
      ['older', 1],
      ['newer', 3],
    ])('should fail the load and block saves, when the copy of %s data cannot be written', async (_label, ver) => {
      const stored = JSON.stringify(createVersionedObject({ state: 'stored' }, ver));
      const dataStorage = createInMemoryDataStorage({ [stateKeyInDataStorage]: stored });
      const writes = jest.spyOn(dataStorage, 'setText').mockRejectedValue(new Error('EPERM'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const onError = jest.fn();
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, 2, 0, s => s, s => s, undefined, onError);

      await expect(stateStorage.loadState()).rejects.toThrow('EPERM');
      stateStorage.saveState({ state: 'defaults' });
      stateStorage.flush();

      expect(onError).toHaveBeenCalledWith('load', expect.any(Error));
      expect(writes).toHaveBeenCalledTimes(1);
      expect(await dataStorage.getText(stateKeyInDataStorage)).toBe(stored);
      consoleError.mockRestore();
    })

    it('should copy the text aside and still return the state, when a part of the state is left out', async () => {
      const stored = JSON.stringify(createVersionedObject({ state: 'partly damaged' }, 1));
      const dataStorage = createInMemoryDataStorage({ [stateKeyInDataStorage]: stored });
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, 1, 5000, s => s, s => s, undefined, undefined, () => true);

      expect(await stateStorage.loadState()).toEqual({ state: 'partly damaged' });

      const backupKeys = (await dataStorage.getKeys()).filter(key => key.startsWith(`${stateKeyInDataStorage}-corrupt-`));
      expect(backupKeys).toHaveLength(1);
      expect(await dataStorage.getText(backupKeys[0])).toBe(stored);
    })

    it('should copy unloadable text aside before falling back to defaults', async () => {
      const dataStorage = createInMemoryDataStorage({ [stateKeyInDataStorage]: '{"ver":1,"obj":{"trunc' });
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, 1, 5000, s => s, s => s);

      expect(await stateStorage.loadState()).toBeNull();

      const backupKeys = (await dataStorage.getKeys()).filter(key => key.startsWith(`${stateKeyInDataStorage}-corrupt-`));
      expect(backupKeys).toHaveLength(1);
      expect(await dataStorage.getText(backupKeys[0])).toBe('{"ver":1,"obj":{"trunc');
    })

    it('should not back up an empty file', async () => {
      const dataStorage = createInMemoryDataStorage({ [stateKeyInDataStorage]: '' });
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, 1, 5000, s => s, s => s);

      expect(await stateStorage.loadState()).toBeNull();

      expect(await dataStorage.getKeys()).toEqual([stateKeyInDataStorage]);
    })
  })

  describe('saveState', () => {
    it('should not push back a pending save when only non-persistent fields change', async () => {
      const dataStorage = withJson(createInMemoryDataStorage());
      const stateStorage = createStateStorage(
        dataStorage,
        stateKeyInDataStorage,
        1,
        5000,
        s => s,
        (s: { kept: string, runtimeOnly: string }) => ({ kept: s.kept })
      );

      stateStorage.saveState({ kept: 'layout', runtimeOnly: '00:59' });
      jest.advanceTimersByTime(3000);
      stateStorage.saveState({ kept: 'layout', runtimeOnly: '00:58' });
      jest.advanceTimersByTime(2000);

      expect((await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<object>).obj).toEqual({ kept: 'layout' });
    })

    it('should skip serializing when the persistent state factory returns the same object as last time', async () => {
      const toJSON = jest.fn(() => ({ kept: 'layout' }));
      const persistent = { toJSON };
      const stateStorage = createStateStorage(
        withJson(createInMemoryDataStorage()),
        stateKeyInDataStorage,
        1,
        5000,
        s => s,
        (_s: { runtimeOnly: string }) => persistent
      );

      stateStorage.saveState({ runtimeOnly: '00:59' });
      stateStorage.saveState({ runtimeOnly: '00:58' });
      jest.advanceTimersByTime(5000);
      stateStorage.saveState({ runtimeOnly: '00:57' });
      jest.advanceTimersByTime(5000);

      expect(toJSON).toHaveBeenCalledTimes(1);
    })

    it('should serialize once per write, not once per change, and write the latest state at most the delay after the first change', async () => {
      const dataStorage = withJson(createInMemoryDataStorage());
      const toJSONCalls: number[] = [];
      const stateStorage = createStateStorage(
        dataStorage,
        stateKeyInDataStorage,
        1,
        5000,
        s => s,
        (s: { width: number }) => ({ width: s.width, toJSON() { toJSONCalls.push(s.width); return { width: s.width }; } })
      );

      for (let width = 100; width < 160; width++) {
        stateStorage.saveState({ width });
        jest.advanceTimersByTime(50);
      }

      expect(toJSONCalls).toEqual([]);
      jest.advanceTimersByTime(2000);
      expect(toJSONCalls).toEqual([159]);
      expect((await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<object>).obj).toEqual({ width: 159 });
    })

    it('should immediately save the state if specified msecs cooldown = 0', async () => {
      const curVer = 1;
      const state = { state: 'test' };
      type State = typeof state;
      const dataStorage = withJson(createInMemoryDataStorage({
        [stateKeyInDataStorage]: JSON.stringify(createVersionedObject(state, curVer))
      }))
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, curVer, 0, s => s, s => s);
      const newState = { state: 'new state' };

      stateStorage.saveState(newState);

      expect((await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<State>).obj).toEqual(newState);
    })

    it('should ignore multiple saves in a row, and only save a last state after specified msecs cooldown', async () => {
      const curVer = 1;
      const state = { state: 'test' };
      type State = typeof state;
      const dataStorage = withJson(createInMemoryDataStorage({
        [stateKeyInDataStorage]: JSON.stringify(createVersionedObject(state, curVer))
      }))
      const stateStorage = createStateStorage(dataStorage, stateKeyInDataStorage, curVer, 5000, s => s, s => s);
      const initState = await stateStorage.loadState();
      const newState1 = { state: 'new state 1' };
      const newState2 = { state: 'new state 2' };
      const newState3 = { state: 'new state 3' };

      stateStorage.saveState(newState1);
      jest.advanceTimersByTime(1000);

      expect((await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<State>).obj).toEqual(initState);

      stateStorage.saveState(newState2);
      jest.advanceTimersByTime(1000);

      expect((await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<State>).obj).toEqual(initState);

      stateStorage.saveState(newState3);
      jest.advanceTimersByTime(5000);

      expect((await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<State>).obj).not.toEqual(initState);
    })
    it('should make a persistent version of State with the persistentStateFactory, wrap it into VersionedObject with a correct version and set a correct key-item value in DataStorage', async () => {
      const state = { state: 'test' };
      const persistentState = { state: 'persistent state' };
      const persistentStateFactory = jest.fn(() => persistentState)
      const curVer = 1;
      const dataStorage = withJson(createInMemoryDataStorage());
      const stateStorage = createStateStorage(
        dataStorage,
        stateKeyInDataStorage,
        curVer,
        5000,
        s => s,
        persistentStateFactory
      )

      stateStorage.saveState(state);

      jest.advanceTimersByTime(5000);

      const itemInStorage = await dataStorage.getJson(stateKeyInDataStorage) as VersionedObject<object>;
      expect(itemInStorage.ver).toBe(curVer);
      expect(itemInStorage.obj).toEqual(persistentState);
      expect(persistentStateFactory).toHaveBeenCalledTimes(1);
      expect(persistentStateFactory).toHaveBeenCalledWith(state);
    })
  })
})
