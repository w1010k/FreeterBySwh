/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { moveItemInList, removeItemFromList } from '@/base/list';
import { AppState } from '@/base/state/app';
import { ModalScreenData, ModalScreenId } from '@/base/state/ui';

function updateModalScreen<I extends ModalScreenId>(state: AppState, screenId: I, screenData: Partial<ModalScreenData<I>>): AppState {
  return {
    ...state,
    ui: {
      ...state.ui,
      modalScreens: {
        ...state.ui.modalScreens,
        data: {
          ...state.ui.modalScreens.data,
          [screenId]: {
            ...state.ui.modalScreens.data[screenId],
            ...screenData
          }
        }
      }
    }
  }
}

/** For the widget and workflow settings, true only for the same widget or workflow: another one replaces the draft. */
function hasDraftForSameTarget(state: AppState, screenId: ModalScreenId, next: unknown): boolean {
  const { data } = state.ui.modalScreens;
  switch (screenId) {
    case 'applicationSettings':
      return data.applicationSettings.appConfig !== null;
    case 'appManager':
      return data.appManager.items !== null;
    case 'projectManager':
      return data.projectManager.items !== null;
    case 'widgetSettings': {
      const open = data.widgetSettings.widgetInEnv;
      return open !== null && open.widget.id === (next as ModalScreenData<'widgetSettings'>).widgetInEnv?.widget.id;
    }
    case 'workflowSettings': {
      const open = data.workflowSettings.workflow;
      return open !== null && open.id === (next as ModalScreenData<'workflowSettings'>).workflow?.id;
    }
    default:
      return false;
  }
}

/**
 * Opens the screen on top. A screen that is already open with a draft for the same target only comes to the top and keeps it,
 * so opening it again from the menu or a shortcut does not throw away unsaved edits.
 */
function openModalScreen<I extends ModalScreenId>(state: AppState, screenId: I, screenData: ModalScreenData<I>): AppState {
  const { order, data } = state.ui.modalScreens;
  const idx = order.findIndex(id => id === screenId);
  const newOrder = (idx < 0 ? [...order, screenId] : moveItemInList(order, idx, undefined));
  const keepDraft = idx >= 0 && hasDraftForSameTarget(state, screenId, screenData);
  return {
    ...state,
    ui: {
      ...state.ui,
      modalScreens: {
        ...state.ui.modalScreens,
        data: keepDraft ? data : {
          ...data,
          [screenId]: screenData
        },
        order: newOrder
      }
    }
  }
}

function closeModalScreen(state: AppState, screenId: ModalScreenId): AppState {
  const { data } = state.ui.modalScreens;
  const newData = { ...data };
  switch (screenId) {
    case 'applicationSettings': {
      newData.applicationSettings = { appConfig: null };
      break;
    }
    case 'appManager': {
      newData.appManager = { currentId: '', deleteIds: null, ids: null, items: null };
      break;
    }
    case 'projectManager': {
      newData.projectManager = { currentId: '', deleteIds: null, ids: null, items: null, duplicateIds: null };
      break;
    }
    case 'widgetSettings': {
      newData.widgetSettings = { widgetInEnv: null };
      break;
    }
    case 'workflowSettings': {
      newData.workflowSettings = { workflow: null };
      break;
    }
  }

  const { order } = state.ui.modalScreens;
  const idx = order.findIndex(id => id === screenId);
  const newOrder = (idx < 0 ? order : removeItemFromList(order, idx));
  return {
    ...state,
    ui: {
      ...state.ui,
      modalScreens: {
        ...state.ui.modalScreens,
        data: newData,
        order: newOrder
      }
    }
  }
}

export const modalScreensStateActions = {
  openModalScreen,
  updateModalScreen,
  closeModalScreen,
}
