/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CloneWidgetSubCase } from '@/application/useCases/widget/subs/cloneWidget';
import { AddItemToWidgetLayoutSubCase } from '@/application/useCases/workflow/subs/addItemToWidgetLayout';
import { generateCopyName } from '@/base/utils';
import { Widget, updateWidgetCoreSettings } from '@/base/widget';
import { WidgetLayout, WidgetLayoutItemWH, WidgetLayoutItemXY } from '@/base/widgetLayout';

type Deps = {
  cloneWidgetSubCase: CloneWidgetSubCase;
  addItemToWidgetLayoutSubCase: AddItemToWidgetLayoutSubCase;
}
export function createCloneWidgetToWidgetLayoutSubCase({
  cloneWidgetSubCase,
  addItemToWidgetLayoutSubCase,
}: Deps) {
  /** Reads the layout with `getLayout` after the data copy, so a layout change during the copy is kept. */
  async function subCase(
    widget: Widget,
    getLayout: () => WidgetLayout,
    usedWidgetNames: string[],
    newLayoutItemWH: WidgetLayoutItemWH,
    newLayoutItemXY?: WidgetLayoutItemXY,
  ): Promise<[newWidget: Widget, newLayout: WidgetLayout]> {
    const widgetClone = await cloneWidgetSubCase(widget)
    const newWidget = updateWidgetCoreSettings(widgetClone, {
      name: generateCopyName(widget.coreSettings.name, usedWidgetNames)
    })

    const newLayout = addItemToWidgetLayoutSubCase(
      newWidget.id,
      getLayout(),
      newLayoutItemWH,
      newLayoutItemXY
    )

    return [newWidget, newLayout];
  }

  return subCase;
}

export type CloneWidgetToWidgetLayoutSubCase = ReturnType<typeof createCloneWidgetToWidgetLayoutSubCase>;
