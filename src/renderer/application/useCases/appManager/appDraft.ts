/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IdGenerator } from '@/application/interfaces/idGenerator';
import { AppStore } from '@/application/interfaces/store';
import { createListDraftUseCases } from '@/application/useCases/listDraft/createListDraftUseCases';
import { App, createApp, duplicateApp, generateAppName } from '@/base/app';
import { modalScreensStateActions } from '@/base/state/actions';
import { AppManagerState } from '@/base/state/ui';

type Deps = {
  appStore: AppStore;
  idGenerator: IdGenerator;
}

/** Editing the list of apps in the App Manager. */
export function createAppDraftUseCases(deps: Deps) {
  return createListDraftUseCases<App, AppManagerState>({
    ...deps,
    getDraft: state => state.ui.modalScreens.data.appManager,
    updateDraft: (state, changes) => modalScreensStateActions.updateModalScreen(state, 'appManager', changes),
    closeScreen: state => modalScreensStateActions.closeModalScreen(state, 'appManager'),
    createItem: (id, usedNames) => createApp(id, generateAppName(usedNames)),
    copyItem: duplicateApp,
  });
}

export type AppDraftUseCases = ReturnType<typeof createAppDraftUseCases>;
