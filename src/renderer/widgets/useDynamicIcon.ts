/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Fetch and track a dynamic icon for a widget keyed by some string (URL,
 * file path, …). Handles:
 *   - Initial fetch on mount + whenever `key` changes.
 *   - Flash-free reset so stale icons don't linger during key changes: the
 *     fetched icon is stored with its key and shown only while that key is current.
 *   - `retryIfMissing()` helper for use inside user-click handlers: skips
 *     if we already have an icon, otherwise force-refetches with cache
 *     bypass. A ref-guarded stale check prevents a late response from
 *     painting the old key's icon onto a new one if `key` changed during
 *     the in-flight refetch.
 *
 * `fetchFn` must be stable across renders for the effect to not thrash —
 * callers should source it from a memoized `widgetApi.icon.*` method.
 */
export function useDynamicIcon(
  fetchFn: (key: string, bypassCache?: boolean) => Promise<string | null>,
  key: string
): { icon: string | null; retryIfMissing: () => void } {
  const [fetched, setFetched] = useState<{ key: string; icon: string | null }>({ key, icon: null });
  /** The same key and icon keep the state object, so a widget without an icon does not render a second time on mount. */
  const storeIcon = useCallback((iconKey: string, iconValue: string | null) => {
    setFetched(prev => (prev.key === iconKey && prev.icon === iconValue) ? prev : { key: iconKey, icon: iconValue });
  }, []);
  const icon = fetched.key === key ? fetched.icon : null;
  const keyRef = useRef(key);
  useEffect(() => { keyRef.current = key; }, [key]);

  useEffect(() => {
    let cancelled = false;
    if (!key) {
      return undefined;
    }
    fetchFn(key).then(dataUri => {
      if (!cancelled) {
        storeIcon(key, dataUri);
      }
    }).catch(() => {
      if (!cancelled) {
        storeIcon(key, null);
      }
    });
    return () => { cancelled = true; };
  }, [key, fetchFn, storeIcon]);

  const retryIfMissing = useCallback(() => {
    if (!key || icon) {
      return;
    }
    const keyAtCall = key;
    fetchFn(keyAtCall, true).then(dataUri => {
      if (dataUri && keyAtCall === keyRef.current) {
        storeIcon(keyAtCall, dataUri);
      }
    }).catch(() => undefined);
  }, [key, icon, fetchFn, storeIcon]);

  return { icon, retryIfMissing };
}
