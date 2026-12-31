/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSetWidgetUnreadUseCase } from '@/application/useCases/widget/setWidgetUnread';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

const unread = [{ source: 'a', count: 1, more: false, forYou: false }];

describe('setWidgetUnreadUseCase()', () => {
  it('keeps an entry only for a widget with something unread, and writes only a change', async () => {
    const [appStore] = await fixtureAppStore(fixtureAppState({}));
    const useCase = createSetWidgetUnreadUseCase({ appStore });
    const before = appStore.get();

    useCase('W1', []);
    expect(appStore.get()).toBe(before);

    useCase('W1', unread);
    useCase('W2', unread);
    const { widgetUnread } = appStore.get().ui;
    expect(widgetUnread).toEqual({ W1: unread, W2: unread });
    useCase('W1', [{ ...unread[0] }]);
    expect(appStore.get().ui.widgetUnread).toBe(widgetUnread);

    useCase('W1', []);
    expect(appStore.get().ui.widgetUnread).toEqual({ W2: unread });
  })
})
