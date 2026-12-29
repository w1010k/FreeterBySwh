/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { WidgetApi } from '@/widgets/appModules';
import { debounce } from '@/widgets/helpers';

export interface StoredValueOptions<T> {
  read: () => Promise<T>;
  write: (value: T) => unknown;
  /** The settings preview runs next to the live widget on the same stored data, so it reads but never writes. */
  isPreview: boolean;
  /** Milliseconds without a new save before the last one is written. 0 (default): write at once. */
  saveDelay?: number;
  /** Combines the stored value with the one saved before the first read ended. Default: the saved one wins. */
  merge?: (stored: T, saved: T) => T;
  /**
   * True for a value that is no loss to replace unread, such as the active tab: a save is written at once, also before the
   * first read ends (`merge` is not used) and after a failed one. Default (false): nothing is written until a read succeeds,
   * so unread data is never overwritten.
   */
  replaceUnread?: boolean;
  /** Gets the value of every read that was not outdated by a newer read or save. Runs before anything is written. */
  onLoad: (value: T) => void;
  onLoadFail: () => void;
}

export interface StoredValue<T> {
  /** Reads the value. Call it again to pick up an outside change. */
  load: () => Promise<void>;
  /** Writes the value, or (without `replaceUnread`) holds it until the first read ends. Returns false when it was dropped because the last read failed. */
  save: (value: T) => boolean;
  /** Writes a delayed save now. */
  flush: () => void;
  /** For unmount: writes a delayed save now. A save held for the first read is written when that read ends. No callback runs after this. */
  close: () => void;
}

/** One value of a widget's data storage: the rules for when it may be written and which read counts. */
export function createStoredValue<T>({
  read, write, isPreview, saveDelay = 0, merge = (_stored, saved) => saved, replaceUnread = false, onLoad, onLoadFail
}: StoredValueOptions<T>): StoredValue<T> {
  let status: 'loading' | 'ready' | 'failed' = 'loading';
  let lastRead = 0;
  let closed = false;
  let held: { value: T } | null = null;
  const writeLater = debounce((value: T) => { write(value); }, saveDelay);

  const store = (value: T) => {
    if (isPreview) {
      return;
    }
    if (saveDelay > 0) {
      writeLater(value);
    } else {
      write(value);
    }
  };

  return {
    load: async () => {
      const thisRead = ++lastRead;
      let stored: T;
      try {
        stored = await read();
      } catch {
        if (thisRead !== lastRead) {
          return;
        }
        held = null;
        if (replaceUnread) {
          status = 'ready';
          return;
        }
        status = 'failed';
        writeLater.cancel();
        if (!closed) {
          onLoadFail();
        }
        return;
      }
      if (thisRead !== lastRead) {
        return;
      }
      status = 'ready';
      const saved = held;
      held = null;
      const value = saved ? merge(stored, saved.value) : stored;
      if (!closed) {
        onLoad(value);
      }
      if (saved) {
        store(value);
        if (closed) {
          writeLater.flush();
        }
      }
    },
    save: value => {
      if (status === 'loading' && !replaceUnread) {
        held = { value };
      } else if (status !== 'failed') {
        status = 'ready';
        lastRead++;
        store(value);
      }
      return status !== 'failed';
    },
    flush: () => writeLater.flush(),
    close: () => {
      closed = true;
      writeLater.flush();
    },
  };
}

interface UseStoredValueOptions<T> {
  dataStorage: WidgetApi['dataStorage'];
  storageKey: string;
  isPreview: boolean;
  /** The value until the first read ends and after a failed one. */
  initial: T;
  /** Turns the stored JSON (`undefined`: nothing stored) into a value. */
  parse: (stored: unknown) => T;
  merge?: (stored: T, saved: T) => T;
  replaceUnread?: boolean;
  /** False puts off the first read until it turns true. */
  enabled?: boolean;
  /** Runs when a read delivers its value, before that value is rendered. */
  onLoad?: (value: T) => void;
}

/** A JSON value of the widget's data storage as React state, saved at every `setValue`. After a failed read `setValue` does nothing. */
export function useStoredValue<T extends object | number>({
  dataStorage, storageKey, isPreview, initial, parse, merge, replaceUnread, enabled = true, onLoad
}: UseStoredValueOptions<T>) {
  const [state, setState] = useState({ value: initial, loadFailed: false });
  const valueRef = useRef(initial);
  const storedRef = useRef<StoredValue<T> | null>(null);

  const parseStored = useEffectEvent(parse);
  const mergeSaved = useEffectEvent((stored: T, saved: T) => (merge ? merge(stored, saved) : saved));
  const show = useEffectEvent((value: T, loadFailed: boolean) => {
    valueRef.current = value;
    setState({ value, loadFailed });
  });
  const handleLoad = useEffectEvent((value: T) => {
    onLoad?.(value);
    show(value, false);
  });
  const handleLoadFail = useEffectEvent(() => show(initial, true));

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const stored = createStoredValue<T>({
      read: async () => parseStored(await dataStorage.getJson(storageKey)),
      write: value => dataStorage.setJson(storageKey, value),
      isPreview,
      replaceUnread,
      merge: (a, b) => mergeSaved(a, b),
      onLoad: value => handleLoad(value),
      onLoadFail: () => handleLoadFail(),
    });
    storedRef.current = stored;
    void stored.load();
    return () => {
      storedRef.current = null;
      stored.close();
    };
  }, [dataStorage, storageKey, isPreview, replaceUnread, enabled]);

  const setValue = useCallback((next: T | ((prev: T) => T)) => {
    const value = typeof next === 'function' ? next(valueRef.current) : next;
    if (storedRef.current?.save(value) === false) {
      return;
    }
    valueRef.current = value;
    setState(prev => ({ ...prev, value }));
  }, []);
  /** The value as of the last `setValue` or read, for code that runs outside a render. */
  const getValue = useCallback(() => valueRef.current, []);

  return { value: state.value, loadFailed: state.loadFailed, setValue, getValue };
}
