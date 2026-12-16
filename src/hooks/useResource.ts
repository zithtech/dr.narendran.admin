import { useCallback, useEffect, useRef, useState } from 'react';

import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';

export interface Resource<T> {
  items: T[];
  loading: boolean;
  error: string;
  /** When the last successful fetch finished; drives "Last synced …". */
  syncedAt: number | null;
  refresh: () => Promise<void>;
}

interface ListResponse<T> {
  data?: T[];
  medicines?: T[];
  items?: T[];
}

function rowsOf<T>(data: T[] | ListResponse<T>): T[] {
  if (Array.isArray(data)) return data;
  return [data.data, data.medicines, data.items].find(Array.isArray) ?? [];
}

/** Reads a `limit`/`offset` endpoint to the end. */
async function fetchEveryPage<T>(endpoint: string, pageSize: number): Promise<T[]> {
  // By id: a row added meanwhile shifts the pages, so one can come back twice.
  const rows = new Map<unknown, T>();
  for (let offset = 0; ; offset += pageSize) {
    const response = await api.get<T[] | ListResponse<T>>(endpoint, {
      params: { limit: pageSize, offset },
    });
    const page = rowsOf(response.data);
    const before = rows.size;
    for (const row of page) rows.set((row as { id?: unknown }).id, row);
    // Nothing new means the endpoint ignores `offset`; asking on would never end.
    if (page.length < pageSize || rows.size === before) return [...rows.values()];
  }
}

/**
 * Loads a list endpoint (`GET /api/<endpoint>`) and exposes a refresh handle.
 * For an endpoint that returns only its newest rows unless paged, pass `pageSize`
 * to load every page: the list is searched and filtered in the browser, so rows
 * that were not loaded could never be found. Those rows need a unique `id`.
 */
export function useResource<T>(
  endpoint: string,
  errorLabel: string,
  pageSize?: number,
): Resource<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  // Only the latest load may update the list: several pages can take a while.
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const rows = pageSize
        ? await fetchEveryPage<T>(endpoint, pageSize)
        : rowsOf((await api.get<T[] | ListResponse<T>>(endpoint)).data);
      if (id !== latest.current) return;
      setItems(rows);
      setError('');
      setSyncedAt(Date.now());
    } catch (err: unknown) {
      if (id !== latest.current) return;
      setError(getErrorMessage(err, `Failed to load ${errorLabel}.`));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [endpoint, errorLabel, pageSize]);

  useEffect(() => {
    // Fetch on mount; the state updates happen after the await, not synchronously.
     
    void refresh();
  }, [refresh]);

  return { items, loading, error, syncedAt, refresh };
}
