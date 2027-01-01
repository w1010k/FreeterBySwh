/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { stopOnWidgetCloneError } from '@/application/useCases/widget/subs/cloneWidget';
import { AppStore } from '@/application/interfaces/store';
import { DeactivateWorkflowUseCase } from '@/application/useCases/memSaver/deactivateWorkflow';
import { setCurrentWorkflowSubCase } from '@/application/useCases/project/subs/setCurrentWorkflow';
import { CloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { EntityId } from '@/base/entity';
import { addManyToEntityCollection, addOneToEntityCollection, updateOneInEntityCollection } from '@/base/entityCollection';
import { addItemToList, findIndexOrUndef } from '@/base/list';
import { getAllWorkflowNamesFromWorkflowIdList } from '@/base/state/actions/usedNames';
import { generateCopyName } from '@/base/utils';
import { updateWorkflowSettings } from '@/base/workflow';

type Deps = {
  appStore: AppStore;
  cloneWorkflowSubCase: CloneWorkflowSubCase;
  deactivateWorkflowUseCase: DeactivateWorkflowUseCase;
}
/**
 * The state is read again after the copy. When the project was switched meanwhile, the copy goes into the project it
 * was pasted in and is not activated.
 */
export function createPasteWorkflowUseCase({
  appStore,
  cloneWorkflowSubCase,
  deactivateWorkflowUseCase,
}: Deps) {
  const useCase = async (workflowCopyId: EntityId, posByWorkflowId?: EntityId) => {
    let state = appStore.get();
    const workflowCopyEntity = state.ui.copy.workflows.entities[workflowCopyId];
    if (!workflowCopyEntity) {
      return;
    }

    const { currentProjectId } = state.ui.projectSwitcher;
    const currentProject = state.entities.projects[currentProjectId];
    if (!currentProject) {
      return;
    }

    const { entity, deps } = workflowCopyEntity;

    const [workflowClone, newWidgets] = await cloneWorkflowSubCase(entity, deps);
    state = appStore.get();
    const project = state.entities.projects[currentProject.id];
    if (!project) {
      return;
    }
    const newWorkflow = updateWorkflowSettings(workflowClone, {
      ...workflowClone.settings,
      name: generateCopyName(entity.settings.name, getAllWorkflowNamesFromWorkflowIdList(state.entities.workflows, project.workflowIds))
    })
    const posIdx = findIndexOrUndef(project.workflowIds, posByWorkflowId)

    state = {
      ...state,
      entities: {
        ...state.entities,
        workflows: addOneToEntityCollection(state.entities.workflows, newWorkflow),
        widgets: addManyToEntityCollection(state.entities.widgets, newWidgets),
        projects: updateOneInEntityCollection(state.entities.projects, {
          id: project.id,
          changes: {
            workflowIds: addItemToList(project.workflowIds, newWorkflow.id, posIdx)
          }
        }),
      }
    };

    const isProjectCurrent = project.id === state.ui.projectSwitcher.currentProjectId;
    state = setCurrentWorkflowSubCase(state, deactivateWorkflowUseCase, project.id, newWorkflow.id, isProjectCurrent);

    appStore.set(state);
  }

  return stopOnWidgetCloneError(useCase);
}

export type PasteWorkflowUseCase = ReturnType<typeof createPasteWorkflowUseCase>;
