/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IdGenerator } from '@/application/interfaces/idGenerator';
import { AppStore } from '@/application/interfaces/store';
import { createListDraftUseCases } from '@/application/useCases/listDraft/createListDraftUseCases';
import { createProject, generateProjectName, Project } from '@/base/project';
import { modalScreensStateActions } from '@/base/state/actions';
import { ProjectManagerState } from '@/base/state/ui';

type Deps = {
  appStore: AppStore;
  idGenerator: IdGenerator;
}

/** Editing the project list in the Project Manager. A copy only gets the settings now; Save copies the workflows. */
export function createProjectDraftUseCases(deps: Deps) {
  return createListDraftUseCases<Project, ProjectManagerState>({
    ...deps,
    getDraft: state => state.ui.modalScreens.data.projectManager,
    updateDraft: (state, changes) => modalScreensStateActions.updateModalScreen(state, 'projectManager', changes),
    closeScreen: state => modalScreensStateActions.closeModalScreen(state, 'projectManager'),
    createItem: (id, usedNames) => createProject(id, generateProjectName(usedNames)),
    copyItem: (project, id, name) => ({ ...createProject(id, name), settings: { ...project.settings, name } }),
    noteCopy: (state, fromId, copyId) => {
      const duplicateIds = state.ui.modalScreens.data.projectManager.duplicateIds ?? {};
      return modalScreensStateActions.updateModalScreen(state, 'projectManager', {
        duplicateIds: { ...duplicateIds, [copyId]: duplicateIds[fromId] || fromId }
      });
    }
  });
}

export type ProjectDraftUseCases = ReturnType<typeof createProjectDraftUseCases>;
