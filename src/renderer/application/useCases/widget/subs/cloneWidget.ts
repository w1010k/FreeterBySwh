/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { IdGenerator } from '@/application/interfaces/idGenerator';
import { EntityId } from '@/base/entity';
import { Widget } from '@/base/widget';
import { ObjectManager } from '@common/base/objectManager';

/**
 * A copy failed or was cancelled. The user already knows, so `stopOnWidgetCloneError` ends the use case quietly. Thrown
 * only before the state changes.
 */
export class WidgetCloneError extends Error {}

/**
 * Clears the data of copies that no widget will use. Never rejects: what cannot be cleared stays on the disk. Nothing
 * cleans up widget data folders later: left alone, they would stay on the disk and in the backups. The empty folder
 * stays.
 */
export async function clearWidgetCopies(widgetDataStorageManager: ObjectManager<DataStorageRenderer>, widgetIds: EntityId[]): Promise<void> {
  await Promise.allSettled(widgetIds.map(async id => (await widgetDataStorageManager.getObject(id)).clear()));
}

type Deps = {
  widgetDataStorageManager: ObjectManager<DataStorageRenderer>;
  idGenerator: IdGenerator;
  onCopyError?: (error: unknown) => void;
}
/** Without `exposedApi`: it holds live functions of the mounted original, and the copy gets its own when it mounts. */
export function createCloneWidgetSubCase({
  widgetDataStorageManager,
  idGenerator,
  onCopyError,
}: Deps) {
  async function subCase(widget: Widget): Promise<Widget> {
    const { exposedApi: _exposedApi, ...rest } = widget;
    const newWidget: Widget = {
      ...rest,
      id: idGenerator()
    }
    try {
      if (!await widgetDataStorageManager.copyObjectData(widget.id, newWidget.id)) {
        throw new Error('Could not copy widget data');
      }
    } catch (error) {
      onCopyError?.(error);
      await clearWidgetCopies(widgetDataStorageManager, [newWidget.id]);
      throw new WidgetCloneError('Widget data copy failed');
    }
    return newWidget;
  }

  return subCase;
}

export type CloneWidgetSubCase = ReturnType<typeof createCloneWidgetSubCase>;


export function stopOnWidgetCloneError<Args extends unknown[]>(
  useCase: (...args: Args) => Promise<void>,
  onAbort?: () => void,
): (...args: Args) => Promise<void> {
  return async (...args) => {
    try {
      await useCase(...args);
    } catch (error) {
      if (!(error instanceof WidgetCloneError)) {
        throw error;
      }
      onAbort?.();
    }
  };
}
