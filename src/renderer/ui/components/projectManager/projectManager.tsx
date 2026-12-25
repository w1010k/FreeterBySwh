/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ProjectDraftUseCases } from '@/application/useCases/projectManager/projectDraft';
import { SaveChangesInProjectManagerUseCase } from '@/application/useCases/projectManager/saveChangesInProjectManager';
import { createListManagerViewModelHook, ListManager } from '@/ui/components/listManager';
import { ProjectManagerSettings } from '@/ui/components/projectManager/projectManagerSettings';
import { UseAppState } from '@/ui/hooks/appState';
import { memo } from 'react';

type Deps = {
  useAppState: UseAppState;
  projectDraftUseCases: ProjectDraftUseCases;
  saveChangesInProjectManagerUseCase: SaveChangesInProjectManagerUseCase;
}

export function createProjectManagerComponent({ useAppState, projectDraftUseCases, saveChangesInProjectManagerUseCase }: Deps) {
  const useProjectManagerViewModel = createListManagerViewModelHook({
    useAppState,
    getDraft: state => state.ui.modalScreens.data.projectManager,
    draftUseCases: projectDraftUseCases,
    saveChangesUseCase: saveChangesInProjectManagerUseCase,
  });

  function ProjectManager() {
    return <ListManager
      viewModel={useProjectManagerViewModel()}
      itemLabel='Project'
      title='Projects'
      renderSettings={props => <ProjectManagerSettings {...props} />}
    />
  }

  return memo(ProjectManager);
}

export type ProjectManagerComponent = ReturnType<typeof createProjectManagerComponent>;
