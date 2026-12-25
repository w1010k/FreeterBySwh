/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { locateWidgetData, widgetDataScope } from '@/base/widgetDataLocation';
import { sharedStorageId } from '@common/base/sharedStorageId';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';

const widgetId = 'WIDGET-ID';
const stateWith = (type: string, settings = {}) => fixtureAppState({
  entities: { widgets: { [widgetId]: fixtureWidgetA({ id: widgetId, type, settings }) } }
});

describe('widgetDataLocation', () => {
  it('widgetDataScope() is the project on a workflow and the app on the shelf', () => {
    expect(widgetDataScope({ area: 'workflow', projectId: 'P', workflowId: 'W' })).toBe('P');
    expect(widgetDataScope({ area: 'shelf' })).toBe('app');
    expect(widgetDataScope({ area: 'workflow', projectId: 'P', workflowId: 'W', isPreview: true })).toBe('P');
  });

  it('keeps ordinary widgets in their own storage', () => {
    expect(locateWidgetData(stateWith('note', { sharedKeyId: null }), { widgetId, widgetType: 'note', scope: 'P' }))
      .toEqual({ store: 'widget', id: widgetId });
  });

  it('follows the shared data key of the current settings', () => {
    expect(locateWidgetData(stateWith('note', { sharedKeyId: 'KEY' }), { widgetId, widgetType: 'note', scope: 'P' }))
      .toEqual({ store: 'shared', id: sharedStorageId('note', 'KEY'), sharedKeyId: 'KEY' });
  });

  it('puts To-Do lists in the bucket of the given scope, also after the widget was deleted', () => {
    const location = { store: 'shared', id: sharedStorageId('to-do-list', 'P') };
    const mounted = { widgetId, widgetType: 'to-do-list', scope: 'P' };
    expect(locateWidgetData(stateWith('to-do-list'), mounted)).toEqual(location);
    expect(locateWidgetData(fixtureAppState({}), mounted)).toEqual(location);
  });
});
