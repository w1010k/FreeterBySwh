/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiControlProvider } from '@/application/interfaces/aiControlProvider';
import { AppStore } from '@/application/interfaces/store';
import { AiAction } from '@/base/ai/aiAction';
import { AiActionInfo, AiRpcRequest, AiRpcResult } from '@common/ai/protocol';
import { pointsToAnotherComputer } from '@/application/useCases/ai/actions/inputs';
import { beginUnconfirmedAiWrite, endUnconfirmedAiWrite } from '@/base/ai/aiActivity';
import { AppState } from '@/base/state/app';

type Deps = {
  actions: AiAction[];
  aiControl: AiControlProvider;
  appStore: AppStore;
}

/**
 * The confirm box must show everything the user approves. A longer text is refused
 * rather than cut, so nothing can hide past the cut (e.g. a script in a setting).
 */
export const AI_MAX_CONFIRM_TEXT = 4000;

const SETTINGS_WINDOW_OPEN = { ok: false, code: 'not_ready', message: 'An AceDeck settings window is open; ask the user to close it, then retry' } as const;
const DRAG_IN_PROGRESS = { ok: false, code: 'not_ready', message: 'The user is dragging a widget in AceDeck; retry in a moment' } as const;

/** The widgets on screen or mounted: the shelf and the active workflows (Memory Saver). */
function shownWidgetIds(state: AppState): Set<string> {
  const ids = new Set(state.ui.shelf.widgetList.map(item => item.widgetId));
  for (const { wflId } of state.ui.memSaver.activeWorkflows) {
    for (const item of state.entities.workflows[wflId]?.layout ?? []) {
      ids.add(item.widgetId);
    }
  }
  return ids;
}

export function createRunAiRequestUseCase({ actions, aiControl, appStore }: Deps) {
  /**
   * Why a write must wait, or null. A settings window holds a draft that would overwrite an AI write when the user saves it.
   * A drag holds the widget and layout item it started from; the drop trusts them, so a write that moves or deletes them
   * would leave the widget in two places or point at one that is gone.
   */
  const writeBlocker = () => {
    const { ui } = appStore.get();
    if (ui.modalScreens.order.length > 0) {
      return SETTINGS_WINDOW_OPEN;
    }
    return ui.dragDrop.from ? DRAG_IN_PROGRESS : null;
  };
  /** `reqId` ties the confirm box to the request, so main can close it if the request is dropped. */
  return async function runAiRequestUseCase(req: AiRpcRequest, reqId: number): Promise<AiRpcResult> {
    if (req.method === 'actions.list') {
      const infos: AiActionInfo[] = actions.map(({ id, description, kind, inputSchema }) => ({ id, description, kind, inputSchema }));
      return { ok: true, value: infos };
    }
    if (appStore.get().isLoading) {
      return { ok: false, code: 'not_ready', message: 'AceDeck is still loading' };
    }
    const action = actions.find(a => a.id === req.params.actionId);
    if (!action) {
      return { ok: false, code: 'unknown_action', message: `Unknown action: ${req.params.actionId}` };
    }
    try {
      const input = action.parse(req.params.input ?? {});
      if (input === undefined) {
        return { ok: false, code: 'invalid_input', message: `Invalid input for ${action.id}` };
      }
      if (action.kind === 'write') {
        const blockedBefore = writeBlocker();
        if (blockedBefore) {
          return blockedBefore;
        }
        const needsBox = () => !appStore.get().ui.appConfig.aiAlwaysAllow || action.alwaysConfirm?.(input) === true
          || pointsToAnotherComputer(input);
        let ask = needsBox();
        if (!ask) {
          if (!await aiControl.alive(reqId)) {
            return { ok: false, code: 'failed', message: 'The request was cancelled' };
          }
          const blockedAfterWait = writeBlocker();
          if (blockedAfterWait) {
            return blockedAfterWait;
          }
          ask = needsBox();
        }
        if (!ask) {
          const shownBefore = shownWidgetIds(appStore.get());
          const write = beginUnconfirmedAiWrite(shownBefore);
          try {
            return await action.run(input, { confirmed: false });
          } finally {
            const after = appStore.get();
            const runsPrograms = (id: string) => !!after.entities.widgetTypes[after.entities.widgets[id]?.type ?? '']?.runsPrograms;
            endUnconfirmedAiWrite(write, [...shownWidgetIds(after)].filter(id => !shownBefore.has(id) && runsPrograms(id)));
          }
        }
        const text = action.describe(input);
        if (text.length > AI_MAX_CONFIRM_TEXT) {
          return { ok: false, code: 'invalid_input', message: 'Too long to show in the confirm box; make smaller changes' };
        }
        if (!await aiControl.confirm(reqId, req.params.origin, text)) {
          return { ok: false, code: 'denied', message: 'The user denied the action' };
        }
        if (action.describe(input) !== text || writeBlocker()) {
          return { ok: false, code: 'failed', message: 'AceDeck changed while the confirm box was open; nothing was done. Retry.' };
        }
        return await action.run(input, { confirmed: true });
      }
      return await action.run(input);
    } catch (err) {
      return { ok: false, code: 'failed', message: err instanceof Error ? err.message : String(err) };
    }
  }
}

export type RunAiRequestUseCase = ReturnType<typeof createRunAiRequestUseCase>;
