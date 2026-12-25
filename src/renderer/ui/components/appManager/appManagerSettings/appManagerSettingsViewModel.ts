/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ShowOpenFileDialogUseCase } from '@/application/useCases/dialog/showOpenFileDialog';
import { AppSettings } from '@/base/app';
import { ItemSettingsProps, useAddedItemNameInput } from '@/ui/components/listManager';
import { useCallback } from 'react';

export interface AppManagerSettingsProps extends ItemSettingsProps<AppSettings> {
  showOpenFileDialogUseCase: ShowOpenFileDialogUseCase;
}

export function useAppManagerSettingsViewModel(props: AppManagerSettingsProps) {
  const {
    addedTrigger,
    settings,
    updateSettings,
    showOpenFileDialogUseCase
  } = props;

  const refNameInput = useAddedItemNameInput(addedTrigger);

  const pickExecPath = useCallback(async (curPath: string) => {
    const { canceled, filePaths } = await showOpenFileDialogUseCase({ defaultPath: curPath, multiSelect: false })
    if (canceled) {
      return null;
    } else {
      return filePaths[0];
    }
  }, [showOpenFileDialogUseCase])

  return {
    refNameInput,
    settings,
    updateSettings,
    pickExecPath
  };
}
