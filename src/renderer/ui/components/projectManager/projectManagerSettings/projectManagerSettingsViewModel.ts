/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { memSaverConfigPrjActivateOnProjectSwitchOptions, memSaverConfigPrjInactiveAfterOptions } from '@/base/memSaver';
import { ProjectSettings } from '@/base/project';
import { ItemSettingsProps, useAddedItemNameInput } from '@/ui/components/listManager';

export type ProjectManagerSettingsProps = ItemSettingsProps<ProjectSettings>;

export function useProjectManagerSettingsViewModel(props: ProjectManagerSettingsProps) {
  const {
    addedTrigger,
    settings,
    updateSettings
  } = props;

  const inactiveAfterOptions = memSaverConfigPrjInactiveAfterOptions;
  const activateOnProjectSwitchOptions = memSaverConfigPrjActivateOnProjectSwitchOptions;

  const refNameInput = useAddedItemNameInput(addedTrigger);

  return {
    refNameInput,
    settings,
    updateSettings,
    inactiveAfterOptions,
    activateOnProjectSwitchOptions
  };
}
