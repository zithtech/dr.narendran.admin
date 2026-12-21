import { useCallback, useEffect, useRef, useState } from 'react';

import { getErrorMessage } from '../utils/errors';
import type { Resource } from './useResource';

/**
 * A Patient Portal list for `DataView`: what `useResource` does for an endpoint, done
 * for a `patientPortalApi` call, which already unwraps its response.
 *
 * `load` must be stable (`useCallback`). With `pollMs` the list is checked again while
 * the page is visible and when the patient comes back to it; such a check never shows
 * a spinner, and when it fails the rows already shown stay.
 */
export function usePortalList<T>(
  load: () => Promise<T[]>,
  errorLabel: string,
  pollMs?: number,
): Resource<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  // Only the latest load may update the list.
  const latest = useRef(0);
  const hasData = useRef(false);

  // The spinner is switched on by the caller: the first load starts with it on already.
  // Every state update happens once the request settles, never synchronously.
  const fetchList = useCallback(
    (quiet: boolean): Promise<void> => {
      const id = ++latest.current;
      return load()
        .then((rows) => {
          if (id !== latest.current) return;
          setItems(rows);
          setError('');
          setSyncedAt(Date.now());
          hasData.current = true;
        })
        .catch((err: unknown) => {
          if (id !== latest.current || (quiet && hasData.current)) return;
          setError(getErrorMessage(err, `Failed to load ${errorLabel}.`));
        })
        .finally(() => {
          if (id === latest.current) setLoading(false);
        });
    },
    [load, errorLabel],
  );

  const refresh = useCallback(() => {
    setLoading(true);
    return fetchList(false);
  }, [fetchList]);

  useEffect(() => {
    // Fetch on mount; the state updates happen after the await, not synchronously.
    void fetchList(false);
    if (!pollMs) return undefined;
    const check = () => {
      if (document.visibilityState === 'visible') void fetchList(true);
    };
    const timer = window.setInterval(check, pollMs);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [fetchList, pollMs]);

  return { items, loading, error, syncedAt, refresh };
}
