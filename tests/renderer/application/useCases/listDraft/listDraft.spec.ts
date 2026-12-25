/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createAppDraftUseCases } from '@/application/useCases/appManager/appDraft';
import { createProjectDraftUseCases } from '@/application/useCases/projectManager/projectDraft';
import { AppManagerState, ProjectManagerState } from '@/base/state/ui';
import { fixtureAppA, fixtureAppB, fixtureAppSettingsA } from '@tests/base/fixtures/app';
import { fixtureProjectA, fixtureProjectB, fixtureProjectSettingsA } from '@tests/base/fixtures/project';
import { fixtureAppManager } from '@tests/base/state/fixtures/appManager';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureModalScreens, fixtureModalScreensData } from '@tests/base/state/fixtures/modalScreens';
import { fixtureProjectManager } from '@tests/base/state/fixtures/projectManager';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

const newId = 'NEW-ID';
const idGenerator = () => newId;

async function setupProjects(draft: Partial<ProjectManagerState>) {
  const projectManager = fixtureProjectManager(draft);
  const [appStore] = await fixtureAppStore(fixtureAppState({
    ui: { modalScreens: fixtureModalScreens({ data: fixtureModalScreensData({ projectManager }), order: ['projectManager'] }) }
  }));
  return {
    appStore,
    useCases: createProjectDraftUseCases({ appStore, idGenerator }),
    getDraft: () => appStore.get().ui.modalScreens.data.projectManager,
  };
}
async function setupApps(draft: Partial<AppManagerState>) {
  const appManager = fixtureAppManager(draft);
  const [appStore] = await fixtureAppStore(fixtureAppState({
    ui: { modalScreens: fixtureModalScreens({ data: fixtureModalScreensData({ appManager }), order: ['appManager'] }) }
  }));
  return {
    appStore,
    useCases: createAppDraftUseCases({ appStore, idGenerator }),
    getDraft: () => appStore.get().ui.modalScreens.data.appManager,
  };
}

const appA = fixtureAppA({ settings: fixtureAppSettingsA({ name: 'App 1' }) });
const appB = fixtureAppB();
const openApps = { items: { [appA.id]: appA, [appB.id]: appB }, ids: [appA.id, appB.id], deleteIds: {}, currentId: appA.id };
const projectA = fixtureProjectA({ settings: fixtureProjectSettingsA({ name: 'Project 1' }), workflowIds: ['W1', 'W2'], currentWorkflowId: 'W2' });
const projectB = fixtureProjectB();
const openProjects = {
  items: { [projectA.id]: projectA, [projectB.id]: projectB }, ids: [projectA.id, projectB.id], deleteIds: {}, duplicateIds: {}, currentId: projectA.id
};

describe('list draft use cases', () => {
  it('add() puts a new item with a free name at the end and selects it', async () => {
    const { useCases, getDraft } = await setupApps(openApps);
    useCases.add();
    expect(getDraft()).toEqual({
      ...openApps,
      items: { ...openApps.items, [newId]: { id: newId, settings: { name: 'App 2', execPath: '', cmdArgs: '' } } },
      ids: [appA.id, appB.id, newId],
      currentId: newId,
    });
  });

  it('duplicate() puts a copy with all settings and a copy name at the end and selects it', async () => {
    const { useCases, getDraft } = await setupApps(openApps);
    useCases.duplicate(appA.id);
    expect(getDraft().items?.[newId]).toEqual({ ...appA, id: newId, settings: { ...appA.settings, name: 'App 1 Copy 1' } });
    expect(getDraft().ids).toEqual([appA.id, appB.id, newId]);
    expect(getDraft().currentId).toBe(newId);
  });

  it('select() shows an item, toggleDeletion() marks it and removes the mark', async () => {
    const { useCases, getDraft } = await setupApps(openApps);
    useCases.select(appB.id);
    expect(getDraft()).toEqual({ ...openApps, currentId: appB.id });
    useCases.toggleDeletion(appA.id);
    useCases.toggleDeletion(appB.id);
    expect(getDraft().deleteIds).toEqual({ [appA.id]: true, [appB.id]: true });
    useCases.toggleDeletion(appA.id);
    expect(getDraft().deleteIds).toEqual({ [appA.id]: false, [appB.id]: true });
  });

  it('reorder() and updateSettings() change only the order and only the item', async () => {
    const { useCases, getDraft } = await setupApps(openApps);
    useCases.reorder([appB.id, appA.id]);
    expect(getDraft()).toEqual({ ...openApps, ids: [appB.id, appA.id] });
    const settings = fixtureAppSettingsA({ name: 'Renamed' });
    useCases.updateSettings(appA.id, settings);
    expect(getDraft()).toEqual({ ...openApps, ids: [appB.id, appA.id], items: { ...openApps.items, [appA.id]: { ...appA, settings } } });
  });

  it('edits the draft only, and close() drops it', async () => {
    const { appStore, useCases, getDraft } = await setupApps(openApps);
    const { entities, ui: { apps } } = appStore.get();
    useCases.add();
    useCases.toggleDeletion(appA.id);
    useCases.reorder([]);
    expect(appStore.get().entities).toBe(entities);
    expect(appStore.get().ui.apps).toBe(apps);
    useCases.close();
    expect(getDraft()).toEqual({ items: null, ids: null, deleteIds: null, currentId: '' });
    expect(appStore.get().ui.modalScreens.order).toEqual([]);
  });

  it('changes nothing while the screen is closed, or for an item that is not there', async () => {
    const { appStore, useCases } = await setupApps({});
    const before = appStore.get();
    useCases.add();
    useCases.duplicate(appA.id);
    useCases.toggleDeletion(appA.id);
    useCases.reorder([appA.id]);
    useCases.updateSettings(appA.id, appA.settings);
    expect(appStore.get()).toBe(before);

    const open = await setupApps(openApps);
    const openBefore = open.appStore.get();
    open.useCases.duplicate('NO-SUCH-ID');
    expect(open.appStore.get()).toBe(openBefore);
  });

  describe('of projects', () => {
    it('add() makes a project without workflows (Save gives it one)', async () => {
      const { useCases, getDraft } = await setupProjects(openProjects);
      useCases.add();
      expect(getDraft().items?.[newId]).toEqual({
        id: newId, settings: { name: 'Project 2', memSaver: {} }, workflowIds: [], currentWorkflowId: ''
      });
      expect(getDraft().duplicateIds).toEqual({});
    });

    it('duplicate() copies the settings, not the workflows, and notes the project to copy them from', async () => {
      const { useCases, getDraft } = await setupProjects(openProjects);
      useCases.duplicate(projectA.id);
      expect(getDraft().items?.[newId]).toEqual({
        id: newId, settings: { ...projectA.settings, name: 'Project 1 Copy 1' }, workflowIds: [], currentWorkflowId: ''
      });
      expect(getDraft().duplicateIds).toEqual({ [newId]: projectA.id });
    });

    it('duplicate() of an unsaved copy notes the project the copy came from', async () => {
      const { useCases, getDraft } = await setupProjects({ ...openProjects, duplicateIds: { [projectB.id]: projectA.id } });
      useCases.duplicate(projectB.id);
      expect(getDraft().duplicateIds).toEqual({ [projectB.id]: projectA.id, [newId]: projectA.id });
    });

    it('close() drops the draft with its notes', async () => {
      const { useCases, getDraft } = await setupProjects(openProjects);
      useCases.close();
      expect(getDraft()).toEqual({ items: null, ids: null, deleteIds: null, duplicateIds: null, currentId: '' });
    });
  });
});
