import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getErrorMessage } from '../utils/errors';
import type { Resource } from './useResource';

/** What a DataView in server mode asks for: one page, filtered and sorted. */
export interface ServerListQuery {
  page: number;
  perPage: number;
  /** Trimmed search text ('' for none). */
  search: string;
  /** Selected facet values by facet id; facets left at "all" are absent. */
  filters: Record<string, string>;
  /** Inclusive created/added range as ISO date-times, or null. */
  from: string | null;
  to: string | null;
  /** Column id and direction, or null for the API's default order. */
  sort: { id: string; dir: 'asc' | 'desc' } | null;
  tab?: string | undefined;
}

export type FacetCounts = Record<string, Record<string, number | null>>;

export interface ServerPage<T> {
  items: T[];
  /** Rows matching the query (all pages). */
  total: number;
  /** All rows, before any filter: tells "nothing yet" from "nothing matches". */
  overall: number;
  /** Per facet id, the number of rows (unfiltered) per option value; null when not known. */
  facetCounts?: FacetCounts;
}

export interface ServerPaging<T> {
  total: number;
  overall: number;
  facetCounts: FacetCounts | null;
  /** Load the page for this query (a query equal to the current one is ignored). */
  setQuery: (query: ServerListQuery) => void;
  /** Every row matching the query, read page by page (used by Export). */
  fetchAll: (query: ServerListQuery) => Promise<T[]>;
}

export type ServerResource<T> = Resource<T> & { server: ServerPaging<T> };

/** Largest page the list APIs serve; Export reads in pages of this size. */
const EXPORT_PAGE_SIZE = 100;

/**
 * A list loaded one page at a time from the API. The DataView it is passed to
 * sends the page, search, filters and sort; `fetchPage` turns those into the
 * endpoint's parameters. Pass a stable `fetchPage` (defined outside the component).
 */
export function useServerResource<T>(
  fetchPage: (query: ServerListQuery) => Promise<ServerPage<T>>,
  errorLabel: string,
): ServerResource<T> {
  const [query, setQueryState] = useState<ServerListQuery | null>(null);
  const [result, setResult] = useState<ServerPage<T>>({ items: [], total: 0, overall: 0 });
  // The query whose request finished last, and whether a manual refresh runs:
  // loading is derived from them, so no state is set synchronously in an effect.
  const [settledQuery, setSettledQuery] = useState<ServerListQuery | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  // Only the latest request may update the list, so a slow earlier page never
  // replaces the one the user asked for last.
  const latest = useRef(0);

  const load = useCallback(
    (q: ServerListQuery): Promise<void> => {
      const id = ++latest.current;
      // Every state update runs in a promise callback, after the request.
      return Promise.resolve()
        .then(() => fetchPage(q))
        .then(
          (page) => {
            if (id !== latest.current) return;
            setResult(page);
            setError('');
            setSyncedAt(Date.now());
          },
          (err: unknown) => {
            if (id !== latest.current) return;
            setError(getErrorMessage(err, `Failed to load ${errorLabel}.`));
          },
        )
        .then(() => {
          if (id !== latest.current) return;
          setSettledQuery(q);
          setRefreshing(false);
        });
    },
    [fetchPage, errorLabel],
  );

  useEffect(() => {
    if (query) void load(query);
  }, [query, load]);

  const setQuery = useCallback((next: ServerListQuery) => {
    setQueryState((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);

  const refresh = useCallback(() => {
    if (!query) return Promise.resolve();
    setRefreshing(true);
    return load(query);
  }, [query, load]);

  const fetchAll = useCallback(
    async (q: ServerListQuery) => {
      const rows: T[] = [];
      for (let page = 1; page <= 1000; page += 1) {
        const r = await fetchPage({ ...q, page, perPage: EXPORT_PAGE_SIZE });
        rows.push(...r.items);
        if (r.items.length < EXPORT_PAGE_SIZE || rows.length >= r.total) break;
      }
      return rows;
    },
    [fetchPage],
  );

  const server = useMemo<ServerPaging<T>>(
    () => ({
      total: result.total,
      overall: result.overall,
      facetCounts: result.facetCounts ?? null,
      setQuery,
      fetchAll,
    }),
    [result, setQuery, fetchAll],
  );

  const loading = query === null || settledQuery !== query || refreshing;
  return { items: result.items, loading, error, syncedAt, refresh, server };
}
