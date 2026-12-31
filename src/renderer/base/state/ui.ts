/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {App} from '@/base/app';
import {AppConfig} from '@/base/appConfig';
import {Entity, EntityId} from '@/base/entity';
import {EntityCollection} from '@/base/entityCollection';
import {EntityIdList} from '@/base/entityList';
import {List} from '@/base/list';
import {MemSaverWorkflowList} from '@/base/memSaver';
import {Project} from '@/base/project';
import {WidgetEntityDeps, WorkflowEntityDeps} from '@/base/state/entities';
import {UiThemeKind, defaultUiThemeId} from '@/base/uiTheme';
import {UnreadSource} from '@/base/unread';
import {Widget, WidgetInEnv} from '@/base/widget';
import {WidgetLayoutItemWH, WidgetLayoutItemXY} from '@/base/widgetLayout';
import {WidgetList} from '@/base/widgetList';
import {Workflow} from '@/base/workflow';

export interface DragDropFromPaletteState {
  widgetTypeId?: EntityId;
  widgetCopyId?: EntityId;
}

export interface DragDropFromTopBarListState {
  widgetId: EntityId;
  listItemId: EntityId;
}

export interface DragDropFromWorkflowSwitcherState {
  projectId: EntityId;
  workflowId: EntityId;
}

export interface DragDropFromWorktableLayoutState {
  workflowId: EntityId;
  widgetId: EntityId;
  layoutItemId: EntityId;
  layoutItemWH: WidgetLayoutItemWH;
  sizePx?: { wPx: number; hPx: number };
}

export interface DragDropFromState {
  palette?: DragDropFromPaletteState;
  topBarList?: DragDropFromTopBarListState;
  workflowSwitcher?: DragDropFromWorkflowSwitcherState;
  worktableLayout?: DragDropFromWorktableLayoutState;
}

export interface DragDropOverTopBarListState {
  listItemId: EntityId | null;
}

export interface DragDropOverWorkflowSwitcherState {
  workflowId: EntityId | null;
}

export interface DragDropOverWorktableLayoutState {
  layoutItemId: EntityId;
  layoutItemXY: WidgetLayoutItemXY;
}

export interface DragDropOverState {
  topBarList?: DragDropOverTopBarListState;
  workflowSwitcher?: DragDropOverWorkflowSwitcherState;
  worktableLayout?: DragDropOverWorktableLayoutState;
}

export interface DragDropState {
  from?: DragDropFromState;
  over?: DragDropOverState;
}

export interface PaletteState {
  widgetTypeIds: EntityIdList;
}

/** The unsaved copy of a list that a manager screen edits. Everything is null while the screen is closed. */
export interface ListDraftState<T extends Entity> {
  items: EntityCollection<T> | null;
  /** The order of the list. */
  ids: EntityIdList | null;
  /** Items to delete on Save. */
  deleteIds: Record<EntityId, boolean> | null;
  /** The item whose settings are shown. */
  currentId: EntityId;
}

export interface ProjectManagerState extends ListDraftState<Project> {
  /**
   * Marks projects to duplicate data on Save.
   * key = new project id (copy content to)
   * value = existing project id (copy content from)
   */
  duplicateIds: Record<EntityId, EntityId> | null;
}

export enum ProjectSwitcherPos {
  Hidden = 0,
  TopBar = 1,
  TabBarLeft = 2,
  TabBarRight = 3,
}

export interface ProjectSwitcherState {
  projectIds: EntityIdList;
  currentProjectId: EntityId;
  pos: ProjectSwitcherPos;
}

export type AppManagerState = ListDraftState<App>;

export interface ApplicationSettingsState {
  appConfig: AppConfig | null;
}

export interface ShelfState {
  widgetList: WidgetList;
}

export interface WidgetSettingsState {
  widgetInEnv: WidgetInEnv | null;
}

export interface WorkflowSettingsState {
  workflow: Workflow | null;
}

export enum WorktableStateResizingItemEdgeX {
  Left = -1,
  Right = 1
}

export enum WorktableStateResizingItemEdgeY {
  Top = -1,
  Bottom = 1
}

export interface WorktableStateResizingItemEdges {
  x?: WorktableStateResizingItemEdgeX,
  y?: WorktableStateResizingItemEdgeY
}

export interface WorktableResizingItemState {
  workflowId: EntityId;
  itemId: EntityId;
  edges: WorktableStateResizingItemEdges;
  delta: {
    x?: number;
    y?: number;
  };
  minSize: {
    w: number;
    h: number;
  }
}

export interface WorktableState {
  resizingItem?: WorktableResizingItemState;
}

export interface ModalScreensDataState {
  about?: void;
  appManager: AppManagerState;
  applicationSettings: ApplicationSettingsState;
  projectManager: ProjectManagerState;
  widgetSettings: WidgetSettingsState;
  workflowSettings: WorkflowSettingsState;
}

export type ModalScreenId = keyof ModalScreensDataState;
export type ModalScreenData<I extends ModalScreenId> = ModalScreensDataState[I];

export interface ModalScreensState {
  data: ModalScreensDataState;
  order: List<ModalScreenId>;
}

export interface CopiedEntitiesItem<T extends Entity, Y> extends Entity {
  entity: T;
  deps: Y;
}

export interface CopyEntitiesState<T extends Entity, Y> {
  entities: EntityCollection<CopiedEntitiesItem<T, Y>>;
  list: EntityIdList;
}

export type CopyWidgetsState = CopyEntitiesState<Widget, WidgetEntityDeps>;
export type CopyWorkflowsState = CopyEntitiesState<Workflow, WorkflowEntityDeps>;

export interface CopyState {
  widgets: CopyWidgetsState;
  workflows: CopyWorkflowsState;
}

export interface AppsState {
  appIds: EntityIdList;
}

export interface MemSaverState {
  activeWorkflows: MemSaverWorkflowList;
  workflowTimeouts: Record<EntityId, NodeJS.Timeout>;
}

export enum EditTogglePos {
  Hidden = 0,
  TopBar = 1,
  TabBarLeft = 2,
  TabBarRight = 3,
}

export interface UiState {
  editMode: boolean;
  menuBar: boolean;
  topBar: boolean;
  editTogglePos: EditTogglePos;
  appConfig: AppConfig;
  apps: AppsState;
  dragDrop: DragDropState;
  copy: CopyState;
  memSaver: MemSaverState;
  modalScreens: ModalScreensState;
  palette: PaletteState;
  projectSwitcher: ProjectSwitcherState;
  shelf: ShelfState;
  worktable: WorktableState;
  /**
   * Runtime-only title overrides keyed by widget id. Widgets may publish a
   * derived title (e.g. the webpage widget uses the current page title) via
   * widgetApi.setDynamicTitle. Not persisted and cleared on widget delete.
   */
  widgetDynamicTitles: Record<EntityId, string>;
  /** What is unread in each mounted widget (widgetApi.setUnread). A widget with nothing unread has no entry. Runtime only. */
  widgetUnread: Record<EntityId, readonly UnreadSource[]>;
  /** The OS light/dark mode, for the 'system' Theme setting. Runtime only: init.ts reads it and follows its changes. */
  systemThemeKind: UiThemeKind;
  /** The top-level app menu names ('&File', ...) for the app's own menu bar (TitleBar). Runtime only: initAppMenu sets it. */
  appMenuLabels: string[];
}

/**
 * The Top Bar is drawn inside the workflow bar (the shelf beside the tabs) instead of as its own row. Only a top
 * workflow bar can take it: the shelf is a horizontal list whose widget boxes open downward.
 */
export function isTopBarMerged(ui: Pick<UiState, 'topBar' | 'appConfig'>): boolean {
  return ui.topBar && ui.appConfig.mergeTopBar && ui.appConfig.workflowBarPos === 'top';
}

export function createUiState(): UiState {
  return {
    dragDrop: {},
    editMode: false,
    menuBar: true,
    topBar: true,
    editTogglePos: EditTogglePos.TabBarRight,
    appConfig: {
      mainHotkey: 'CmdOrCtrl+Shift+Space',
      memSaver: {
        activateWorkflowsOnProjectSwitch: true,
        workflowInactiveAfter: -1
      },
      uiTheme: defaultUiThemeId,
      downloadDir: '',
      newTabUrl: '',
      bgColor: '',
      bgImage: '',
      bgImageMode: 'cover',
      bgOpacity: 100,
      workflowBarPos: 'top',
      workflowBarWidth: 200,
      mergeTopBar: true,
      mergedTopBarSide: 'left',
      telemetry: {
        enabled: false,
        idleTimeoutMs: 300000
      }
    },
    apps: {
      appIds: []
    },
    copy: {
      widgets: {
        entities: {},
        list: []
      },
      workflows: {
        entities: {},
        list: []
      }
    },
    memSaver: {
      activeWorkflows: [],
      workflowTimeouts: {}
    },
    modalScreens: {
      data: {
        appManager: {
          currentId: '',
          deleteIds: null,
          ids: null,
          items: null
        },
        applicationSettings: {
          appConfig: null
        },
        projectManager: {
          currentId: '',
          deleteIds: null,
          duplicateIds: null,
          ids: null,
          items: null
        },
        widgetSettings: {
          widgetInEnv: null
        },
        workflowSettings: {
          workflow: null
        },
      },
      order: []
    },
    palette: {
      widgetTypeIds: ['calculator', 'clock', 'commander', 'd-day', 'file-opener', 'link-opener', 'note', 'system-monitor', 'terminal', 'timer', 'to-do-list', 'web-query', 'webpage']
    },
    projectSwitcher: {
      currentProjectId: '',
      projectIds: [],
      pos: ProjectSwitcherPos.TabBarRight,
    },
    shelf: {
      widgetList: []
    },
    worktable: {},
    widgetDynamicTitles: {},
    widgetUnread: {},
    systemThemeKind: 'light',
    appMenuLabels: [],
  }
}
