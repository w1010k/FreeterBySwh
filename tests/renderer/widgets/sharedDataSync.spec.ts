/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { act, renderHook } from '@testing-library/react';
import { SHARED_DATA_CHANGED_EVENT, SharedDataChangedEventDetail } from '@/base/sharedDataEvents';
import { useSharedDataChangedEffect } from '@/widgets/sharedDataSync';

function broadcast(detail: SharedDataChangedEventDetail) {
  act(() => {
    window.dispatchEvent(new CustomEvent(SHARED_DATA_CHANGED_EVENT, { detail }));
  });
}

describe('useSharedDataChangedEffect', () => {
  it('reloads on a broadcast for the same widget type and scope', () => {
    const reload = jest.fn();
    renderHook(() => useSharedDataChangedEffect('note', 'k1', () => false, reload));

    broadcast({ widgetType: 'note', sharedKeyId: 'k1' });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores broadcasts for another widget type or scope', () => {
    const reload = jest.fn();
    renderHook(() => useSharedDataChangedEffect('note', 'k1', () => false, reload));

    broadcast({ widgetType: 'to-do-list', sharedKeyId: 'k1' });
    broadcast({ widgetType: 'note', sharedKeyId: 'k2' });

    expect(reload).not.toHaveBeenCalled();
  });

  it('does not subscribe when scope is nullish', () => {
    const reload = jest.fn();
    renderHook(() => useSharedDataChangedEffect('note', null, () => false, reload));

    broadcast({ widgetType: 'note', sharedKeyId: '' });

    expect(reload).not.toHaveBeenCalled();
  });

  it('skips the reload when shouldSkip returns true', () => {
    const reload = jest.fn();
    renderHook(() => useSharedDataChangedEffect('note', 'k1', () => true, reload));

    broadcast({ widgetType: 'note', sharedKeyId: 'k1' });

    expect(reload).not.toHaveBeenCalled();
  });

  it('calls the latest callbacks passed on rerender', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHook(({ reload }) => useSharedDataChangedEffect('note', 'k1', () => false, reload), {
      initialProps: { reload: first }
    });

    rerender({ reload: second });
    broadcast({ widgetType: 'note', sharedKeyId: 'k1' });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes on unmount', () => {
    const reload = jest.fn();
    const { unmount } = renderHook(() => useSharedDataChangedEffect('note', 'k1', () => false, reload));

    unmount();
    broadcast({ widgetType: 'note', sharedKeyId: 'k1' });

    expect(reload).not.toHaveBeenCalled();
  });
});
