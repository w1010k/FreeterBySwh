/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { StateInStore } from '@common/application/interfaces/store';
import { createStore } from '@common/data/store';
import { fixtureStateStorageWithInvalidData, fixtureStateStorageWithNoData, fixtureStateStorageWithValidData } from '@testscommon/data/fixtures/stateStorage';
import { createVersionedObject } from '@common/base/versionedObject';
import { createStateStorage } from '@common/data/stateStorage';
import { createInMemoryDataStorage } from '@common/infra/dataStorage/inMemoryDataStorage';
import { withJson } from '@common/infra/dataStorage/withJson';

describe('Store', () => {
  describe('createStore', () => {
    it('starts with defaults but never overwrites the stored data, when the loaded state cannot be prepared', async () => {
      const stored = JSON.stringify(createVersionedObject({ widgets: { w1: null } }, 1));
      const dataStorage = withJson(createInMemoryDataStorage({ app: stored }));
      const stateStorage = createStateStorage<{ widgets: object }, { widgets: object }>(dataStorage, 'app', 1, 0, d => d as { widgets: object }, d => d);
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const prepare = (st: StateInStore<{ widgets: object }>) => {
        for (const w of Object.values(st.widgets)) {
          (w as { type: string }).type.toString();
        }
        return st;
      };
      const ready = new Promise<void>(resolve => {
        const [store] = createStore({ stateStorage }, { widgets: {} }, prepare, (st, ps) => ({ ...st, ...ps }), () => {
          store.set({ widgets: { w2: { type: 'note' } } });
          store.flush();
          resolve();
        });
      });
      await ready;

      expect(await dataStorage.getText('app')).toBe(stored);
      consoleError.mockRestore();
    })

    it('should create a store with an init state with isLoading=true, before loading data from StateStorage', () => {
      const initState = { state: 'init state' };
      const persState = { state: 'persistent state' };
      const [store] = createStore({
        stateStorage: fixtureStateStorageWithValidData(persState),
      }, initState, s => s, s => s);

      expect(store.get()).toEqual({
        ...initState,
        isLoading: true
      });
    })

    it('should call an onStoreReady callback, when the store is ready', done => {
      const initState = { state: 'init state' };
      createStore({
        stateStorage: fixtureStateStorageWithValidData({})
      }, initState, s => s, s => s, () => {
        done();
      });
    })

    it('should merge the state with the data loaded from StateStorage using the merge function, prepare the state for app use with the prepare function and remove isLoading', done => {
      const initState = { state: 'init state', notPersKey: 'not persistent value', propReqPrep: '' };
      const persState = { state: 'persistent state' };
      const prepProps = { propReqPrep: 'prop after prep' };
      const merge = jest.fn((s: typeof initState, ps: typeof persState) => ({ ...s, ...ps }));
      const prepare = jest.fn((s: typeof initState) => ({ ...s, ...prepProps }));
      const [store] = createStore({
        stateStorage: fixtureStateStorageWithValidData(persState),
      }, initState, prepare, merge, () => {
        try {
          expect(store.get()).toEqual({
            ...initState,
            ...persState,
            ...prepProps
          });
          expect(merge).toHaveBeenCalled();
          expect(prepare).toHaveBeenCalled();
          done();
        } catch (error) {
          done(error);
        }
      });
    })

    it('should keep init state, if StateStorage is empty', done => {
      const initState = { state: 'init state' };
      const [store] = createStore({
        stateStorage: fixtureStateStorageWithNoData(),
      }, initState, s => s, s => s, () => {
        try {
          expect(store.get()).toEqual(initState);
          done();
        } catch (error) {
          done(error);
        }
      });
    })

    it('should keep init state, if StateStorage has invalid data', done => {
      const initState = { state: 'init state' };
      /**
       * A merge that really joins the two: with one that ignores the stored state, the test would pass although
       * loadState let the invalid data through.
       */
      const merge = (s: typeof initState, ps: object) => ({ ...s, ...ps });
      const [store] = createStore({
        stateStorage: fixtureStateStorageWithInvalidData({ 'invalid': 'data' })
      }, initState, s => s, merge, () => {
        try {
          expect(store.get()).toEqual(initState);
          done();
        } catch (error) {
          done(error);
        }
      });
    })
  })
  describe('get', () => {
    it('should return current app state', done => {
      const testState = { state: 'test state' };

      const [store] = createStore({
        stateStorage: fixtureStateStorageWithNoData(),
      }, testState, s => s, s => s, () => {
        try {
          expect(store.get()).toEqual(testState);
          done();
        } catch (e) {
          done(e);
        }
      });
    })
  })

  describe('set', () => {
    it('should not update state, when Store is not ready', done => {
      const initState = { state: 'init state' }
      const [store] = createStore({
        stateStorage: fixtureStateStorageWithNoData(),
      }, initState, s => s, s => s, () => {
        try {
          expect(store.get()).toEqual(initState);
          done();
        } catch (e) {
          done(e);
        }
      });

      const newState = { state: 'new state' }
      store.set(newState);

      expect(store.get()).toEqual({
        ...initState,
        isLoading: true
      });
    })

    it('should update the state in the store, when Store is ready', done => {
      const initState = { state: 'init state' }
      const stateStorage = fixtureStateStorageWithNoData();
      stateStorage.saveState = jest.fn();
      const [store] = createStore({
        stateStorage,
      }, initState, s => s, s => s, () => {
        const newState = { state: 'new state' }
        store.set(newState);
        try {
          expect(store.get()).toEqual(newState);
          done();
        } catch (e) {
          done(e);
        }
      });
    })

    it('should not saveState in StateStorage, when Store is not ready', () => {
      const stateStorage = fixtureStateStorageWithNoData();
      stateStorage.saveState = jest.fn();
      const [store] = createStore({
        stateStorage
      }, {}, s => s, s => s)

      const newState = { state: 'new state' } as StateInStore<object>;
      store.set(newState);

      expect(stateStorage.saveState).not.toHaveBeenCalled();
    })

    it('should save AppState into StateStorage, when Store is ready', done => {
      const stateStorage = fixtureStateStorageWithNoData();
      stateStorage.saveState = jest.fn();
      const [store] = createStore({
        stateStorage: stateStorage
      }, {}, s => s, s => s, () => {
        const newState = { state: 'new state' } as StateInStore<object>;
        store.set(newState);

        try {
          expect(stateStorage.saveState).toHaveBeenCalledTimes(1);
          expect(stateStorage.saveState).toHaveBeenCalledWith(newState);
          done();
        } catch (e) {
          done(e);
        }
      })
    })

    it('should not saveState, when the set does not change the state (no-op set)', done => {
      const initState = { state: 'init state' };
      const stateStorage = fixtureStateStorageWithNoData();
      stateStorage.saveState = jest.fn();
      const [store] = createStore({
        stateStorage,
      }, initState, s => s, s => s, () => {
        store.set({ ...initState });

        try {
          expect(stateStorage.saveState).not.toHaveBeenCalled();
          done();
        } catch (e) {
          done(e);
        }
      });
    })
  })

  describe('flush', () => {
    it('should flush the StateStorage', done => {
      const stateStorage = fixtureStateStorageWithNoData();
      stateStorage.flush = jest.fn();
      const [store] = createStore({
        stateStorage,
      }, {}, s => s, s => s, () => {
        store.flush();

        try {
          expect(stateStorage.flush).toHaveBeenCalledTimes(1);
          done();
        } catch (e) {
          done(e);
        }
      });
    })
  })

  describe('failed load', () => {
    it('should start with the init state and become ready, when loadState rejects', done => {
      const initState = { state: 'init state' };
      const stateStorage = fixtureStateStorageWithNoData();
      stateStorage.loadState = jest.fn(() => Promise.reject(new Error('load failed')));
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const [store] = createStore({
        stateStorage,
      }, initState, s => s, s => s, () => {
        try {
          expect(store.get()).toEqual(initState);
          done();
        } catch (e) {
          done(e);
        } finally {
          errSpy.mockRestore();
        }
      });
    })
  })














})
