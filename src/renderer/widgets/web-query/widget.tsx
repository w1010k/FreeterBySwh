/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { Settings, SettingsMode, QueryEntry, defaultEngine, enginesById, enginePlaceholder } from './settings';
import styles from './widget.module.scss';
import { SubmitEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useStoredValue } from '@/widgets/storedValue';
import { querySvg } from '@/widgets/web-query/icons';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { WebpageExposedApi } from '@/widgets/interfaces';
import { createContextMenuFactory } from '@/widgets/web-query/contextMenu';

const queryPlaceholder = 'QUERY';
const historyKey = 'history';
const maxHistory = 15;

/** The value goes in as a function: as a string, `$$` or `$&` in a query would be read as a replacement pattern. */
const replaceQueryPlaceholder = (strWithQuery: string, queryVal: string) => strWithQuery.replaceAll(queryPlaceholder, () => queryVal);

type WidgetApi = WidgetReactComponentProps<Settings>['widgetApi'];

function computeEntry(entry: QueryEntry, mode: SettingsMode) {
  let descr = '';
  /**
   * `descr`, plus the built-in engine's name when `descr` is the user's placeholder: that can be any text ("Company
   * wiki"), so the accessible name still says where the query goes.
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

const noHistory: string[] = [];

const parseHistory = (stored: unknown) => (
  Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string').slice(0, maxHistory) : noHistory
);

/** The queries, newest first, without repeats and no longer than the history may be. */
const joinHistory = (newer: string[], older: string[]) => [...new Set([...newer, ...older])].slice(0, maxHistory);

function WidgetComp({env, settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { dataStorage, setContextMenuFactory } = widgetApi;
  /**
   * Cleared before the first read ended, so the stored list goes too. An empty list is not enough to tell: after
   * another search the cleared history would come back.
   */
  const wasCleared = useRef(false);
  const { value: history, setValue: setHistory, getValue: getHistory } = useStoredValue<string[]>({
    dataStorage,
    storageKey: historyKey,
    isPreview: !!env.isPreview,
    initial: noHistory,
    parse: parseHistory,
    merge: (stored, typed) => (wasCleared.current ? typed : joinHistory(typed, stored)),
  });
  const listId = useId();

  const addToHistory = useCallback((typed: string) => {
    const query = typed.trim();
    if (query !== '') {
      setHistory(prev => joinHistory([query], prev));
    }
  }, [setHistory]);

  const clearHistory = useCallback(() => {
    wasCleared.current = true;
    setHistory(noHistory);
  }, [setHistory]);

  useEffect(() => {
    setContextMenuFactory(createContextMenuFactory(() => getHistory().length > 0, clearHistory));
  }, [setContextMenuFactory, getHistory, clearHistory]);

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
