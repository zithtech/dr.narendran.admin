import { useEffect, useState } from 'react';

import { loadRecent } from '../../lib/recentLoads';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';

interface Loaded<T> {
  key: string;
  items: T[];
  error: string;
}

/**
 * Options for a dropdown that depends on an earlier choice. Pass null until that
 * choice is made. Changing `version` loads the same list again.
 */
export function useOptions<T>(endpoint: string | null, version = 0) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const key = endpoint === null ? null : `${endpoint}#${version}`;

  useEffect(() => {
    if (endpoint === null || key === null) return;
    let current = true;
    // Shared for a minute (and dropped after any save): reopening a form reuses its options.
    loadRecent(`options:${key}`, () => api.get<T[]>(endpoint))
      .then((res) => {
        if (current) setLoaded({ key, items: Array.isArray(res.data) ? res.data : [], error: '' });
      })
      .catch((err: unknown) => {
        if (current) {
          setLoaded({ key, items: [], error: getErrorMessage(err, 'Failed to load options.') });
        }
      });
    return () => {
      current = false;
    };
  }, [endpoint, key]);

  // A list loaded for an earlier choice is never offered for the new one.
  const ready = key !== null && loaded?.key === key ? loaded : null;
  return { items: ready?.items ?? [], error: ready?.error ?? '', loading: key !== null && !ready };
}
