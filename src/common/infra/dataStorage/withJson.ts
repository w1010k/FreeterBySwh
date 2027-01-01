/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorage as DataStorageCommon, DataStorageJson } from '@common/application/interfaces/dataStorage';

/**
 * Adds JSON access to a text storage. A text that is not JSON reads as `undefined`, like a missing one, and the next save
 * overwrites it. So `getJson` first copies it to the key `<key>-corrupt`, for repair by hand.
 */
export function withJson<T extends DataStorageCommon>(dataStorage: T): T & DataStorageJson {
  /**
   * No time in the key: a copy would be added each time the widget mounts until the next save. Not awaited: on a full
   * disk a write of the retry wrapper never ends, and the widget would hang in its read.
   */
  const backUpDamagedText = async (key: string, text: string) => {
    if (text.trim() !== '') {
      await dataStorage.setText(`${key}-corrupt`, text);
    }
  };
  return {
    ...dataStorage,
    getJson: async (key) => {
      const stringItem = await dataStorage.getText(key);
      if (stringItem !== undefined) {
        try {
          return JSON.parse(stringItem)
        } catch {
          backUpDamagedText(key, stringItem).catch(error => console.error(`Could not back up damaged data of "${key}".`, error));
          return undefined;
        }
      }
      return undefined;
    },
    setJson: async (key, val) => dataStorage.setText(key, JSON.stringify(val))
  }
}
