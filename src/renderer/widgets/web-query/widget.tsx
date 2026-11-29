/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { Settings, SettingsMode, QueryEntry, defaultEngine, enginesById, enginePlaceholder } from './settings';
import styles from './widget.module.scss';
import { SubmitEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { querySvg } from '@/widgets/web-query/icons';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { WebpageExposedApi } from '@/widgets/interfaces';
import { createContextMenuFactory } from '@/widgets/web-query/contextMenu';
import { useExposedAiFunction } from '@/widgets/aiTrigger';
import { WebQueryAiResult } from '@/widgets/web-query/aiActions';

const queryPlaceholder = 'QUERY';
const historyKey = 'history';
const maxHistory = 15;

const replaceQueryPlaceholder = (strWithQuery: string, queryVal: string) => strWithQuery.replaceAll(queryPlaceholder, queryVal);

type WidgetApi = WidgetReactComponentProps<Settings>['widgetApi'];

export function computeEntry(entry: QueryEntry, mode: SettingsMode) {
  let descr = '';
  /**
   * `descr`, plus the built-in engine's name when `descr` is the user's placeholder: that can be any text ("Company
   * wiki"), so the accessible name and the AI confirm text still say where the query goes.
   */
  let label = '';
  let urlTpl = '';
  const notConfigNotes: string[] = [];

  if (mode === SettingsMode.Browser) {
    if (entry.engine !== '') {
      const engineObj = enginesById[entry.engine] || defaultEngine;
      const own = entry.placeholder.trim();
      descr = own || enginePlaceholder(engineObj);
      label = own ? `${own}, ${engineObj.name}` : descr;
      urlTpl = engineObj.url;
    } else {
      descr = entry.descr;
      label = descr;
      urlTpl = sanitizeUrl(entry.url);
      if (urlTpl === '') {
        notConfigNotes.push('Invalid URL template')
      } else if (urlTpl.indexOf(queryPlaceholder) < 0) {
        notConfigNotes.push('Missing QUERY in URL template')
      }
    }
  } else {
    descr = entry.descr;
    label = descr;
  }

  const queryTpl = entry.query.trim();
  if (queryTpl !== '' && queryTpl.indexOf(queryPlaceholder) < 0) {
    notConfigNotes.push('Missing QUERY in Query template')
  }

  return { descr, label, urlTpl, queryTpl, notConfigNotes };
}

/** Runs one query: the form's submit and the AI action both use it. */
function runQuery(typedQuery: string, urlTpl: string, queryTpl: string, mode: SettingsMode, widgetApi: WidgetApi) {
  const finalQuery = queryTpl === '' ? typedQuery : replaceQueryPlaceholder(queryTpl, typedQuery);
  const queryForUrl = encodeURIComponent(finalQuery);
  if (typedQuery.trim() !== '') {
    widgetApi.logActivity('web_search', { text: typedQuery.trim() });
  }
  switch (mode) {
    case SettingsMode.Browser: {
      widgetApi.shell.openExternalUrl(replaceQueryPlaceholder(urlTpl, queryForUrl));
      break;
    }
    case SettingsMode.Webpages: {
      const webpageWidgets = widgetApi.widgets.getWidgetsInCurrentWorkflow<WebpageExposedApi>('webpage');
      for (const { api } of webpageWidgets) {
        if (api.getUrl && api.openUrl) {
          const tplUrl = api.getUrl();
          const finalUrl = replaceQueryPlaceholder(tplUrl, queryForUrl);
          if (tplUrl !== finalUrl) {
            api.openUrl(finalUrl);
          }
        }
      }
      break;
    }
  }
}

interface QueryRowProps {
  entry: QueryEntry;
  mode: SettingsMode;
  widgetApi: WidgetApi;
  historyListId: string;
  onSubmitted: (typed: string) => void;
}

function QueryRow({ entry, mode, widgetApi, historyListId, onSubmitted }: QueryRowProps) {
  const [typedQuery, setTypedQuery] = useState('');
  const { descr, label, urlTpl, queryTpl, notConfigNotes } = useMemo(() => computeEntry(entry, mode), [entry, mode]);

  if (notConfigNotes.length > 0) {
    return <div className={styles['not-configured']}>{notConfigNotes[0]}</div>;
  }

  const onQuerySubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSubmitted(typedQuery);
    setTypedQuery('');
    runQuery(typedQuery, urlTpl, queryTpl, mode, widgetApi);
  };

  return (
    <form onSubmit={onQuerySubmit} className={styles['web-query-row']}>
      <input
        className={styles['web-query-input']}
        type='text'
        placeholder={descr}
        aria-label={label || 'Query'}
        value={typedQuery}
        list={historyListId}
        onChange={(e) => setTypedQuery(e.target.value)}
      />
      <Button type='submit' iconSvg={querySvg} title='Query' />
    </form>
  );
}

function WidgetComp({id, settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { dataStorage, setContextMenuFactory } = widgetApi;
  const [history, setHistory] = useState<string[]>([]);
  // Source of truth so addToHistory can compute the next list without doing
  // side effects inside a setState updater (which can double-fire).
  const historyRef = useRef<string[]>([]);
  const historyLoaded = useRef(false);
  // One datalist per widget instance, shared by all of its query boxes.
  const listId = useId();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await dataStorage.getJson(historyKey);
      if (!cancelled) {
        historyLoaded.current = true;
      }
      if (!cancelled && Array.isArray(data)) {
        const loaded = data.filter((x): x is string => typeof x === 'string').slice(0, maxHistory);
        historyRef.current = loaded;
        setHistory(loaded);
      }
    })().catch(() => undefined);
    return () => { cancelled = true; };
  }, [dataStorage]);

  const addToHistory = useCallback((typed: string) => {
    const query = typed.trim();
    if (query === '' || !historyLoaded.current) {
      return;
    }
    const next = [query, ...historyRef.current.filter(q => q !== query)].slice(0, maxHistory);
    historyRef.current = next;
    setHistory(next);
    dataStorage.setJson(historyKey, next);
  }, [dataStorage]);

  // AI action (aiActions.ts): the same query as typing into entry `entryIndex`.
  const queryForAi = useCallback((text: string, entryIndex: number): WebQueryAiResult => {
    const entry = settings.entries[entryIndex];
    const computed = entry && computeEntry(entry, settings.mode);
    if (!computed || computed.notConfigNotes.length > 0) {
      return 'not_configured';
    }
    // Webpages mode drives the webpages of the workflow on screen; a query typed by the user
    // always comes from there, an agent's can come from a workflow in the background.
    if (settings.mode === SettingsMode.Webpages && !widgetApi.widgets.getWidgetsInCurrentWorkflow('web-query').some(w => w.id === id)) {
      return 'not_current';
    }
    addToHistory(text);
    runQuery(text, computed.urlTpl, computed.queryTpl, settings.mode, widgetApi);
    return 'ok';
  }, [id, settings, addToHistory, widgetApi]);
  useExposedAiFunction(widgetApi.exposeApi, 'query', queryForAi);

  const clearHistory = useCallback(() => {
    if (!historyLoaded.current) {
      return;
    }
    historyRef.current = [];
    setHistory([]);
    dataStorage.setJson(historyKey, []);
  }, [dataStorage]);

  // Register a context-menu item to clear the recent-search history. The factory
  // reads historyRef at menu-open time, so it stays correct without re-running
  // this effect on every history change.
  useEffect(() => {
    setContextMenuFactory(createContextMenuFactory(() => historyRef.current.length > 0, clearHistory));
  }, [setContextMenuFactory, clearHistory]);

  return (
    <div className={styles['web-query']}>
      {settings.entries.map(entry => (
        <QueryRow
          key={entry.id}
          entry={entry}
          mode={settings.mode}
          widgetApi={widgetApi}
          historyListId={listId}
          onSubmitted={addToHistory}
        />
      ))}
      <datalist id={listId} data-testid="web-query-history">
        {history.map(h => <option key={h} value={h} />)}
      </datalist>
    </div>
  )
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
