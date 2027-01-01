/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MenuItem } from '@common/base/menu';
import { AppMenuProvider } from '@/application/interfaces/appMenuProvider';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { AppStore } from '@/application/interfaces/store';
import { ToggleEditModeUseCase } from '@/application/useCases/toggleEditMode';
import { ToggleMenuBarUseCase } from '@/application/useCases/toggleMenuBar';
import { OpenApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/openApplicationSettings';
import { OpenAnalyticsUseCase } from '@/application/useCases/analytics/openAnalytics';
import { OpenAboutUseCase } from '@/application/useCases/about/openAbout';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { AppDataBackupProvider } from '@/application/interfaces/appDataBackupProvider';
import { OpenProjectManagerUseCase } from '@/application/useCases/projectManager/openProjectManager';
import { OpenAppManagerUseCase } from '@/application/useCases/appManager/openAppManager';
import { EditTogglePos, ProjectSwitcherPos } from '@/base/state/ui';
import { ToggleTopBarUseCase } from '@/application/useCases/toggleTopBar';
import { ToggleUiThemeUseCase } from '@/application/useCases/uiTheme/toggleUiTheme';
import { SetProjectSwitcherPositionUseCase } from '@/application/useCases/projectSwitcher/setProjectSwitcherPosition';
import { SetEditTogglePositionUseCase } from '@/application/useCases/setEditTogglePosition';
import { SwitchWorkflowByOffsetUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflowByOffset';
import { SwitchWorkflowByIndexUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflowByIndex';
import { SwitchProjectByOffsetUseCase } from '@/application/useCases/projectSwitcher/switchProjectByOffset';

const urlDownload = 'https://freeter.io/v2/download';
const urlTwitter = 'https://twitter.com/FreeterApp';
const urlCommunity = 'https://community.freeter.io';
const urlFeatureRequests = 'https://community.freeter.io/category/6/feature-requests';
const urlBugReports = 'https://community.freeter.io/category/7/bug-reports';
const urlReleases = 'https://github.com/w1010k/FreeterBySwh/releases';

type Deps = {
  appStore: AppStore;
  appMenu: AppMenuProvider;
  processProvider: ProcessProvider;
  shellProvider: ShellProvider;
  appDataBackupProvider: AppDataBackupProvider;
  /**
   * Writes the pending (debounced) app state and widget data now, so a backup holds the last changes. The writes are
   * sent before the backup request but not awaited, so this is not guaranteed.
   */
  flushAppData: () => void;
  toggleEditModeUseCase: ToggleEditModeUseCase;
  toggleMenuBarUseCase: ToggleMenuBarUseCase;
  toggleTopBarUseCase: ToggleTopBarUseCase;
  toggleUiThemeUseCase: ToggleUiThemeUseCase;
  setProjectSwitcherPositionUseCase: SetProjectSwitcherPositionUseCase;
  setEditTogglePositionUseCase: SetEditTogglePositionUseCase;
  openApplicationSettingsUseCase: OpenApplicationSettingsUseCase;
  openAnalyticsUseCase: OpenAnalyticsUseCase;
  openAboutUseCase: OpenAboutUseCase;
  openProjectManagerUseCase: OpenProjectManagerUseCase;
  openAppManagerUseCase: OpenAppManagerUseCase;
  switchWorkflowByOffsetUseCase: SwitchWorkflowByOffsetUseCase;
  switchWorkflowByIndexUseCase: SwitchWorkflowByIndexUseCase;
  switchProjectByOffsetUseCase: SwitchProjectByOffsetUseCase;
  /** Opens a top-level menu from the app's own title bar. */
  openTitleBarMenu: (index: number) => void;
}


export function createInitAppMenuUseCase({
  appStore,
  appMenu,
  processProvider,
  shellProvider,
  appDataBackupProvider,
  flushAppData,
  toggleEditModeUseCase,
  toggleMenuBarUseCase,
  toggleTopBarUseCase,
  toggleUiThemeUseCase,
  setProjectSwitcherPositionUseCase,
  setEditTogglePositionUseCase,
  openApplicationSettingsUseCase,
  openAnalyticsUseCase,
  openAboutUseCase,
  openProjectManagerUseCase,
  openAppManagerUseCase,
  switchWorkflowByOffsetUseCase,
  switchWorkflowByIndexUseCase,
  switchProjectByOffsetUseCase,
  openTitleBarMenu,
}: Deps) {
  const { isMac, isDevMode, hasAppTitleBar } = processProvider.getProcessInfo();

  /** The main screen is behind an open modal screen, so an action on it does nothing then. */
  const onMainScreen = (action: () => void) => async () => {
    if (appStore.get().ui.modalScreens.order.length === 0) {
      action();
    }
  };

  const itemSeparator: MenuItem = {
    type: 'separator'
  }

  const itemSettings: MenuItem = {
    accelerator: 'CmdOrCtrl+,',
    doAction: async () => openApplicationSettingsUseCase(),
    label: 'Settings'
  };

  const itemOpenDataFolder: MenuItem = {
    doAction: async () => { await shellProvider.openAppDataDir(); },
    label: 'Open Data Folder'
  };

  const itemBackUpData: MenuItem = {
    doAction: async () => {
      flushAppData();
      await appDataBackupProvider.backUp();
    },
    label: 'Back Up Data…'
  };

  const itemRestoreData: MenuItem = {
    doAction: async () => { await appDataBackupProvider.restore(); },
    label: 'Restore Data…'
  };

  const itemAbout: MenuItem = {
    label: 'About AceDeck',
    doAction: async () => openAboutUseCase()
  }

  const itemCheckUpdates: MenuItem = {
    doAction: async () => shellProvider.openExternal(urlDownload),
    label: 'Original Freeter Downloads'
  };

  const itemQuit: MenuItem = {
    role: 'quit'
  }

  const menuApp: MenuItem = {
    label: 'AceDeck',
    submenu: [
      itemAbout,
      itemSeparator,
      itemSettings,
      itemOpenDataFolder,
      itemBackUpData,
      itemRestoreData,
      itemSeparator,
      itemCheckUpdates,
      itemSeparator,
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      itemSeparator,
      itemQuit
    ]
  }

  const menuFile: MenuItem = {
    label: '&File',
    submenu: [
      itemSettings,
      itemOpenDataFolder,
      itemBackUpData,
      itemRestoreData,
      itemSeparator,
      itemQuit
    ]
  }

  const createMenuEdit: (
    editMode: boolean,
  ) => MenuItem = (editMode) => ({
    label: '&Edit',
    submenu: [
      {
        accelerator: 'CmdOrCtrl+E',
        label: `${editMode ? 'Disable' : 'Enable'} Edit Mode`,
        doAction: onMainScreen(toggleEditModeUseCase)
      },
      itemSeparator,
      {
        role: 'undo'
      }, {
        role: 'redo'
      }, itemSeparator, {
        role: 'cut'
      }, {
        role: 'copy'
      }, {
        role: 'paste'
      }, {
        role: 'selectAll'
      }
    ]
  })

  const createMenuView: (
    menuBar: boolean,
    topBar: boolean,
    prjSwitcherPos: ProjectSwitcherPos,
    editTogglePos: EditTogglePos,
  ) => MenuItem = (menuBar, topBar, prjSwitcherPos, editTogglePos) => ({
    label: '&View',
    submenu: [
      {
        label: 'Appearance',
        submenu: [
          { role: 'togglefullscreen' },
          ...(!isMac
            ? [{
              label: menuBar ? 'Hide Menu Bar (ALT to restore)' : 'Show Menu Bar',
              doAction: async () => toggleMenuBarUseCase()
            }]
            : []
          ),
          {
            label: topBar ? 'Hide Top Bar' : 'Show Top Bar',
            doAction: async () => toggleTopBarUseCase()
          },
          {
            accelerator: 'CmdOrCtrl+Shift+L',
            label: 'Switch Light/Dark Theme',
            doAction: async () => toggleUiThemeUseCase()
          },
          itemSeparator,
          {
            label: 'Project Switcher Position',
            submenu: [
              {
                label: 'On Top Bar',
                type: 'radio',
                checked: prjSwitcherPos === ProjectSwitcherPos.TopBar,
                doAction: async () => setProjectSwitcherPositionUseCase(ProjectSwitcherPos.TopBar)
              },
              {
                label: 'On Tab Bar (Left)',
                type: 'radio',
                checked: prjSwitcherPos === ProjectSwitcherPos.TabBarLeft,
                doAction: async () => setProjectSwitcherPositionUseCase(ProjectSwitcherPos.TabBarLeft)
              },
              {
                label: 'On Tab Bar (Right)',
                type: 'radio',
                checked: prjSwitcherPos === ProjectSwitcherPos.TabBarRight,
                doAction: async () => setProjectSwitcherPositionUseCase(ProjectSwitcherPos.TabBarRight)
              },
              {
                label: 'Hidden',
                type: 'radio',
                checked: prjSwitcherPos === ProjectSwitcherPos.Hidden,
                doAction: async () => setProjectSwitcherPositionUseCase(ProjectSwitcherPos.Hidden)
              },
            ]
          },
          {
            label: 'Edit Mode Toggle Position',
            submenu: [
              {
                label: 'On Top Bar',
                type: 'radio',
                checked: editTogglePos === EditTogglePos.TopBar,
                doAction: async () => setEditTogglePositionUseCase(EditTogglePos.TopBar)
              },
              {
                label: 'On Tab Bar (Left)',
                type: 'radio',
                checked: editTogglePos === EditTogglePos.TabBarLeft,
                doAction: async () => setEditTogglePositionUseCase(EditTogglePos.TabBarLeft)
              },
              {
                label: 'On Tab Bar (Right)',
                type: 'radio',
                checked: editTogglePos === EditTogglePos.TabBarRight,
                doAction: async () => setEditTogglePositionUseCase(EditTogglePos.TabBarRight)
              },
              {
                label: 'Hidden',
                type: 'radio',
                checked: editTogglePos === EditTogglePos.Hidden,
                doAction: async () => setEditTogglePositionUseCase(EditTogglePos.Hidden)
              },
            ]
          },
        ]
      },
      itemSeparator,
      {
        accelerator: 'Ctrl+Tab',
        label: 'Next Workflow',
        doAction: onMainScreen(() => switchWorkflowByOffsetUseCase(1))
      },
      {
        accelerator: 'Ctrl+Shift+Tab',
        label: 'Previous Workflow',
        doAction: onMainScreen(() => switchWorkflowByOffsetUseCase(-1))
      },
      {
        label: 'Go to Workflow',
        submenu: Array.from({ length: 9 }, (_, i) => ({
          accelerator: `CmdOrCtrl+${i + 1}`,
          label: `Workflow ${i + 1}`,
          doAction: onMainScreen(() => switchWorkflowByIndexUseCase(i))
        }))
      },
      itemSeparator,
      {
        accelerator: 'CmdOrCtrl+Shift+]',
        label: 'Next Project',
        doAction: onMainScreen(() => switchProjectByOffsetUseCase(1))
      },
      {
        accelerator: 'CmdOrCtrl+Shift+[',
        label: 'Previous Project',
        doAction: onMainScreen(() => switchProjectByOffsetUseCase(-1))
      },
      itemSeparator,
      {
        accelerator: 'CmdOrCtrl+Shift+A',
        label: 'Analytics',
        doAction: async () => openAnalyticsUseCase()
      },
      itemSeparator,
      {
        label: 'Manage Projects',
        doAction: async () => openProjectManagerUseCase()
      },
      {
        label: 'Manage Apps',
        doAction: async () => openAppManagerUseCase()
      },
    ]
  })

  const itemReleases: MenuItem = {
    doAction: async () => shellProvider.openExternal(urlReleases),
    label: 'AceDeck Releases'
  };
  const itemTwitter: MenuItem = {
    doAction: async () => shellProvider.openExternal(urlTwitter),
    label: 'Original Freeter on Twitter'
  };
  const itemCommunity: MenuItem = {
    doAction: async () => shellProvider.openExternal(urlCommunity),
    label: 'Original Freeter Community'
  };
  const itemFeatureRequests: MenuItem = {
    doAction: async () => shellProvider.openExternal(urlFeatureRequests),
    label: 'Original Freeter Feature Requests'
  };
  const itemReportIssue: MenuItem = {
    doAction: async () => shellProvider.openExternal(urlBugReports),
    label: 'Original Freeter Bug Reports'
  };

  const menuHelp: MenuItem = {
    label: '&Help',
    submenu: [
      itemReleases,
      itemSeparator,
      itemTwitter,
      itemCommunity,
      itemFeatureRequests,
      itemReportIssue,
      ...(isMac
        ? []
        : [
          itemSeparator,
          itemCheckUpdates,
          itemSeparator,
          itemAbout
        ]
      )
    ]
  }
  const menuDev: MenuItem = {
    label: 'Dev',
    submenu: [
      { role: 'reload' },
      { role: 'forceReload' },
      itemSeparator,
      { role: 'toggleDevTools' }
    ]
  }


  /** Alt+letter for the title bar's menus while a webview has the focus: the page's unused keys reach only accelerators. */
  const withTitleBarKeys = (menus: MenuItem[]): MenuItem[] => {
    const keys = menus.flatMap<MenuItem>(({ label }, index) => {
      const letter = label?.match(/&(\w)/)?.[1];
      return letter
        ? [{ accelerator: `Alt+${letter.toUpperCase()}`, label, visible: false, doAction: async () => openTitleBarMenu(index) }]
        : [];
    });
    const [first, ...rest] = menus;
    return [{ ...first, submenu: [...(first.submenu ?? []), ...keys] }, ...rest];
  }

  const initAppMenuUseCase = () => {
    appStore.subscribe(state => ({
      isLoading: state.isLoading,
      menuBar: state.ui.menuBar,
    }), ({
      isLoading,
      menuBar,
    }) => {
      if (!isLoading) {
        appMenu.setAutoHide(!menuBar)
      }
    }, { fireImmediately: true });

    appStore.subscribe(state => ({
      isLoading: state.isLoading,
      editMode: state.ui.editMode,
      menuBar: state.ui.menuBar,
      topBar: state.ui.topBar,
      prjSwitcherPos: state.ui.projectSwitcher.pos,
      editTogglePos: state.ui.editTogglePos,
    }), ({
      isLoading,
      editMode,
      menuBar,
      topBar,
      prjSwitcherPos,
      editTogglePos
    }) => {
      if (!isLoading) {
        const menus = [
          (isMac ? menuApp : menuFile),
          createMenuEdit(editMode),
          createMenuView(menuBar, topBar, prjSwitcherPos, editTogglePos),
          menuHelp,
          ...(isDevMode
            ? [menuDev]
            : []
          )
        ];
        appMenu.setMenu(hasAppTitleBar ? withTitleBarKeys(menus) : menus);
        const labels = menus.map(m => m.label ?? '');
        const state = appStore.get();
        if (labels.join('\n') !== state.ui.appMenuLabels.join('\n')) {
          appStore.set({ ...state, ui: { ...state.ui, appMenuLabels: labels } });
        }
      }
    }, { fireImmediately: true });
  }

  return initAppMenuUseCase;
}

export type InitAppMenuUseCase = ReturnType<typeof createInitAppMenuUseCase>;
