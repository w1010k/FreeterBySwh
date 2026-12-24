/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { SwitchWorkflowUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflow';

type Deps = {
  appStore: AppStore;
  switchWorkflowUseCase: SwitchWorkflowUseCase;
}

export function createSwitchWorkflowByIndexUseCase({
  appStore,
  switchWorkflowUseCase,
}: Deps) {
  return function switchWorkflowByIndexUseCase(index: number) {
    const state = appStore.get();
    const { currentProjectId } = state.ui.projectSwitcher;
    const project = state.entities.projects[currentProjectId];
    const workflowId = project?.workflowIds[index];
    if (project && workflowId !== undefined && workflowId !== project.currentWorkflowId) {
      switchWorkflowUseCase(currentProjectId, workflowId);
    }
  }
}

export type SwitchWorkflowByIndexUseCase = ReturnType<typeof createSwitchWorkflowByIndexUseCase>;
