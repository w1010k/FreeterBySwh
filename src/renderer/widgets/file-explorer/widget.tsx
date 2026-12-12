/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { Settings } from './settings';
import { CSSProperties, KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileTree, useFileTree } from '@pierre/trees/react';
import { preparePresortedFileTreeInput } from '@pierre/trees';
import type { ContextMenuItem, ContextMenuOpenContext, FileTreeRowDecoration, FileTreeRowDecorationContext } from '@pierre/trees';
import { basenameOf, buildEntryPaths, buildRootEntries, dirnameOf, hitLocation, humanFileSize, toMapKey, toTreePath } from './treeModel';
import { collapseAllSvg, refreshSvg, searchSvg } from './icons';
import { FsSearchHit, FsSearchResult } from '@common/base/fs';
import { FileExplorerAiApi } from './aiActions';
import styles from './widget.module.scss';

const treeThemeStyle = {
  height: '100%',
  '--trees-padding-inline-override': '0px',
  backgroundColor: 'var(--freeter-widgetBackground)',
  color: 'var(--freeter-widgetColor)',
  borderColor: 'var(--freeter-componentBorder)',
  '--trees-theme-sidebar-bg': 'var(--freeter-widgetBackground)',
  '--trees-theme-sidebar-fg': 'var(--freeter-widgetColor)',
  '--trees-theme-sidebar-header-fg': 'var(--freeter-widgetColor)',
  '--trees-theme-list-active-selection-fg': 'var(--freeter-widgetColor)',
  '--trees-theme-list-active-selection-bg': 'var(--freeter-primary20)',
  '--trees-theme-list-hover-bg': 'var(--freeter-componentColor10)',
  '--trees-theme-focus-ring': 'var(--freeter-primary)',
  '--trees-theme-input-bg': 'var(--freeter-inputBackground)',
} as CSSProperties;

const searchDelayMs = 250;

type SearchAnswer = { key: string } & ({ status: 'done'; result: FsSearchResult } | { status: 'failed' });
const noHits: FsSearchHit[] = [];

interface EntryMenuButtonsProps {
  abs: string;
  isDir: boolean;
  close: () => void;
  openEntry: (abs: string, isDir: boolean) => void;
  openPath: (path: string) => void;
  copyText: (text: string) => void;
}

/** The menu of a tree row and of a search hit. */
function EntryMenuButtons({ abs, isDir, close, openEntry, openPath, copyText }: EntryMenuButtonsProps) {
  return (
    <>
      <button onClick={() => { openEntry(abs, isDir); close(); }}>{isDir ? 'Open in File Explorer' : 'Open'}</button>
      {!isDir && <button onClick={() => { openPath(dirnameOf(abs)); close(); }}>Open Containing Folder</button>}
      <button onClick={() => { copyText(abs); close(); }}>Copy Path</button>
      <button onClick={() => { copyText(basenameOf(abs)); close(); }}>Copy Name</button>
    </>
  );
}

function WidgetComp({settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { fs, shell, clipboard, updateActionBar, exposeApi } = widgetApi;
  const { paths, showFileSize, showHiddenFiles } = settings;

  const pathsKey = useMemo(() => paths.join('\n'), [paths]);
  const hasFolders = useMemo(() => pathsKey.split('\n').some(p => p.trim() !== ''), [pathsKey]);
  const roots = useMemo(() => buildRootEntries(pathsKey.split('\n')).entries, [pathsKey]);

  const absByKey = useRef<Map<string, string>>(new Map());
  const dirTreePaths = useRef<Map<string, string>>(new Map());
  const sizeByKey = useRef<Map<string, number>>(new Map());
  const loadedDirs = useRef<Set<string>>(new Set());
  const loadEpoch = useRef(0);
  const showFileSizeRef = useRef(showFileSize);
  const showHiddenFilesRef = useRef(showHiddenFiles);

  const renderRowDecoration = useCallback((ctx: FileTreeRowDecorationContext): FileTreeRowDecoration | null => {
    if (!showFileSizeRef.current || ctx.item.kind === 'directory') {
      return null;
    }
    const size = sizeByKey.current.get(toMapKey(ctx.item.path));
    if (size === undefined) {
      return null;
    }
    return { text: humanFileSize(size), title: `${size.toLocaleString()} bytes` };
  }, []);

  const { model } = useFileTree({
    paths: [],
    initialExpansion: 'closed',
    density: 'compact',
    icons: { set: 'standard', colored: true },
    renderRowDecoration,
    search: false
  });

  const registerEntries = useCallback((entries: ReturnType<typeof buildEntryPaths>['entries']) => {
    for (const e of entries) {
      absByKey.current.set(e.key, e.path);
      if (e.isDirectory) {
        dirTreePaths.current.set(e.key, toTreePath(e.key, true));
      } else {
        sizeByKey.current.set(e.key, e.size);
      }
    }
  }, []);

  const rebuildRoots = useCallback(() => {
    showFileSizeRef.current = showFileSize;
    showHiddenFilesRef.current = showHiddenFiles;
    loadEpoch.current += 1;
    absByKey.current.clear();
    dirTreePaths.current.clear();
    sizeByKey.current.clear();
    loadedDirs.current.clear();
    const built = buildRootEntries(pathsKey.split('\n'));
    registerEntries(built.entries);
    model.resetPaths({ preparedInput: preparePresortedFileTreeInput(built.treePaths) });
  }, [pathsKey, showFileSize, showHiddenFiles, model, registerEntries]);

  useEffect(() => {
    rebuildRoots();
  }, [rebuildRoots]);

  useEffect(() => {
    const loadExpanded = () => {
      dirTreePaths.current.forEach((treePath, key) => {
        if (loadedDirs.current.has(key)) {
          return;
        }
        const item = model.getItem(treePath);
        if (!item || !('isExpanded' in item) || !item.isExpanded()) {
          return;
        }
        loadedDirs.current.add(key);
        const abs = absByKey.current.get(key);
        if (!abs) {
          return;
        }
        const epoch = loadEpoch.current;
        fs.readDir(abs, { includeHidden: showHiddenFilesRef.current, includeSizes: showFileSizeRef.current }).then(entries => {
          if (epoch !== loadEpoch.current) {
            return;
          }
          const built = buildEntryPaths(key, entries);
          registerEntries(built.entries);
          model.batch(built.treePaths.map(path => ({ type: 'add' as const, path })));
        }).catch(() => {
          loadedDirs.current.delete(key);
        });
      });
    };
    return model.subscribe(loadExpanded);
  }, [model, fs, registerEntries]);

  const onDoubleClick = useCallback(() => {
    const path = model.getFocusedPath();
    if (!path) {
      return;
    }
    const mapKey = toMapKey(path);
    if (dirTreePaths.current.has(mapKey)) {
      return;
    }
    const abs = absByKey.current.get(mapKey);
    if (abs) {
      shell.openPath(abs);
      widgetApi.logActivity('file_open', { text: basenameOf(abs), detail: abs });
    }
  }, [model, shell, widgetApi]);

  const openEntry = useCallback((abs: string, isDir: boolean) => {
    shell.openPath(abs);
    if (!isDir) {
      widgetApi.logActivity('file_open', { text: basenameOf(abs), detail: abs });
    }
  }, [shell, widgetApi]);

  const openPath = useCallback((path: string) => { shell.openPath(path); }, [shell]);
  const copyText = useCallback((text: string) => { clipboard.writeText(text); }, [clipboard]);

  const renderContextMenu = useCallback((item: ContextMenuItem, context: ContextMenuOpenContext) => {
    const abs = absByKey.current.get(toMapKey(item.path));
    if (!abs) {
      return null;
    }
    const { anchorRect } = context;
    const menuPos: CSSProperties = { left: anchorRect.x, top: anchorRect.y };
    return createPortal(
      <div className={styles['menu']} style={menuPos} data-file-tree-context-menu-root="true">
        <EntryMenuButtons abs={abs} isDir={item.kind === 'directory'} close={context.close} openEntry={openEntry} openPath={openPath} copyText={copyText} />
      </div>,
      document.body
    );
  }, [openEntry, openPath, copyText]);

  const collapseAll = useCallback(() => {
    dirTreePaths.current.forEach(treePath => {
      const item = model.getItem(treePath);
      if (item && 'collapse' in item) {
        item.collapse();
      }
    });
  }, [model]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  const [selected, setSelected] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRunRef = useRef<Promise<void>>(Promise.resolve());
  const listId = useId();
  const optionId = useCallback((i: number) => `${listId}-${i}`, [listId]);
  const trimmedQuery = query.trim();

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    searchInputRef.current?.focus();
  }, []);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
    rootRef.current?.focus();
  }, []);
  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  const searchKey = `${trimmedQuery}\n${pathsKey}\n${showHiddenFiles}`;
  useEffect(() => {
    if (!searchOpen || trimmedQuery === '') {
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(() => {
      searchRunRef.current = searchRunRef.current.then(async () => {
        if (stale) {
          return;
        }
        try {
          const result = await fs.search(roots.map(r => r.path), trimmedQuery, { includeHidden: showHiddenFiles });
          if (!stale) {
            setAnswer({ key: searchKey, status: 'done', result });
            setSelected(0);
          }
        } catch {
          if (!stale) {
            setAnswer({ key: searchKey, status: 'failed' });
          }
        }
      });
    }, searchDelayMs);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [searchOpen, trimmedQuery, searchKey, roots, showHiddenFiles, fs]);

  const searching = answer?.key !== searchKey;
  const hits = answer?.status === 'done' ? answer.result.hits : noHits;

  useEffect(() => {
    const fileExplorer: FileExplorerAiApi = {
      search: async (q) => {
        const run = searchRunRef.current.then(() => fs.search(roots.map(r => r.path), q, { includeHidden: showHiddenFiles }));
        searchRunRef.current = run.then(() => undefined, () => undefined);
        const result = await run;
        return {
          hits: result.hits.map(h => ({ name: h.name, path: h.path, isDirectory: h.isDirectory, location: hitLocation(h, roots) })),
          limit: result.limit
        };
      }
    };
    exposeApi({ fileExplorer });
    return () => exposeApi({});
  }, [exposeApi, fs, roots, showHiddenFiles]);
  let searchStatus = '';
  if (searching) {
    searchStatus = 'Searching…';
  } else if (answer?.status === 'failed') {
    searchStatus = 'Search failed.';
  } else if (answer?.result.limit === 'scanned') {
    searchStatus = 'Stopped early: the folders hold too many items to search them all. Register smaller folders to search everything.';
  } else if (answer?.result.limit === 'results') {
    searchStatus = `Showing the first ${hits.length} matches. Type more to narrow the search.`;
  } else if (hits.length === 0) {
    searchStatus = 'No matches.';
  }

  const openHit = useCallback((hit: FsSearchHit) => openEntry(hit.path, hit.isDirectory), [openEntry]);

  const [hitMenu, setHitMenu] = useState<{ hit: FsSearchHit; x: number; y: number } | null>(null);
  const hitMenuRef = useRef<HTMLDivElement>(null);
  const closeHitMenu = useCallback(() => {
    setHitMenu(null);
    searchInputRef.current?.focus();
  }, []);
  useEffect(() => {
    if (!hitMenu) {
      return undefined;
    }
    hitMenuRef.current?.querySelector('button')?.focus();
    const onOutside = (e: MouseEvent) => {
      if (!hitMenuRef.current?.contains(e.target as Node)) {
        setHitMenu(null);
      }
    };
    const onScroll = () => setHitMenu(null);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [hitMenu]);
  useLayoutEffect(() => {
    const el = hitMenuRef.current;
    if (!hitMenu || !el) {
      return;
    }
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(0, Math.min(hitMenu.x, window.innerWidth - width))}px`;
    el.style.top = `${Math.max(0, Math.min(hitMenu.y, window.innerHeight - height))}px`;
  }, [hitMenu]);

  const onSearchKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) {
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSearch();
    } else if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && hits[selected]) {
      e.preventDefault();
      const rect = document.getElementById(optionId(selected))?.getBoundingClientRect();
      setHitMenu({ hit: hits[selected], x: (rect?.left ?? 0) + 16, y: rect?.bottom ?? 0 });
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (hits.length > 0) {
        setSelected(i => (e.key === 'ArrowDown' ? Math.min(i + 1, hits.length - 1) : Math.max(i - 1, 0)));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (hits[selected]) {
        openHit(hits[selected]);
      }
    }
  }, [closeSearch, hits, selected, openHit, optionId]);

  const onRootKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openSearch();
    }
  }, [openSearch]);

  const showResults = searchOpen && trimmedQuery !== '';

  useEffect(() => {
    if (showResults) {
      document.getElementById(optionId(selected))?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [showResults, selected, hits, optionId]);

  useEffect(() => {
    updateActionBar(!hasFolders ? [] : [
      {
        enabled: true,
        icon: searchSvg,
        id: 'SEARCH',
        title: 'Search in Folders (Ctrl+F)',
        doAction: async () => openSearch()
      },
      {
        enabled: true,
        icon: refreshSvg,
        id: 'REFRESH',
        title: 'Refresh',
        doAction: async () => rebuildRoots()
      },
      {
        enabled: true,
        icon: collapseAllSvg,
        id: 'COLLAPSE-ALL',
        title: 'Collapse All',
        doAction: async () => collapseAll()
      }
    ]);
  }, [updateActionBar, hasFolders, collapseAll, rebuildRoots, openSearch]);

  if (!hasFolders) {
    return <div className={styles['message']}>No folders configured. Add folders in the widget settings.</div>;
  }

  return (
    <div className={styles['root']} ref={rootRef} tabIndex={-1} onKeyDown={onRootKeyDown}>
      {searchOpen && (
        <div className={styles['search']}>
          <input
            ref={searchInputRef}
            type="search"
            className={styles['search-input']}
            placeholder="Search in folders"
            aria-label="Search in folders"
            role="combobox"
            aria-expanded={showResults}
            aria-controls={listId}
            aria-activedescendant={hits[selected] ? optionId(selected) : undefined}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            maxLength={200}
          />
        </div>
      )}
      {showResults && (
        <>
          <ul id={listId} className={styles['results']} role="listbox" aria-label="Search results">
            {hits.map((hit, i) => (
              <li
                key={hit.path}
                id={optionId(i)}
                role="option"
                aria-selected={i === selected}
                className={i === selected ? `${styles['hit']} ${styles['hit-selected']}` : styles['hit']}
                title={hit.path}
                onMouseDown={e => e.preventDefault()}
                onClick={() => setSelected(i)}
                onDoubleClick={() => openHit(hit)}
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelected(i);
                  setHitMenu({ hit, x: e.clientX, y: e.clientY });
                }}
              >
                <span className={styles['hit-name']}>{hit.isDirectory ? `${hit.name}/` : hit.name}</span>
                <span className={styles['hit-location']}>{hitLocation(hit, roots)}</span>
              </li>
            ))}
          </ul>
          <div className={styles['search-status']} role="status">{searchStatus}</div>
          {hitMenu && createPortal(
            <div
              ref={hitMenuRef}
              className={styles['menu']}
              style={{ left: hitMenu.x, top: hitMenu.y }}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  closeHitMenu();
                }
              }}
              onBlur={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setHitMenu(null);
                }
              }}
            >
              <EntryMenuButtons
                abs={hitMenu.hit.path}
                isDir={hitMenu.hit.isDirectory}
                close={closeHitMenu}
                openEntry={openEntry}
                openPath={openPath}
                copyText={copyText}
              />
            </div>,
            document.body
          )}
        </>
      )}
      <div className={styles['tree']} hidden={showResults} onDoubleClick={onDoubleClick}>
        <FileTree model={model} renderContextMenu={renderContextMenu} style={treeThemeStyle} />
      </div>
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}

