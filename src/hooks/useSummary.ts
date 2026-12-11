import { useEffect, useState } from 'react';

import api from '../utils/api';

/**
 * The figures of a summary endpoint (`{ data }`), loaded with the list and again each
 * time the list is (`syncedAt`). `settled` turns true once the first try is over;
 * `data` then stays null when the figures could not be loaded.
 */
export function useSummary<T>(
  endpoint: string,
  syncedAt: number | null,
): { data: T | null; settled: boolean } {
  const [state, setState] = useState<{ data: T | null; settled: boolean }>({
    data: null,
    settled: false,
  });

  useEffect(() => {
    if (syncedAt === null) return undefined;
    let current = true;
    api.get<{ data?: T }>(endpoint).then(
      (res) => {
        if (current) setState({ data: res.data.data ?? null, settled: true });
      },
      () => {
        // Cards show "—" rather than old figures; the list reports its own errors.
        if (current) setState({ data: null, settled: true });
      },
    );
    return () => {
      current = false;
    };
  }, [endpoint, syncedAt]);

  return state;
}
