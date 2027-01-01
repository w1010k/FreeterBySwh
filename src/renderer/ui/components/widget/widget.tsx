/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionBar } from '@/ui/components/basic/actionBar';
import { SvgIcon } from '@/ui/components/basic/svgIcon';
import { UnreadBadge } from '@/ui/components/basic/unreadBadge';
import { add14Svg, arrDown14Svg, close14Svg } from '@/ui/assets/images/appIcons';
import { WidgetProps, WidgetViewModelHook } from '@/ui/components/widget/widgetViewModel';
import styles from './widget.module.scss';
import clsx from 'clsx';
import { DragEvent, memo, useEffect, useRef, useState } from 'react';
import { WidgetErrorBoundary } from './widgetErrorBoundary';
import { releaseInertFocus } from '@/helpers/releaseInertFocus';
import { ReactContextMenuEvent } from '@/ui/types/events';

type Deps = {
  useWidgetViewModel: WidgetViewModelHook;
}

type HeaderTabNameInputProps = {
  value: string;
  onDone: (name: string | null) => void;
  onContextMenu: (event: ReactContextMenuEvent) => void;
}

/**
 * Selects the text once: the header renders again when another tab's title changes, and a new selection would let the
 * next letter delete the name. The keys are prevented, so that Esc does not also reach a screen that listens on the
 * window. A blur of the window does not end it (the input stays the active element): a name can be copied from another
 * app. Left as it was, it gives null, so that a wrong click does not put an old saved name on a tab.
 */
function HeaderTabNameInput({ value, onDone, onContextMenu }: HeaderTabNameInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isDoneRef = useRef(false);
  /**
   * Left by a press elsewhere, it ends when the button is up (a drag sends `pointercancel` instead of `pointerup`):
   * ending at the press would shrink the input, move the tab next to it, and lose the click.
   */
  const isPointerDownRef = useRef(false);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
    const trackPointer = (e: PointerEvent) => { isPointerDownRef.current = e.type === 'pointerdown'; };
    const types = ['pointerdown', 'pointerup', 'pointercancel'] as const;
    types.forEach(type => window.addEventListener(type, trackPointer, true));
    return () => types.forEach(type => window.removeEventListener(type, trackPointer, true));
  }, []);
  const done = (name: string | null) => {
    if (!isDoneRef.current) {
      isDoneRef.current = true;
      onDone(name);
    }
  };
  return <input
    ref={inputRef}
    type="text"
    className={styles['widget-header-tab-input']}
    aria-label="Tab name"
    placeholder="Page title"
    defaultValue={value}
    onContextMenu={onContextMenu}
    onBlur={e => {
      if (document.activeElement === e.target) {
        return;
      }
      const name = e.target.value === value ? null : e.target.value;
      if (isPointerDownRef.current) {
        const released = new AbortController();
        const finish = () => {
          released.abort();
          setTimeout(() => done(name));
        };
        window.addEventListener('pointerup', finish, { signal: released.signal });
        window.addEventListener('pointercancel', finish, { signal: released.signal });
      } else {
        done(name);
      }
    }}
    onKeyDown={e => {
      if (!e.nativeEvent.isComposing && (e.key === 'Enter' || e.key === 'Escape')) {
        e.preventDefault();
        done(e.key === 'Enter' ? e.currentTarget.value : null);
      }
    }}
  />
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
      onTabContextMenu,
      onTabNameContextMenu,
    } = useWidgetViewModel(props);

    const headerTabsRef = useRef<HTMLDivElement>(null);
    const [tabDrag, setTabDrag] = useState<{ from: number; over: number | null } | null>(null);
    /** Favicons that did not load: an icon-only tab shows its name then. */
    const [brokenTabIcons, setBrokenTabIcons] = useState<readonly string[]>([]);
    /**
     * A favicon is tried again once, when its tab starts to load. Left off the broken ones during the whole load, a
     * failure in another tab with the same icon would be missed.
     */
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
    const renamedTabIdx = headerTabs?.tabs.findIndex(tab => tab.rename) ?? -1;
    /**
     * After the renaming the focus goes to the tab: with the input gone it would fall to the body. Not when the user
     * pressed something else.
     */
    const prevRenamedTabIdxRef = useRef(-1);
    useEffect(() => {
      const renamedTabEl = headerTabsRef.current?.children[prevRenamedTabIdxRef.current];
      if (renamedTabIdx === -1 && renamedTabEl instanceof HTMLElement && document.activeElement === document.body) {
        renamedTabEl.focus();
      }
      prevRenamedTabIdxRef.current = renamedTabIdx;
    }, [renamedTabIdx]);
    useEffect(() => {
      if (editMode) {
        releaseInertFocus();
        const focusedEl = document.activeElement;
        if (focusedEl instanceof HTMLInputElement && headerTabsRef.current?.contains(focusedEl)) {
          focusedEl.blur();
        }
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
    /**
     * With `onMove` the tabs stay in Edit Mode. Their drag events stop here, or the drag of the widget itself would
     * start; the widget is dragged by the rest of its header or its body.
     */
    const onMoveTab = editMode ? tabs?.onMove : undefined;
    const addTab = tabs ? tabs.onAdd : !editMode && headerTabs?.onAdd;
    const addTitle = headerTabs?.addTitle ?? 'Add';
    const addButton = addTab && <button
      type="button"
      className={styles['widget-header-tab-add']}
      aria-label={addTitle}
      title={headerTabs?.addHint ? `${addTitle}\n${headerTabs.addHint}` : addTitle}
      onClick={addTab}
    ><SvgIcon svg={add14Svg} className={styles['widget-header-tab-icon-btn']}/></button>;
    return <div
      className={clsx(styles.widget, dontShowActionBar && styles['dont-show-action-bar'])}
      data-widget-type={widget.type}
      onContextMenu={onContextMenuHandler}
    >
      <div className={clsx(
        styles['widget-header'],
        (tabs?.onAdd || tabs?.onClose || onMoveTab) && styles['widget-header-with-tabs'],
        !tabs && addButton && styles['widget-header-with-add']
      )}>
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
                if (tab.rename) {
                  return <span
                    key={i}
                    role="none"
                    className={clsx(styles['widget-header-tab'], styles['widget-header-tab-renamed'], i === tabs.active && styles['widget-header-tab-active'])}
                  >
                    {icon && <img className={styles['widget-header-tab-icon']} src={icon} alt="" draggable={false}/>}
                    <HeaderTabNameInput {...tab.rename} onContextMenu={onTabNameContextMenu}/>
                  </span>;
                }
                const tabButton = (
                  <button
                    key={i}
                    role="tab"
                    aria-selected={i === tabs.active}
                    aria-label={iconOnly || tab.badge ? [tab.label, tab.badge?.label].filter(Boolean).join(', ') : undefined}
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
                    onContextMenu={e => onTabContextMenu(e, i)}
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
                    {tab.badge && <UnreadBadge badge={tab.badge} className={styles['widget-header-tab-badge']}/>}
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
                        onContextMenu={e => onTabContextMenu(e, i)}
                      ><SvgIcon svg={close14Svg} className={styles['widget-header-tab-icon-btn']}/></span>
                    </span>
                  : tabButton;
              })}
            </div>
            {addButton}
            {tabs.onAdd && tabs.addMenu && tabs.addMenu.length > 0 && (
              <button
                type="button"
                className={styles['widget-header-tab-add-menu']}
                aria-label={`${addTitle}: choose`}
                aria-haspopup="menu"
                title={`${addTitle}: choose`}
                onClick={onAddMenuClick}
              ><SvgIcon svg={arrDown14Svg} className={styles['widget-header-tab-menu-icon']}/></button>
            )}
          </div>
          : <>
            <div className={styles['widget-header-name']} title={widgetName}>{widgetName}</div>
            {addButton}
          </>}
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
