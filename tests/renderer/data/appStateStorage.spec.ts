/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { StateStorage, createStateStorage, appStateDataStoragKey } from '@common/data/stateStorage';
import { createPersistentAppState, currentAppStateVersion, migrateAppState, isPersistentAppState, leavesOutStoredData } from '@/base/state/app';
import { createAppStateStorage } from '@/data/appStateStorage'
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';

jest.mock('@common/data/stateStorage');
const mockedCreateStateStorage = jest.mocked(createStateStorage);

beforeEach(() => {
  jest.resetAllMocks()
})

describe('AppStateStorage', () => {
  describe('createAppStateStorage', () => {
    it('should call createStateStorage with right params and return its value', async () => {
      const dataStorage = { 'data': 'storage' } as unknown as DataStorage;
      const retVal = 'value' as unknown as StateStorage<object, object>;
      mockedCreateStateStorage.mockImplementation(() => retVal);

      const onError = jest.fn();
      const gotVal = createAppStateStorage(dataStorage, onError);
      expect(mockedCreateStateStorage).toHaveBeenCalledTimes(1);
      expect(mockedCreateStateStorage).toHaveBeenCalledWith(
        dataStorage,
        appStateDataStoragKey,
        currentAppStateVersion,
        5000,
        migrateAppState,
        expect.any(Function),
        isPersistentAppState,
        onError,
        leavesOutStoredData
      );
      expect(gotVal).toBe(retVal);
      const persistentStateFactory = mockedCreateStateStorage.mock.calls[0][5];
      const appState = fixtureAppState({});
      expect(persistentStateFactory(appState)).toEqual(createPersistentAppState(appState));
    })
  })
})
