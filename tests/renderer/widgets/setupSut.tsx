/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReactComponent, SettingsEditorReactComponentProps, WidgetApi, WidgetReactComponentProps, WidgetEnv, EntityId, WidgetSettingsApi, WidgetSettings, SharedState, WidgetType} from '@/widgets/appModules';
import { WidgetApiModuleName } from '@/base/widgetApi';
import { render, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fixtureProcessInfoLinux } from '@testscommon/base/fixtures/process';
import { JSX, useState } from 'react';

function setupSut<T>(
  compFactory: (settings: T, setVal: (newVal: T) => void, sharedState: SharedState) => JSX.Element,
  initSettings: T,
  sharedState?: Partial<SharedState>
) {
  let settings: T;
  const getSettings = () => settings;
  let setSettings: (newVal: T) => void;
  const emptySharedState: SharedState = {
    apps: {
      appIds: [],
      apps: {}
    },
    sharedDataKeys: {
      sharedDataKeys: {}
    },
    uiTheme: {
      themeId: 'light'
    }
  }

  function Sut() {
    const [val, setVal] = useState(initSettings)
    settings = val;
    setSettings= (newVal) => act(()=>setVal(newVal));
    return compFactory(settings, setVal, (sharedState || emptySharedState) as SharedState);
  }

  const comp = render(<Sut></Sut>);

  return {
    userEvent,
    fireEvent,
    getSettings,
    setSettings: setSettings!,
    comp
  }
}

export interface SetupSettingsSutOptional {
  mockSettingsApi?: {
    [P in keyof WidgetSettingsApi<WidgetSettings>]?: WidgetSettingsApi<WidgetSettings>[P] extends Record<string, unknown>
    ? Partial<WidgetSettingsApi<WidgetSettings>[P]>
    : WidgetSettingsApi<WidgetSettings>[P]
  }
  sharedState?: Partial<SharedState>
}

export function setupSettingsSut<T>(reactComp: ReactComponent<SettingsEditorReactComponentProps<T>>, initSettings: T, optional?: SetupSettingsSutOptional) {
  const mockSettingsApi = optional?.mockSettingsApi || {};
  const {Comp} = reactComp;
  return setupSut(
    (settings, setVal, sharedState) => (
      <Comp
        settings={settings}
        settingsApi={{
          updateSettings: setVal,
          dialog: {
            showOpenDirDialog: jest.fn(),
            showOpenFileDialog: jest.fn(),
            showAppManager: jest.fn(),
            ...mockSettingsApi.dialog
          },
          sharedDataKey: {
            create: jest.fn(() => 'KEY-ID'),
            delete: jest.fn(async () => undefined),
            ...mockSettingsApi.sharedDataKey
          }
        }}
        sharedState={sharedState}
      ></Comp>
    ),
    initSettings,
    optional?.sharedState
  );
}

export interface SetupWidgetSutOptional {
  widgetId?: EntityId;
  env?: WidgetEnv;
  mockWidgetApi?: {[P in keyof WidgetApi]?: WidgetApi[P] extends Record<string, unknown> ? Partial<WidgetApi[P]> : WidgetApi[P]}
  sharedState?: Partial<SharedState>;
}

export function setupWidgetSut<T>(widgetType: WidgetType<T>, initSettings: T, optional?: SetupWidgetSutOptional) {
  const env = optional?.env || {area: 'shelf'};
  const widgetId = optional?.widgetId || 'WIDGET-ID';
  const mockWidgetApi = optional?.mockWidgetApi || {};
  const {Comp} = widgetType.widgetComp as ReactComponent<WidgetReactComponentProps<T>>;
  const common = {
    updateActionBar: mockWidgetApi.updateActionBar || jest.fn(),
    setHeaderTabs: mockWidgetApi.setHeaderTabs || jest.fn(),
    setContextMenuFactory: mockWidgetApi.setContextMenuFactory || jest.fn(),
    exposeApi: mockWidgetApi.exposeApi || jest.fn(),
    setDynamicTitle: mockWidgetApi.setDynamicTitle || jest.fn(),
    setUnread: mockWidgetApi.setUnread || jest.fn(),
    logActivity: mockWidgetApi.logActivity || jest.fn(),
    confirm: mockWidgetApi.confirm || jest.fn(async () => false),
    revealWidget: mockWidgetApi.revealWidget || jest.fn(),
    updateSettings: mockWidgetApi.updateSettings || jest.fn(),
    getNewTabUrl: mockWidgetApi.getNewTabUrl || jest.fn(() => ''),
  };
  const modules: Pick<WidgetApi, WidgetApiModuleName> = {
    clipboard: {
      writeBookmark: jest.fn(),
      writeText: jest.fn(),
      copyImageAt: jest.fn(),
      ...mockWidgetApi.clipboard
    },
    dataStorage: {
      clear: jest.fn(),
      getKeys: jest.fn(),
      getText: jest.fn(),
      remove: jest.fn(),
      setText: jest.fn(),
      getJson: jest.fn(),
      setJson: jest.fn(),
      ...mockWidgetApi.dataStorage
    },
    process: {
      getProcessInfo: jest.fn(()=>fixtureProcessInfoLinux({browser: {name: 'Chrome', ver: '1.2.3'}, os: {name: 'linux', ver: '5.6.7'}})),
      ...mockWidgetApi.process
    },
    icon: {
      getFileIcon: jest.fn(async () => null),
      getFavicon: jest.fn(async () => null),
      ...mockWidgetApi.icon
    },
    shell: {
      openApp: jest.fn(),
      openExternalUrl: jest.fn(),
      openPath: jest.fn(),
      ...mockWidgetApi.shell
    },
    fs: {
      getHomeDir: jest.fn(async () => ''),
      ...mockWidgetApi.fs
    },
    terminal: {
      execCmdLines: jest.fn(),
      ...mockWidgetApi.terminal
    },
    widgets: {
      getWidgetsInCurrentWorkflow: jest.fn(),
      ...mockWidgetApi.widgets
    },
    systemStats: {
      getStats: jest.fn(),
      ...mockWidgetApi.systemStats
    },
    translate: {
      translateTexts: jest.fn(async (texts: string[]) => texts),
      ...mockWidgetApi.translate
    },
    sitePermissions: {
      answer: jest.fn(async () => undefined),
      change: jest.fn(async () => undefined),
      ...mockWidgetApi.sitePermissions
    },
    ai: {
      send: jest.fn(async () => undefined),
      stop: jest.fn(async () => undefined),
      answer: jest.fn(async () => undefined),
      tabOpened: jest.fn(async () => undefined),
      reload: jest.fn(async () => undefined),
      close: jest.fn(async () => undefined),
      ...mockWidgetApi.ai
    },
    pty: {
      create: jest.fn(async () => ({ ok: true as const, terminalId: 'TERM-ID' })),
      write: jest.fn(),
      resize: jest.fn(),
      kill: jest.fn(),
      buffer: jest.fn(async () => undefined),
      onData: jest.fn(() => () => undefined),
      onExit: jest.fn(() => () => undefined),
      onTitle: jest.fn(() => () => undefined),
      shells: jest.fn(async () => []),
      ...mockWidgetApi.pty
    }
  };
  const allModules = Object.keys(modules) as WidgetApiModuleName[];
  const declared = widgetType.requiresApi ?? [];
  const undeclaredMocks = allModules.filter(name => name in mockWidgetApi && !declared.includes(name));
  if (undeclaredMocks.length > 0) {
    throw new Error(`mockWidgetApi mocks ${undeclaredMocks.join(', ')}, which the widget type does not declare in requiresApi`);
  }
  const widgetApi = { ...common, ...Object.fromEntries(declared.map(name => [name, modules[name]])) } as WidgetApi;
  return {
    ...setupSut(
      (settings, _, sharedState) => (
        <Comp
          id={widgetId}
          env={env}
          settings={settings}
          widgetApi={widgetApi}
          sharedState={sharedState}
        ></Comp>
      ),
      initSettings,
      optional?.sharedState
    ),
    widgetApi
  }
}
