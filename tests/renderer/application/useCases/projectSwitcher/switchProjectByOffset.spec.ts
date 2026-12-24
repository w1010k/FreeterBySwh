/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSwitchProjectByOffsetUseCase } from '@/application/useCases/projectSwitcher/switchProjectByOffset';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectSwitcher } from '@tests/base/state/fixtures/projectSwitcher';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

async function setup(projectIds: string[], currentProjectId: string) {
  const [appStore] = await fixtureAppStore(fixtureAppState({ ui: { projectSwitcher: fixtureProjectSwitcher({ projectIds, currentProjectId }) } }));
  const switchProjectUseCase = jest.fn();
  return { switchProjectUseCase, useCase: createSwitchProjectByOffsetUseCase({ appStore, switchProjectUseCase }) };
}

describe('switchProjectByOffsetUseCase()', () => {
  it.each([
    ['next', 'A', 1, 'B'],
    ['previous', 'B', -1, 'A'],
    ['next from the last (wraps)', 'C', 1, 'A'],
    ['previous from the first (wraps)', 'A', -1, 'C'],
  ] as const)('switches to the %s project', async (_name, current, offset, expected) => {
    const { useCase, switchProjectUseCase } = await setup(['A', 'B', 'C'], current);
    useCase(offset);
    expect(switchProjectUseCase.mock.calls).toEqual([[expected]]);
  });

  it.each([[[]], [['A']]])('does nothing with projects %j', async projectIds => {
    const { useCase, switchProjectUseCase } = await setup(projectIds, 'A');
    useCase(1);
    expect(switchProjectUseCase).not.toHaveBeenCalled();
  });
});
