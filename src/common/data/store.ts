/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { StateInStore, Store } from '@common/application/interfaces/store';
import { StateStorage } from '@common/data/stateStorage';
import { createStore as zustandCreateStore } from 'zustand/vanilla';
import { subscribeWithSelector } from 'zustand/middleware';
import { shallow } from 'zustand/vanilla/shallow';

export function createStore<TState extends object, TPersistentState extends object>(
  deps: {
    stateStorage: StateStorage<TState, TPersistentState>;
  },
  initialState: TState,
  prepareState: (state: StateInStore<TState>) => StateInStore<TState>,
  mergeState: (state: TState, persistentState: TPersistentState) => TState,
  onStoreReady?: () => void
) {
  const { stateStorage } = deps;

  const zustandStore = zustandCreateStore(
    subscribeWithSelector(
      () => prepareState({ ...initialState, isLoading: true })
    )
  );
  const { getState, setState, subscribe } = zustandStore;

  let isLoaded = false;
  /**
   * Also runs after a failed load, so that the UI mounts. An error of `onStoreReady` is only logged and does not bring
   * back the defaults.
   */
  const finishLoad = (preparedState: StateInStore<TState>) => {
    setState(preparedState, true);
    isLoaded = true;
    if (onStoreReady) {
      onStoreReady();
    }
  }
  /**
   * When the merge or the preparation throws, the saves are blocked: without that, one widget with broken data let the
   * defaults overwrite everything at the first change (before 2026-12-21).
   */
  const prepareLoadedState = (loadedState: TPersistentState | null): StateInStore<TState> => {
    if (loadedState !== null) {
      try {
        return prepareState(mergeState(initialState, loadedState));
      } catch (err) {
        console.error('Could not use the persisted state; starting with defaults and keeping the stored data.', err);
        stateStorage.blockSaves();
      }
    }
    return prepareState(initialState);
  }
  stateStorage.loadState()
    .then(loadedState => {
      finishLoad(prepareLoadedState(loadedState));
    }, err => {
      console.error('Failed to load persisted state; starting with defaults.', err);
      finishLoad(prepareState(initialState));
    })
    .catch(err => console.error('The store ready handler failed.', err));

  const store: Store<TState> = {
    get: getState,
    set: state => {
      if (isLoaded) {
        const prevState = getState();
        setState(state);
        const nextState = getState();
        if (!shallow(prevState, nextState)) {
          stateStorage.saveState(nextState);
        }
      }
    },
    flush: () => stateStorage.flush(),
    subscribe: (selector, listener, options) => subscribe(selector, listener, { ...options, equalityFn: shallow }),
    subscribeWithStrictEq: subscribe,
    subscribeWithCustomEq: subscribe
  }

  return [
    store,
    zustandStore
  ] as const;
}

