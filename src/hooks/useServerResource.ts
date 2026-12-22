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
  /** Every selected value by facet id, for APIs that take several (`multiple`). */
  filterValues?: Record<string, string[]>;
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
  /** Figures over all rows, for the summary cards. */
  stats?: Record<string, number>;
  /** The same for texts, e.g. the name behind a highest value. */
  texts?: Record<string, string | null>;
}

export interface ServerPaging<T> {
  total: number;
  overall: number;
  facetCounts: FacetCounts | null;
  stats?: Record<string, number> | null;
  texts?: Record<string, string | null> | null;
  /**
   * Number of finished refreshes. Data loaded next to the list reloads when this changes,
   * and not with every page or search.
   */
  refreshes: number;
  /** Each filter may have several values at once. */
  multiple?: boolean;
  /**
   * Reloads the current page, like `refresh`, and resolves to false when that failed (the
   * list then shows the error). `refresh` cannot tell: it never rejects.
   */
  reload: () => Promise<boolean>;
  /** Load the page for this query (a query equal to the current one is ignored). */
  setQuery: (query: ServerListQuery) => void;
  /** Every row matching the query, read page by page (used by Export). */
  fetchAll: (query: ServerListQuery) => Promise<T[]>;
}

/** What the summary cards count from: figures over every row, whatever is filtered. */
export type ListFigures = Pick<
  ServerPaging<unknown>,
  'overall' | 'facetCounts' | 'stats' | 'texts'
>;

export type ServerResource<T> = Resource<T> & { server: ServerPaging<T> };

const EMPTY_PAGE = { items: [], total: 0, overall: 0 };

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
  { multiple = false }: { multiple?: boolean } = {},
): ServerResource<T> {
  const [query, setQueryState] = useState<ServerListQuery | null>(null);
  const [result, setResult] = useState<ServerPage<T>>(EMPTY_PAGE);
  // Where `result` came from: another `fetchPage` reads another list (e.g. of another date),
  // another query another page or search of it.
  const loadedFrom = useRef(fetchPage);
  const loadedQuery = useRef<string | null>(null);
  // The query whose request finished last, and whether a manual refresh runs:
  // loading is derived from them, so no state is set synchronously in an effect.
  const [settled, setSettled] = useState<{
    query: ServerListQuery;
    fetchPage: typeof fetchPage;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  // Only the latest request may update the list, so a slow earlier page never
  // replaces the one the user asked for last.
  const latest = useRef(0);

  const load = useCallback(
    /** Resolves to false only when this request failed and is still the latest. */
    (q: ServerListQuery): Promise<boolean> => {
      const id = ++latest.current;
      // Every state update runs in a promise callback, after the request.
      return Promise.resolve()
        .then(() => fetchPage(q))
        .then(
          (page) => {
            if (id !== latest.current) return true;
            loadedFrom.current = fetchPage;
            loadedQuery.current = JSON.stringify(q);
            setResult(page);
            setError('');
            setSyncedAt(Date.now());
            return true;
          },
          (err: unknown) => {
            if (id !== latest.current) return true;
            setError(getErrorMessage(err, `Failed to load ${errorLabel}.`));
            if (loadedFrom.current !== fetchPage) {
              // The rows and figures of another list must not stand under this one.
              setResult(EMPTY_PAGE);
              setSyncedAt(null);
            } else if (loadedQuery.current !== JSON.stringify(q)) {
              // Nor the rows of another page or search, under this one's controls, where
              // they could be opened as its results. The figures over all rows still hold.
              loadedQuery.current = null;
              setResult((prev) => ({ ...prev, items: [], total: 0 }));
            }
            // A failed reload of the same page keeps its rows, under the error.
            return false;
          },
        )
        .then((ok) => {
          if (id === latest.current) {
            setSettled({ query: q, fetchPage });
            setRefreshing(false);
          }
          return ok;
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

  const reload = useCallback(() => {
    if (!query) return Promise.resolve(true);
    setRefreshing(true);
    return load(query).then((ok) => {
      setRefreshes((n) => n + 1);
      return ok;
    });
  }, [query, load]);
  const refresh = useCallback(() => reload().then(() => undefined), [reload]);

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
      stats: result.stats ?? null,
      texts: result.texts ?? null,
      refreshes,
      multiple,
      reload,
      setQuery,
      fetchAll,
    }),
    [result, refreshes, multiple, reload, setQuery, fetchAll],
  );

  const loading =
    query === null || settled?.query !== query || settled.fetchPage !== fetchPage || refreshing;
  return { items: result.items, loading, error, syncedAt, refresh, server };
}
