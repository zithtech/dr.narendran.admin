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
   * list then shows the error). When a newer request took its place, e.g. for another page,
   * it resolves with that one's outcome, which is what the list shows. `refresh` cannot
   * tell: it never rejects.
   */
  reload: () => Promise<boolean>;
  /** Load the page for this query (a query equal to the current one is ignored). */
  setQuery: (query: ServerListQuery) => void;
  /** The query on screen: the page, search, filters and sort asked for last. */
  query?: ServerListQuery | null;
  /**
   * Shows a change to one row without loading the page again: puts `change.row` in place of
   * the row with this id (or takes that row out when `row` is null, as it left the view) and
   * takes the totals, filter counts and figures from `change`. `forQuery` is the view the
   * server worked them out for; when the page on screen is another one by now, nothing
   * changes and it returns false, and the caller should reload.
   */
  applyChange?: (forQuery: ServerListQuery, id: string, change: RowChange<T>) => boolean;
  /**
   * Shows `page`, the page for `forQuery` as the server sent it with a change (e.g. in the
   * answer of a delete), as if it had been loaded again. Returns false, changing nothing,
   * when the page on screen is another one by now: the caller should reload. It counts as a
   * reload (`refreshes`) unless `countsAsReload` is false, for a page that keeps the data
   * loaded next to the list up to date itself.
   */
  applyPage?: (
    forQuery: ServerListQuery,
    page: ServerPage<T>,
    options?: { countsAsReload?: boolean },
  ) => boolean;
  /** Every row matching the query, read page by page (used by Export). */
  fetchAll: (query: ServerListQuery) => Promise<T[]>;
}

/** One changed row as the list shows it (null when it left the view), and the list's figures. */
export type RowChange<T> = Omit<ServerPage<T>, 'items'> & { row: T | null };

const idOf = (item: unknown) => (item as { id?: unknown } | null)?.id;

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
  // The outcome of that latest request.
  const latestLoad = useRef<Promise<boolean>>(Promise.resolve(true));

  const load = useCallback(
    /**
     * Resolves to whether the list now shows what was asked for last: false when that
     * request failed. A request replaced by a newer one answers with the newer one's outcome.
     */
    (q: ServerListQuery): Promise<boolean> => {
      const id = ++latest.current;
      // Every state update runs in a promise callback, after the request.
      const outcome = Promise.resolve()
        .then(() => fetchPage(q))
        .then(
          (page): boolean | Promise<boolean> => {
            if (id !== latest.current) return latestLoad.current;
            loadedFrom.current = fetchPage;
            loadedQuery.current = JSON.stringify(q);
            setResult(page);
            setError('');
            setSyncedAt(Date.now());
            return true;
          },
          (err: unknown): boolean | Promise<boolean> => {
            if (id !== latest.current) return latestLoad.current;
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
      latestLoad.current = outcome;
      return outcome;
    },
    [fetchPage, errorLabel],
  );

  // Loads the query on screen. Kept in a ref so that a `reload` held since before the page or
  // filter changed (e.g. across a save) reloads what is shown now, not the earlier query.
  const loadCurrent = useRef<(() => Promise<boolean>) | null>(null);
  useEffect(() => {
    loadCurrent.current = query ? () => load(query) : null;
    void loadCurrent.current?.();
  }, [query, load]);

  const setQuery = useCallback((next: ServerListQuery) => {
    setQueryState((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);

  const reload = useCallback(() => {
    if (!loadCurrent.current) return Promise.resolve(true);
    setRefreshing(true);
    return loadCurrent.current().then((ok) => {
      setRefreshes((n) => n + 1);
      return ok;
    });
  }, []);
  const refresh = useCallback(() => reload().then(() => undefined), [reload]);

  const applyChange = useCallback(
    (forQuery: ServerListQuery, id: string, change: RowChange<T>) => {
      if (loadedFrom.current !== fetchPage || loadedQuery.current !== JSON.stringify(forQuery)) {
        return false;
      }
      const { row, ...figures } = change;
      setResult((prev) => ({
        ...prev,
        ...figures,
        items: row
          ? prev.items.map((item) => (idOf(item) === id ? row : item))
          : prev.items.filter((item) => idOf(item) !== id),
      }));
      setSyncedAt(Date.now());
      return true;
    },
    [fetchPage],
  );

  const applyPage = useCallback(
    (forQuery: ServerListQuery, page: ServerPage<T>, options?: { countsAsReload?: boolean }) => {
      if (loadedFrom.current !== fetchPage || loadedQuery.current !== JSON.stringify(forQuery)) {
        return false;
      }
      setResult(page);
      setError('');
      setSyncedAt(Date.now());
      // Counts as a reload for data loaded next to the list.
      if (options?.countsAsReload !== false) setRefreshes((n) => n + 1);
      return true;
    },
    [fetchPage],
  );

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
      query,
      applyChange,
      applyPage,
      fetchAll,
    }),
    [result, refreshes, multiple, reload, setQuery, query, applyChange, applyPage, fetchAll],
  );

  const loading =
    query === null || settled?.query !== query || settled.fetchPage !== fetchPage || refreshing;
  return { items: result.items, loading, error, syncedAt, refresh, server };
}
