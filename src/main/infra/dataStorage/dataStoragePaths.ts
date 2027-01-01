/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { basename, join } from 'node:path';
import { parseSharedStorageId } from '@common/base/sharedStorageId';

/**
 * The id comes from the renderer and must be one folder name. An empty one is the storage folder itself, and a clear of
 * it would erase the data of every widget; `a/../b` reaches the storage of another widget type, and `x/y` lies under
 * widget x. Names that Windows turns into others (a dot at the end, device names) are not checked: a renderer that
 * sends those can also send the real id of another widget. D84.
 */
function subfolder(dir: string, name: string, what: string): string {
  if (name === '' || name === '.' || name === '..' || basename(name) !== name) {
    throw new Error(`Invalid ${what}: ${JSON.stringify(name)}`);
  }
  return join(dir, name);
}

/** The folder of a widget's own data: `<appDataDir>/widgets/<widgetId>`. */
export function widgetDataStoragePath(appDataDir: string, widgetId: string): string {
  return subfolder(join(appDataDir, 'widgets'), widgetId, 'widget id');
}

/**
 * The folder of a shared data key: `<appDataDir>/shared/<widgetType>/<sharedKeyId>`, so namespaces are isolated per
 * widget type. `id` is a `sharedStorageId`.
 */
export function sharedDataStoragePath(appDataDir: string, id: string): string {
  const { widgetType, sharedKeyId } = parseSharedStorageId(id);
  const typeDir = subfolder(join(appDataDir, 'shared'), widgetType, 'widget type');
  return subfolder(typeDir, sharedKeyId, 'shared data key');
}
