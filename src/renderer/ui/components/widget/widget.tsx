/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionBar } from '@/ui/components/basic/actionBar';
import { SvgIcon } from '@/ui/components/basic/svgIcon';
import { add14Svg, arrDown14Svg, close14Svg } from '@/ui/assets/images/appIcons';
import { WidgetProps, WidgetViewModelHook } from '@/ui/components/widget/widgetViewModel';
import styles from './widget.module.scss';
import clsx from 'clsx';
import { DragEvent, memo, useEffect, useRef, useState } from 'react';
import { WidgetErrorBoundary } from './widgetErrorBoundary';
import { releaseInertFocus } from '@/helpers/releaseInertFocus';

type Deps = {
  useWidgetViewModel: WidgetViewModelHook;
}

export function createWidgetComponent({
  useWidgetViewModel
}: Deps) {
  function Component(props: WidgetProps) {

    const {
      editMode,
      env,
      widget,
      actionBarItems,
      widgetName,
      headerTabs,
      widgetApi,
      WidgetComp,
      sharedState,
      dontShowActionBar,
      onContextMenuHandler,
      onAddMenuClick,
    } = useWidgetViewModel(props);

    const headerTabsRef = useRef<HTMLDivElement>(null);
    const [tabDrag, setTabDrag] = useState<{ from: number; over: number | null } | null>(null);
    const [brokenTabIcons, setBrokenTabIcons] = useState<readonly string[]>([]);
    const [prevLoadingIcons, setPrevLoadingIcons] = useState<readonly string[]>([]);
    const loadingIcons = headerTabs?.tabs.flatMap(tab => (tab.loading && tab.icon ? [tab.icon] : [])) ?? [];
    if (loadingIcons.join('\n') !== prevLoadingIcons.join('\n')) {
      setPrevLoadingIcons(loadingIcons);
      setBrokenTabIcons(brokenTabIcons.filter(icon => !loadingIcons.includes(icon) || prevLoadingIcons.includes(icon)));
    }
    const activeTabIdx = headerTabs?.active;
    const tabCount = headerTabs?.tabs.length;
    const label = widgetName || 'Widget';
    useEffect(() => {
      const el = activeTabIdx !== undefined ? headerTabsRef.current?.children[activeTabIdx] : undefined;
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({block: 'nearest', inline: 'nearest'});
      }
    }, [activeTabIdx, tabCount]);
    useEffect(() => {
      if (editMode) {
        releaseInertFocus();
      }
    }, [editMode]);

    if (!widget) {
      return <div>Widget instance does not exist</div>
    }

    if (!WidgetComp) {
      return <div>
        <div>Unknown widget type</div>
        {editMode
          ? <ActionBar actionBarItems={actionBarItems} ariaLabel={`${label} actions`}></ActionBar>
          : <div>This widget type is no longer available. Turn on Edit Mode to delete it.</div>}
      </div>
    }

    if (env.isPreview) {
      return (
        <WidgetErrorBoundary resetKey={widget.settings}>
          <WidgetComp id={widget.id} env={env} settings={widget.settings} widgetApi={widgetApi} sharedState={sharedState}></WidgetComp>
        </WidgetErrorBoundary>
      )
    }

    const tabs = (!editMode || headerTabs?.onMove) && headerTabs && headerTabs.tabs.length > 0 ? headerTabs : null;
    const onMoveTab = editMode ? tabs?.onMove : undefined;
    return <div
      className={clsx(styles.widget, dontShowActionBar && styles['dont-show-action-bar'])}
      data-widget-type={widget.type}
      onContextMenu={onContextMenuHandler}
    >
      <div className={clsx(styles['widget-header'], (tabs?.onAdd || tabs?.onClose || onMoveTab) && styles['widget-header-with-tabs'])}>
        {tabs
          ? <div className={styles['widget-header-tabs-bar']}>
            <div
              className={styles['widget-header-tabs']}
              role="tablist"
              aria-label={`${label} tabs`}
              ref={headerTabsRef}
              onWheel={e => { e.currentTarget.scrollLeft += e.deltaY + e.deltaX; }}
            >
              {tabs.tabs.map((tab, i) => {
                const onClose = tab.closable === false ? undefined : tabs.onClose;
                const isMovable = !!onMoveTab && tab.movable !== false;
                const icon = tab.icon && !brokenTabIcons.includes(tab.icon) ? tab.icon : undefined;
                const iconOnly = !!tab.iconOnly && (!!tab.loading || !!icon);
                const tabButton = (
                  <button
                    key={i}
                    role="tab"
                    aria-selected={i === tabs.active}
                    aria-label={iconOnly ? tab.label : undefined}
                    title={iconOnly && tab.title ? `${tab.label}\n${tab.title}` : tab.title || tab.label}
                    className={clsx(
                      styles['widget-header-tab'],
                      iconOnly && styles['widget-header-tab-icon-only'],
                      !onClose && i === tabs.active && styles['widget-header-tab-active'],
                      isMovable && styles['widget-header-tab-movable'],
                      tabDrag?.over === i && styles['widget-header-tab-drop-area']
                    )}
                    {...(isMovable && {
                      draggable: true,
                      onDragStart: (e: DragEvent) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = 'move';
                        setTabDrag({ from: i, over: null });
                      },
                      onDragEnd: (e: DragEvent) => {
                        e.stopPropagation();
                        setTabDrag(null);
                      },
                      onDragOver: (e: DragEvent) => {
                        if (tabDrag) {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'move';
                          if (tabDrag.over !== i) {
                            setTabDrag({ ...tabDrag, over: i });
                          }
                        }
                      },
                      onDragLeave: (e: DragEvent) => {
                        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
                          setTabDrag(prev => (prev?.over === i ? { ...prev, over: null } : prev));
                        }
                      },
                      onDrop: (e: DragEvent) => {
                        if (tabDrag) {
                          e.preventDefault();
                          e.stopPropagation();
                          setTabDrag(null);
                          if (tabDrag.from !== i) {
                            onMoveTab(tabDrag.from, i);
                          }
                        }
                      }
                    })}
                    onClick={() => tabs.onSelect(i)}
                    onKeyDown={onClose ? e => {
                      if (e.key === 'Delete') {
                        onClose(i);
                      }
                    } : undefined}
                    aria-keyshortcuts={onClose ? 'Delete' : undefined}
                  >
                    {tab.loading
                      ? <span className={styles['widget-header-tab-spinner']} role="progressbar" aria-label="Loading"></span>
                      : icon && <img
                          className={styles['widget-header-tab-icon']}
                          src={icon}
                          alt=""
                          draggable={isMovable ? false : undefined}
                          onError={() => setBrokenTabIcons(prev => [...prev, icon])}
                        />}
                    {!iconOnly && <span className={styles['widget-header-tab-label']}>{tab.label}</span>}
                    {tab.audioIcon && <SvgIcon svg={tab.audioIcon} className={styles['widget-header-tab-audio']}></SvgIcon>}
                  </button>
                );
                return onClose
                  ? <span key={i} role="none" className={clsx(styles['widget-header-tab-wrap'], i === tabs.active && styles['widget-header-tab-active'])}>
                      {tabButton}
                      <span
                        aria-hidden="true"
                        className={styles['widget-header-tab-close']}
                        title={`Close ${tab.label}`}
                        onClick={() => onClose(i)}
                      ><SvgIcon svg={close14Svg} className={styles['widget-header-tab-icon-btn']}/></span>
                    </span>
                  : tabButton;
              })}
            </div>
            {tabs.onAdd && (
              <button
                type="button"
                className={styles['widget-header-tab-add']}
                aria-label={tabs.addTitle ?? 'Add'}
                title={tabs.addTitle ?? 'Add'}
                onClick={tabs.onAdd}
              ><SvgIcon svg={add14Svg} className={styles['widget-header-tab-icon-btn']}/></button>
            )}
            {tabs.onAdd && tabs.addMenu && tabs.addMenu.length > 0 && (
              <button
                type="button"
                className={styles['widget-header-tab-add-menu']}
                aria-label={`${tabs.addTitle ?? 'Add'}: choose`}
                aria-haspopup="menu"
                title={`${tabs.addTitle ?? 'Add'}: choose`}
                onClick={onAddMenuClick}
              ><SvgIcon svg={arrDown14Svg} className={styles['widget-header-tab-menu-icon']}/></button>
            )}
          </div>
          : <div className={styles['widget-header-name']} title={widgetName}>{widgetName}</div>}
        <ActionBar
          actionBarItems={actionBarItems}
          className={styles['widget-header-action-bar']}
          ariaLabel={`${label} actions`}
        ></ActionBar>
      </div>
      <div className={styles['widget-body']} data-widget-context="" {...{ inert: editMode ? true : undefined }}>
        <WidgetErrorBoundary resetKey={widget.settings}>
          <WidgetComp id={widget.id} env={env} settings={widget.settings} widgetApi={widgetApi} sharedState={sharedState}></WidgetComp>
        </WidgetErrorBoundary>
      </div>
    </div>
  }

  return memo(Component);
}

export type WidgetComponent = ReturnType<typeof createWidgetComponent>;
