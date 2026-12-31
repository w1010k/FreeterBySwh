/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createInitUnreadBadgeUseCase } from '@/application/useCases/browserWindow/initUnreadBadge';
import { createSetWidgetUnreadUseCase } from '@/application/useCases/widget/setWidgetUnread';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

const src = (source: string, count: number) => [{ source, count, more: false, forYou: false }];

describe('initUnreadBadgeUseCase()', () => {
  it('clears an old badge at the start, and tells the window only when the total changes', async () => {
    const [appStore] = await fixtureAppStore(fixtureAppState({}));
    const setUnreadBadge = jest.fn(async () => undefined);
    const setUnread = createSetWidgetUnreadUseCase({ appStore });
    createInitUnreadBadgeUseCase({ appStore, browserWindow: { show: jest.fn(), setUnreadBadge } })();
    expect(setUnreadBadge.mock.calls).toEqual([[null]]);

    setUnread('W1', src('mail', 2));
    setUnread('W2', src('mail', 2));
    setUnread('W2', src('chat', 1));
    setUnread('W1', []);
    setUnread('W2', []);

    const total = (count: number) => [{ count, more: false, forYou: false }];
    expect(setUnreadBadge.mock.calls).toEqual([[null], total(2), total(3), total(1), [null]]);
  })
})
