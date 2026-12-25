/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppDraftUseCases } from '@/application/useCases/appManager/appDraft';
import { SaveChangesInAppManagerUseCase } from '@/application/useCases/appManager/saveChangesInAppManager';
import { ShowOpenFileDialogUseCase } from '@/application/useCases/dialog/showOpenFileDialog';
import { AppManagerSettings } from '@/ui/components/appManager/appManagerSettings';
import { createListManagerViewModelHook, ListManager } from '@/ui/components/listManager';
import { UseAppState } from '@/ui/hooks/appState';
import { memo } from 'react';

type Deps = {
  useAppState: UseAppState;
  appDraftUseCases: AppDraftUseCases;
  saveChangesInAppManagerUseCase: SaveChangesInAppManagerUseCase;
  showOpenFileDialogUseCase: ShowOpenFileDialogUseCase;
}

export function createAppManagerComponent({ useAppState, appDraftUseCases, saveChangesInAppManagerUseCase, showOpenFileDialogUseCase }: Deps) {
  const useAppManagerViewModel = createListManagerViewModelHook({
    useAppState,
    getDraft: state => state.ui.modalScreens.data.appManager,
    draftUseCases: appDraftUseCases,
    saveChangesUseCase: saveChangesInAppManagerUseCase,
  });

  function AppManager() {
    return <ListManager
      viewModel={useAppManagerViewModel()}
      itemLabel='App'
      title='Apps'
      renderSettings={props => <AppManagerSettings {...props} showOpenFileDialogUseCase={showOpenFileDialogUseCase} />}
    />
  }

  return memo(AppManager);
}

export type AppManagerComponent = ReturnType<typeof createAppManagerComponent>;
