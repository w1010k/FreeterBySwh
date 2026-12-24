/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSwitchWorkflowByIndexUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflowByIndex';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectAInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureProjectSwitcher } from '@tests/base/state/fixtures/projectSwitcher';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

async function setup(currentProjectId = 'P') {
  const [appStore] = await fixtureAppStore(fixtureAppState({
    entities: { projects: { ...fixtureProjectAInColl({ id: 'P', workflowIds: ['W1', 'W2', 'W3'], currentWorkflowId: 'W1' }) } },
    ui: { projectSwitcher: fixtureProjectSwitcher({ currentProjectId, projectIds: ['P'] }) }
  }));
  const switchWorkflowUseCase = jest.fn();
  return { switchWorkflowUseCase, useCase: createSwitchWorkflowByIndexUseCase({ appStore, switchWorkflowUseCase }) };
}

describe('switchWorkflowByIndexUseCase()', () => {
  it('switches to the tab at the index', async () => {
    const { useCase, switchWorkflowUseCase } = await setup();
    useCase(2);
    expect(switchWorkflowUseCase.mock.calls).toEqual([['P', 'W3']]);
  });

  it.each([['the current tab', 0], ['a tab that does not exist', 3]])('does nothing for %s', async (_name, index) => {
    const { useCase, switchWorkflowUseCase } = await setup();
    useCase(index);
    expect(switchWorkflowUseCase).not.toHaveBeenCalled();
  });

  it('does nothing without a current project', async () => {
    const { useCase, switchWorkflowUseCase } = await setup('');
    useCase(1);
    expect(switchWorkflowUseCase).not.toHaveBeenCalled();
  });
});
