/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';

type Deps = {
  appStore: AppStore;
  switchProjectUseCase: SwitchProjectUseCase;
}

export function createSwitchProjectByOffsetUseCase({
  appStore,
  switchProjectUseCase,
}: Deps) {
  return function switchProjectByOffsetUseCase(offset: 1 | -1) {
    const { projectIds, currentProjectId } = appStore.get().ui.projectSwitcher;
    const len = projectIds.length;
    if (len < 2) {
      return;
    }
    const currentIdx = Math.max(0, projectIds.indexOf(currentProjectId));
    switchProjectUseCase(projectIds[(currentIdx + offset + len) % len]);
  }
}

export type SwitchProjectByOffsetUseCase = ReturnType<typeof createSwitchProjectByOffsetUseCase>;
