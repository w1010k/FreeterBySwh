/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EntityId } from '@/base/entity';
import { AppState } from '@/base/state/app';
import { resolveWidgetSharedKeyId, WidgetEnv } from '@/base/widget';
import { sharedStorageId } from '@common/base/sharedStorageId';

const projectScopedWidgetType = 'to-do-list';
const appScope = 'app';

export type WidgetDataLocation = {
  store: 'widget';
  id: EntityId;
} | {
  store: 'shared';
  id: string;
  /** Set when a user-made shared data key chose this bucket. */
  sharedKeyId?: EntityId;
};

/** The group of widgets that share project-wide data: the project of the workflow the widget is on, or the whole app for the shelf. */
export function widgetDataScope(env: WidgetEnv): string {
  return env.area === 'workflow' ? env.projectId : appScope;
}

/**
 * Where a mounted widget keeps its data now. `widgetType` and `scope` are those of the mounted instance, so an instance
 * whose widget was moved or deleted meanwhile still writes its pending changes to the bucket it read.
 */
export function locateWidgetData(
  state: AppState,
  { widgetId, widgetType, scope }: { widgetId: EntityId; widgetType: string | undefined; scope: string }
): WidgetDataLocation {
  const widget = state.entities.widgets[widgetId];
  const sharedKeyId = widget && resolveWidgetSharedKeyId(widget);
  if (sharedKeyId) {
    return { store: 'shared', id: sharedStorageId(widget.type, sharedKeyId), sharedKeyId };
  }
  if (widgetType === projectScopedWidgetType) {
    return { store: 'shared', id: sharedStorageId(projectScopedWidgetType, scope) };
  }
  return { store: 'widget', id: widgetId };
}
