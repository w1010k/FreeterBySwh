/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { stopOnWidgetCloneError } from '@/application/useCases/widget/subs/cloneWidget';
import { DataStorageManagerRenderer } from '@/application/interfaces/dataStorage';
import { AppStore } from '@/application/interfaces/store';
import { DeactivateWorkflowUseCase } from '@/application/useCases/memSaver/deactivateWorkflow';
import { deactivateWorkflowSubCase } from '@/application/useCases/memSaver/subs/deactivateWorkflow';
import { deleteProjectsSubCase } from '@/application/useCases/project/subs/deleteProjects';
import { setCurrentWorkflowSubCase } from '@/application/useCases/project/subs/setCurrentWorkflow';
import { setCurrentProjectSubCase } from '@/application/useCases/projectSwitcher/subs/setCurrentProject';
import { CloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { CreateWorkflowSubCase } from '@/application/useCases/workflow/subs/createWorkflow';
import { Entity, EntityId } from '@/base/entity';
import {
  EntityCollection, addManyToEntityCollection, addOneToEntityCollection, getOneFromEntityCollection, mapEntityCollection, removeManyFromEntityCollection,
  updateOneInEntityCollection
} from '@/base/entityCollection';
import { EntityIdList, findIdIndexOnList } from '@/base/entityList';
import { Project } from '@/base/project';
import { entityStateActions, modalScreensStateActions } from '@/base/state/actions';
import { AppState } from '@/base/state/app';
import { ProjectManagerState } from '@/base/state/ui';
import { Widget } from '@/base/widget';
import { generateWorkflowName } from '@/base/workflow';

function withLiveWorkflows(draftProjects: EntityCollection<Project>, liveProjects: EntityCollection<Project>): EntityCollection<Project> {
  return mapEntityCollection(draftProjects, draft => {
    const live = liveProjects[draft.id];
    return live ? { ...draft, workflowIds: live.workflowIds, currentWorkflowId: live.currentWorkflowId } : draft;
  });
}

/**
 * The saved draft on top of the live state. Copying widget data takes time, and changes made meanwhile (a widget added or
 * renamed, another current workflow) must stay: only the drafted projects and the workflows and widgets this save made go
 * on top.
 */
function applySavedDraft(live: AppState, before: AppState, draft: AppState, projectIds: EntityIdList): AppState {
  const addedTo = <T extends Entity>(liveColl: EntityCollection<T>, beforeColl: EntityCollection<T>, draftColl: EntityCollection<T>): EntityCollection<T> => ({
    ...liveColl,
    ...Object.fromEntries(Object.entries(draftColl).filter(([id]) => !(id in beforeColl)))
  });
  return modalScreensStateActions.closeModalScreen({
    ...live,
    entities: {
      ...live.entities,
      projects: withLiveWorkflows(draft.entities.projects, live.entities.projects),
      workflows: addedTo(live.entities.workflows, before.entities.workflows, draft.entities.workflows),
      widgets: addedTo(live.entities.widgets, before.entities.widgets, draft.entities.widgets)
    },
    ui: {
      ...live.ui,
      projectSwitcher: {
        ...live.ui.projectSwitcher,
        projectIds
      },
    }
  }, 'projectManager');
}

type Deps = {
  appStore: AppStore;
  cloneWorkflowSubCase: CloneWorkflowSubCase;
  createWorkflowSubCase: CreateWorkflowSubCase;
  deactivateWorkflowUseCase: DeactivateWorkflowUseCase;
  widgetDataStorageManager: DataStorageManagerRenderer;
}
export function createSaveChangesInProjectManagerUseCase({
  appStore,
  cloneWorkflowSubCase,
  createWorkflowSubCase,
  deactivateWorkflowUseCase,
  widgetDataStorageManager,
}: Deps) {
  let savingDraft: ProjectManagerState | null = null;
  const getDraft = () => appStore.get().ui.modalScreens.data.projectManager;
  const clearCopiedData = (before: EntityCollection<Widget>, after: EntityCollection<Widget>) => Promise.allSettled(
    Object.keys(after).filter(id => !(id in before)).map(async id => (await widgetDataStorageManager.getObject(id)).clear())
  );
  const save = async (draft: ProjectManagerState) => {
    const stateBeforeCopy = appStore.get();
    let state = stateBeforeCopy;
    const prevProjects = state.entities.projects;
    const {
      deleteIds: deleteProjectIds, ids: projectIds, items: draftProjects, duplicateIds: duplicateProjectIds
    } = draft;

    if (draftProjects !== null && projectIds !== null && deleteProjectIds !== null && duplicateProjectIds !== null) {
      state = {
        ...state,
        entities: {
          ...state.entities,
          projects: withLiveWorkflows(draftProjects, prevProjects)
        }
      };

      for (const prjId of projectIds) {
        if (!getOneFromEntityCollection(prevProjects, prjId) && !duplicateProjectIds[prjId]) {
          const prj = getOneFromEntityCollection(state.entities.projects, prjId);
          if (prj) {
            const newWorkflow = createWorkflowSubCase(generateWorkflowName([]))
            state = entityStateActions.projects.updateOne(state, {
              id: prj.id,
              changes: {
                workflowIds: [newWorkflow.id]
              }
            })
            state = entityStateActions.workflows.addOne(state, newWorkflow)
            state = setCurrentWorkflowSubCase(state, deactivateWorkflowUseCase, prjId, newWorkflow.id, false);
          }
        }
      }

      const arrToIdFromId = Object.entries(duplicateProjectIds);
      if (arrToIdFromId.length > 0) {
        for (const [toPrjId, fromPrjId] of arrToIdFromId) {
          if (deleteProjectIds[toPrjId]) {
            continue;
          }
          const { projects, workflows } = state.entities;
          const fromPrj = projects[fromPrjId];
          const toPrj = projects[toPrjId];
          if (fromPrj && toPrj) {
            const newWorkflowIds: EntityId[] = [];
            for (const wflId of fromPrj.workflowIds) {
              const wfl = workflows[wflId];
              if (wfl) {
                const [newWfl, newWgts] = await cloneWorkflowSubCase(wfl, state.entities);
                newWorkflowIds.push(newWfl.id);
                state = {
                  ...state,
                  entities: {
                    ...state.entities,
                    workflows: addOneToEntityCollection(state.entities.workflows, newWfl),
                    widgets: addManyToEntityCollection(state.entities.widgets, newWgts)
                  }
                }
              }
            }
            if (newWorkflowIds.length > 0) {
              state = {
                ...state,
                entities: {
                  ...state.entities,
                  projects: updateOneInEntityCollection(state.entities.projects, {
                    id: toPrjId,
                    changes: {
                      workflowIds: [...toPrj.workflowIds, ...newWorkflowIds],
                      currentWorkflowId: newWorkflowIds[0]
                    }
                  })
                }
              }
            }
          }
        }
      }

      if (getDraft() !== draft) {
        await clearCopiedData(stateBeforeCopy.entities.widgets, state.entities.widgets);
        return;
      }
      state = applySavedDraft(appStore.get(), stateBeforeCopy, state, projectIds);

      const projectIdsToDel = Object.entries(deleteProjectIds).filter(item => item[1]).map(item => item[0]);
      if (projectIdsToDel.length > 0) {
        const [
          updProjectIdsList,
          updCurrentProjectId,
          delProjectIds,
          delWorkflowIds,
          delWidgetIds
        ] = deleteProjectsSubCase(
          projectIdsToDel,
          state.ui.projectSwitcher.projectIds,
          state.ui.projectSwitcher.currentProjectId,
          state.entities.projects,
          state.entities.workflows
        )
        state = {
          ...state,
          ui: {
            ...state.ui,
            projectSwitcher: {
              ...state.ui.projectSwitcher,
              projectIds: updProjectIdsList
            }
          },
          entities: {
            ...state.entities,
            projects: removeManyFromEntityCollection(state.entities.projects, delProjectIds),
            widgets: removeManyFromEntityCollection(state.entities.widgets, delWidgetIds),
            workflows: removeManyFromEntityCollection(state.entities.workflows, delWorkflowIds)
          },
        };
        state = setCurrentProjectSubCase(updCurrentProjectId, deactivateWorkflowUseCase, state);

        let memSaver = state.ui.memSaver;
        for (const wflId of delWorkflowIds) {
          memSaver = deactivateWorkflowSubCase(wflId, memSaver);
        }
        state = {
          ...state,
          ui: {
            ...state.ui,
            memSaver
          }
        }
      }

      if (findIdIndexOnList(state.ui.projectSwitcher.projectIds, state.ui.projectSwitcher.currentProjectId) < 0) {
        state = setCurrentProjectSubCase(state.ui.projectSwitcher.projectIds[0] || '', deactivateWorkflowUseCase, state);
      }
      appStore.set(state);
    }
  }
  const useCase = async () => {
    const draft = getDraft();
    if (savingDraft === draft) {
      return;
    }
    savingDraft = draft;
    try {
      await save(draft);
    } finally {
      if (savingDraft === draft) {
        savingDraft = null;
      }
    }
  }

  return stopOnWidgetCloneError(useCase);
}

export type SaveChangesInProjectManagerUseCase = ReturnType<typeof createSaveChangesInProjectManagerUseCase>;
