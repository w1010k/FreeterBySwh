/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { LayoutItemNudge, NudgeLayoutItemUseCase } from '@/application/useCases/worktable/nudgeLayoutItem';
import { ShowWidgetContextMenuUseCase } from '@/application/useCases/widget/showWidgetContextMenu';
import { entityStateActions } from '@/base/state/actions';
import { Widget, WidgetContextMenuFactory, WidgetEnv, WidgetMenuItem, getWidgetDisplayName } from '@/base/widget';
import { ActionBarItem, ActionBarItems } from '@/base/actionBar';
import { contextMenuForTextInput } from '@/base/contextMenu';
import { WidgetHeaderTabs } from '@/base/widgetApi';
import { widgetDataScope } from '@/base/widgetDataLocation';
import { UseAppState } from '@/ui/hooks/appState';
import { useWidgetTypeComp } from '@/ui/hooks/useWidgetTypeComp';
import { useCallback, useMemo, useState } from 'react';
import { ReactContextMenuEvent } from '@/ui/types/events';
import { GetWidgetApiUseCase } from '@/application/useCases/widget/getWidgetApi';
import { delete14Svg, more14Svg, settings14Svg } from '@/ui/assets/images/appIcons';
import { OpenWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/openWidgetSettings';
import { DeleteWidgetUseCase } from '@/application/useCases/widget/deleteWidget';
import { EntityId } from '@/base/entity';
import { CopyWidgetUseCase } from '@/application/useCases/widget/copyWidget';
import { ShowContextMenuUseCase } from '@/application/useCases/contextMenu/showContextMenu';
import { createSharedState, sharedStateEquals } from '@/base/state/shared';
import { SetExposedApiUseCase } from '@/application/useCases/widget/setExposedApi';
import { SetWidgetDynamicTitleUseCase } from '@/application/useCases/widget/setWidgetDynamicTitle';
import { SetWidgetUnreadUseCase } from '@/application/useCases/widget/setWidgetUnread';
import { LogTelemetryActivityUseCase } from '@/application/useCases/telemetry/logTelemetryActivity';

type Deps = {
  useAppState: UseAppState;
  nudgeLayoutItemUseCase: NudgeLayoutItemUseCase;
  showContextMenuUseCase: ShowContextMenuUseCase;
  showWidgetContextMenuUseCase: ShowWidgetContextMenuUseCase;
  getWidgetApiUseCase: GetWidgetApiUseCase;
  openWidgetSettingsUseCase: OpenWidgetSettingsUseCase;
  deleteWidgetUseCase: DeleteWidgetUseCase;
  copyWidgetUseCase: CopyWidgetUseCase;
  setExposedApiUseCase: SetExposedApiUseCase;
  setWidgetDynamicTitleUseCase: SetWidgetDynamicTitleUseCase;
  setWidgetUnreadUseCase: SetWidgetUnreadUseCase;
  logTelemetryActivityUseCase: LogTelemetryActivityUseCase;
}

export interface WidgetProps {
  widget: Widget;
  env: WidgetEnv;
  maximizeAction?: ActionBarItem;
}

function getContextId(el: HTMLElement): string {
  let curEl: HTMLElement | null = el;
  while (curEl) {
    const contextId = curEl.getAttribute('data-widget-context');
    if (contextId !== null) {
      return contextId;
    }
    curEl = curEl.parentElement;
  }
  return '';
}

export function createWidgetViewModelHook({
  useAppState,
  nudgeLayoutItemUseCase,
  showContextMenuUseCase,
  showWidgetContextMenuUseCase,
  getWidgetApiUseCase,
  openWidgetSettingsUseCase,
  deleteWidgetUseCase,
  copyWidgetUseCase,
  setExposedApiUseCase,
  setWidgetDynamicTitleUseCase,
  setWidgetUnreadUseCase,
  logTelemetryActivityUseCase,
}: Deps) {
  /**
   * What is possible is read when the menu opens; a step that would change nothing (an edge, the minimum size) is
   * disabled.
   */
  const createLayoutMenuItems = (id: EntityId, env: WidgetEnv): WidgetMenuItem[] => {
    if (env.area !== 'workflow') {
      return [];
    }
    const step = (label: string, nudge: LayoutItemNudge): WidgetMenuItem => ({
      label,
      enabled: nudgeLayoutItemUseCase.canNudge(env.workflowId, id, nudge),
      doAction: async () => nudgeLayoutItemUseCase(env.workflowId, id, nudge),
    });
    return [{
      label: 'Move',
      submenu: [step('Left', { x: -1 }), step('Right', { x: 1 }), step('Up', { y: -1 }), step('Down', { y: 1 })]
    }, {
      label: 'Resize',
      submenu: [step('Wider', { w: 1 }), step('Narrower', { w: -1 }), step('Taller', { h: 1 }), step('Shorter', { h: -1 })]
    }, {
      type: 'separator'
    }];
  };

  function showMoreActions(
    id: EntityId,
    env: WidgetEnv,
    hasSettings: boolean,
  ) {
    showContextMenuUseCase([
      {
        enabled: hasSettings,
        label: 'Widget Settings',
        doAction: async () => {
          openWidgetSettingsUseCase(id, env);
        }
      },
      {
        enabled: true,
        label: 'Copy Widget',
        doAction: async () => {
          copyWidgetUseCase(id)
        }
      },
      {
        type: 'separator'
      },
      ...createLayoutMenuItems(id, env),
      {
        enabled: true,
        label: 'Delete Widget',
        doAction: async () => {
          deleteWidgetUseCase(id, env);
        }
      }
    ])
  }
  const createActionBarItemsEditMode: (id: EntityId, env: WidgetEnv, hasSettings: boolean) => ActionBarItems = (id, env, hasSettings) => [{
    enabled: hasSettings,
    icon: settings14Svg,
    id: 'WIDGET-SETTINGS',
    title: 'Widget Settings',
    doAction: async () => {
      openWidgetSettingsUseCase(id, env);
    }
  }, {
    enabled: true,
    icon: delete14Svg,
    id: 'DELETE-WIDGET',
    title: 'Delete Widget',
    doAction: async () => {
      deleteWidgetUseCase(id, env);
    }
  }, {
    enabled: true,
    icon: more14Svg,
    id: 'MORE-ACTIONS',
    title: 'More Actions',
    doAction: async () => {
      showMoreActions(id, env, hasSettings);
    }
  }]

  const createActionBarCommonItemsViewMode: (
    isMaximizable: boolean,
    maximizeAction: ActionBarItem | undefined
  ) => ActionBarItems = (
    isMaximizable,
    maximizeAction
  ) => {
      const res: ActionBarItem[] = [];
      if (maximizeAction && isMaximizable) {
        res.push(maximizeAction);
      }
      return res;
    }

  const createContextMenuFactoryEditMode: (
    id: EntityId, env: WidgetEnv, hasSettings: boolean
  ) => WidgetContextMenuFactory = (id, env, hasSettings) => () => [{
    enabled: hasSettings,
    label: 'Widget Settings',
    doAction: async () => {
      openWidgetSettingsUseCase(id, env);
    }
  }, {
    type: 'separator'
  }, {
    enabled: true,
    label: 'Copy Widget',
    doAction: async () => {
      copyWidgetUseCase(id)
    }
  }, {
    type: 'separator'
  }, ...createLayoutMenuItems(id, env), {
    enabled: true,
    label: 'Delete Widget',
    doAction: async () => {
      deleteWidgetUseCase(id, env);
    }
  }]

  function useViewModel(props: WidgetProps) {
    const { widget, env, maximizeAction } = props;
    const [
      editMode,
      dontShowActionBar
    ] = useAppState(state => [
      state.ui.editMode,
      !!state.ui.worktable.resizingItem || !!state.ui.dragDrop.from
    ])
    const [widgetActionBarItems, setWidgetActionBarItems] = useState<ActionBarItems | null>(null);
    const [headerTabs, setHeaderTabs] = useState<WidgetHeaderTabs | null>(null);
    const [contextMenuFactoryViewMode, setContextMenuFactoryViewMode] = useState<WidgetContextMenuFactory | undefined>(undefined);

    const widgetType = useAppState.useWithStrictEq(state => entityStateActions.widgetTypes.getOne(state, widget.type));
    /** False for a removed type: it can only be deleted. */
    const hasSettings = !!widgetType;
    const sharedState = useAppState.useWithCustomEq(state => createSharedState(state, widgetType?.requiresState || []), sharedStateEquals);
    const dynamicTitle = useAppState(state => state.ui.widgetDynamicTitles[widget.id]);
    const WidgetComp = useWidgetTypeComp(widgetType, 'widgetComp');
    const isPreview = !!env.isPreview;
    const dataScope = widgetDataScope(env);
    /**
     * Made again only when these change: a new API runs all effects of the widget again (the Note editor is rebuilt,
     * the Webpage title reset). So the maximize button is not added in here but to what the widget gave, at render; a
     * widget that never set an action bar gets none.
     */
    const widgetApi = useMemo(() => getWidgetApiUseCase({
      widgetId: widget.id,
      dataScope,
      isPreview,
      handlers: {
        updateActionBar: items => setWidgetActionBarItems(items),
        setHeaderTabs: tabs => setHeaderTabs(tabs),
        setContextMenuFactory: (factory: WidgetContextMenuFactory | undefined) => setContextMenuFactoryViewMode(() => factory),
        exposeApi: api => setExposedApiUseCase(widget.id, api),
        setDynamicTitle: title => setWidgetDynamicTitleUseCase(widget.id, title),
        setUnread: sources => setWidgetUnreadUseCase(widget.id, sources),
        logActivity: (type, payload) => logTelemetryActivityUseCase(type, { ...payload, widgetId: widget.id }),
      },
    }, widgetType?.requiresApi || []), [dataScope, isPreview, widget.id, widgetType?.requiresApi])

    const coreName = widget.coreSettings.name;
    const baseName = getWidgetDisplayName(widget, widgetType);
    const widgetName = coreName !== '' ? coreName : (dynamicTitle || baseName);

    const isMaximizable = widgetType?.maximizable || false;
    const actionBarItemsViewMode: ActionBarItems = useMemo(
      () => widgetActionBarItems
        ? [...widgetActionBarItems, ...createActionBarCommonItemsViewMode(isMaximizable, maximizeAction)]
        : [],
      [widgetActionBarItems, isMaximizable, maximizeAction]
    );

    const actionBarItems: ActionBarItems = useMemo(
      () => editMode
        ? createActionBarItemsEditMode(widget.id, env, hasSettings)
        : actionBarItemsViewMode,
      [actionBarItemsViewMode, editMode, env, hasSettings, widget.id]
    );

    /** With a menu of its own the widget stops the event, so that the default menu above does not open. */
    const onContextMenuHandler = useCallback((event: ReactContextMenuEvent) => {
      const contextMenuFactory = editMode
        ? createContextMenuFactoryEditMode(widget.id, env, hasSettings)
        : contextMenuFactoryViewMode;
      if (contextMenuFactory) {
        event.stopPropagation();
      }
      showWidgetContextMenuUseCase(widget.id, contextMenuFactory, getContextId(<HTMLElement>event.target), event.nativeEvent.contextData);
    }, [contextMenuFactoryViewMode, editMode, env, hasSettings, widget.id]);

    const addMenu = headerTabs?.addMenu;
    const onAddMenuClick = useCallback(() => {
      if (addMenu) {
        showContextMenuUseCase(addMenu);
      }
    }, [addMenu]);

    const menuOfTab = editMode ? undefined : headerTabs?.menuOf;
    const onTabContextMenu = useCallback((event: ReactContextMenuEvent, tabIdx: number) => {
      if (menuOfTab) {
        event.stopPropagation();
        showContextMenuUseCase(menuOfTab(tabIdx));
      }
    }, [menuOfTab]);
    /** The text editing menu; without this the page menu of the widget would open. */
    const onTabNameContextMenu = useCallback((event: ReactContextMenuEvent) => {
      event.stopPropagation();
      showContextMenuUseCase(contextMenuForTextInput);
    }, []);

    return {
      editMode,
      actionBarItems,
      env,
      widget,
      widgetName,
      headerTabs,
      widgetApi,
      WidgetComp,
      sharedState,
      dontShowActionBar,
      onContextMenuHandler,
      onAddMenuClick,
      onTabContextMenu,
      onTabNameContextMenu,
    }
  }

  return useViewModel;
}

export type WidgetViewModelHook = ReturnType<typeof createWidgetViewModelHook>;
export type WidgetViewModel = ReturnType<WidgetViewModelHook>;
