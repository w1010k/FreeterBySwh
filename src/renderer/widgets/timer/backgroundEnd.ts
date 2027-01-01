/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

interface PendingEnd {
  timer: ReturnType<typeof setTimeout>;
  dueMsecs: number;
  fire: () => void;
}

const pendingEnds = new Map<string, PendingEnd>();
const deletedWidgetIds = new Set<string>();
const maxTimeoutMsecs = 2 ** 31 - 1;

/** Cancels the pending end of the widget, if any. */
export function cancelBackgroundEnd(widgetId: string): void {
  const pending = pendingEnds.get(widgetId);
  if (pending) {
    clearTimeout(pending.timer);
    pendingEnds.delete(widgetId);
  }
}

/**
 * Runs `fire` at `dueMsecs` for a timer whose widget is no longer mounted. Replaces an earlier one of the same widget.
 * Does nothing for a deleted widget.
 */
export function scheduleBackgroundEnd(widgetId: string, dueMsecs: number, fire: () => void): void {
  cancelBackgroundEnd(widgetId);
  if (deletedWidgetIds.has(widgetId)) {
    return;
  }
  const timer = setTimeout(() => {
    pendingEnds.delete(widgetId);
    if (Date.now() < dueMsecs) {
      scheduleBackgroundEnd(widgetId, dueMsecs, fire);
    } else {
      fire();
    }
  }, Math.min(maxTimeoutMsecs, Math.max(0, dueMsecs - Date.now())));
  pendingEnds.set(widgetId, { timer, dueMsecs, fire });
}

/**
 * Cancels the pending end of a deleted widget and refuses later ones. The delete hook runs before React unmounts
 * the widget, so the unmount would otherwise schedule an end for a widget that is gone. Ids are not used again, so the
 * set of deleted ids may stay for the session.
 */
export function forgetBackgroundEnd(widgetId: string): void {
  deletedWidgetIds.add(widgetId);
  cancelBackgroundEnd(widgetId);
}

/**
 * Takes over the pending end when the widget mounts again: cancels it, and runs it now if it is already due
 * (a throttled timeout may not have run yet).
 */
export function takeOverBackgroundEnd(widgetId: string): void {
  const pending = pendingEnds.get(widgetId);
  if (!pending) {
    return;
  }
  cancelBackgroundEnd(widgetId);
  if (Date.now() >= pending.dueMsecs) {
    pending.fire();
  }
}
