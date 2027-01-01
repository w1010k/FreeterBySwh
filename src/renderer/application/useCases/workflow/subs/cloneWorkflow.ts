/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { IdGenerator } from '@/application/interfaces/idGenerator';
import { clearWidgetCopies, WidgetCloneError } from '@/application/useCases/widget/subs/cloneWidget';
import { CloneWidgetLayoutItemSubCase } from '@/application/useCases/workflow/subs/cloneWidgetLayoutItem';
import { WorkflowEntityDeps } from '@/base/state/entities';
import { Widget } from '@/base/widget';
import { WidgetLayoutItem } from '@/base/widgetLayout';
import { Workflow } from '@/base/workflow';
import { ObjectManager } from '@common/base/objectManager';

type Deps = {
  cloneWidgetLayoutItemSubCase: CloneWidgetLayoutItemSubCase;
  idGenerator: IdGenerator;
  widgetDataStorageManager: ObjectManager<DataStorageRenderer>;
}
export function createCloneWorkflowSubCase({
  cloneWidgetLayoutItemSubCase,
  idGenerator,
  widgetDataStorageManager,
}: Deps) {
  /**
   * Throws a `WidgetCloneError`, and leaves no copied widget data, when a copy fails or `isCancelled` turns true before
   * the last one. The copies are cleared here because, after a failure, the caller cannot know their ids.
   */
  async function subCase(
    workflow: Workflow,
    deps: WorkflowEntityDeps,
    isCancelled: () => boolean = () => false
  ): Promise<[newWorkflow: Workflow, newWidgets: Widget[]]> {
    const newWidgets: Widget[] = [];
    const newWgtLayout: WidgetLayoutItem[] = [];
    try {
      for (const wgtLayoutItem of workflow.layout) {
        if (isCancelled()) {
          throw new WidgetCloneError('Workflow copy cancelled');
        }
        const [newLayoutItem, newWgt] = await cloneWidgetLayoutItemSubCase(wgtLayoutItem, deps);
        if (newLayoutItem !== null && newWgt !== null) {
          newWidgets.push(newWgt);
          newWgtLayout.push(newLayoutItem)
        }
      }
    } catch (error) {
      await clearWidgetCopies(widgetDataStorageManager, newWidgets.map(({ id }) => id));
      throw error;
    }
    const newWorkflow: Workflow = {
      ...workflow,
      id: idGenerator(),
      layout: newWgtLayout
    }

    return [newWorkflow, newWidgets];
  }

  return subCase;
}

export type CloneWorkflowSubCase = ReturnType<typeof createCloneWorkflowSubCase>;
