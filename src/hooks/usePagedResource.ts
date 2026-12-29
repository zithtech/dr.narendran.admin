import { useCallback } from 'react';

import api from '../utils/api';
import {
  type FacetCounts,
  type ServerListQuery,
  type ServerPage,
  type ServerResource,
  useServerResource,
} from './useServerResource';

interface PagedListResponse<T> {
  data: T[];
  meta: {
    total: number;
    overall: number;
    facets: FacetCounts;
    stats: Record<string, number>;
    texts?: Record<string, string | null>;
  };
}

/**
 * The answer of a paged list. A server from before `paged=true` ignores it and sends every
 * row without `meta`; that must read as an outdated server, not as an empty or broken list.
 */
function pagedAnswer<T>(data: PagedListResponse<T> | undefined): PagedListResponse<T> {
  if (!Array.isArray(data?.data) || typeof data.meta?.total !== 'number') {
    throw new Error('This list needs a newer version of the server. Please update the server.');
  }
  return data;
}

/** The longest search text the API takes; nothing in a list is longer. */
const MAX_SEARCH = 200;

/** The query parameters of a paged list request for this view. */
export function pagedParams(
  q: ServerListQuery,
  params: Record<string, string | undefined> = {},
): Record<string, string | number | undefined> {
  const filters = q.filterValues ?? {};
  return {
    ...params,
    paged: 'true',
    page: q.page,
    limit: q.perPage,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(q.search ? { search: q.search.slice(0, MAX_SEARCH) } : {}),
    ...(Object.keys(filters).length > 0 ? { filters: JSON.stringify(filters) } : {}),
    ...(q.tab && q.tab !== 'all' ? { tab: q.tab } : {}),
    ...(q.from ? { from: q.from } : {}),
    ...(q.to ? { to: q.to } : {}),
    ...(q.sort ? { sortBy: q.sort.id, sortOrder: q.sort.dir } : {}),
  };
}

/** One page of `GET /api/<endpoint>?paged=true`. `params` narrow the list itself. */
export async function fetchPagedList<T>(
  endpoint: string,
  q: ServerListQuery,
  params: Record<string, string | undefined> = {},
): Promise<ServerPage<T>> {
  const response = await api.get<PagedListResponse<T>>(endpoint, { params: pagedParams(q, params) });
  const data = pagedAnswer(response.data);
  return {
    items: data.data,
    total: data.meta.total,
    overall: data.meta.overall,
    facetCounts: data.meta.facets,
    stats: data.meta.stats,
    ...(data.meta.texts ? { texts: data.meta.texts } : {}),
  };
}

/**
 * Saves a change to one row of a paged list and shows it without loading the page again.
 * `send` makes the request with `view`, the list's current view as query parameters; an
 * endpoint that knows them answers with `list: { row, meta }` (the row as the list shows it,
 * null when it left the view, and the list's figures). Without that, or when the user moved
 * to another page meanwhile, the list reloads as before. A failed request rejects and
 * changes nothing. `viewOf` turns the view into parameters, for lists of another format.
 */
export async function saveWithView<T, R extends { data: unknown }>(
  list: ServerResource<T>,
  id: string,
  send: (view: Record<string, string | number | undefined> | undefined) => Promise<R>,
  viewOf: (q: ServerListQuery) => Record<string, string | number | undefined> = (q) =>
    pagedParams(q),
): Promise<R> {
  const q = list.server.query ?? null;
  const response = await send(q ? viewOf(q) : undefined);
  const change = (response.data as { list?: { row?: unknown; meta?: PagedListResponse<T>['meta'] } } | null)
    ?.list;
  const applied =
    q !== null &&
    change?.meta !== undefined &&
    typeof change.meta.total === 'number' &&
    list.server.applyChange?.(q, id, {
      row: (change.row ?? null) as T | null,
      total: change.meta.total,
      overall: change.meta.overall,
      facetCounts: change.meta.facets,
      stats: change.meta.stats,
      ...(change.meta.texts ? { texts: change.meta.texts } : {}),
    });
  if (!applied) void list.refresh();
  return response;
}

/**
 * A delete whose answer already brought the list's page up to date (see deleteWithView):
 * DataView then skips its reload.
 */
export interface ListUpdated {
  listUpdated: boolean;
}

/**
 * Deletes one row of a paged list and shows the page from the delete's answer, instead of
 * loading it again. `send` makes the request with `view`, the list's current view as query
 * parameters; an endpoint that knows them answers with `list: { data, meta }`, the page as it
 * is now (a row of the next page fills the gap). The result says whether that was shown
 * (`listUpdated`); when not (no `list`, or the user moved to another page meanwhile), the
 * caller reloads as before. A failed request rejects and changes nothing.
 */
export async function deleteWithView<T, R extends { data: unknown }>(
  list: ServerResource<T>,
  send: (view: Record<string, string | number | undefined> | undefined) => Promise<R>,
  options?: { countsAsReload?: boolean },
): Promise<R & ListUpdated> {
  const q = list.server.query ?? null;
  const response = await send(q ? pagedParams(q) : undefined);
  const page = (response.data as { list?: Partial<PagedListResponse<T>> } | null)?.list;
  const listUpdated =
    q !== null &&
    Array.isArray(page?.data) &&
    typeof page.meta?.total === 'number' &&
    (list.server.applyPage?.(q, {
      items: page.data,
      total: page.meta.total,
      overall: page.meta.overall,
      facetCounts: page.meta.facets,
      stats: page.meta.stats,
      ...(page.meta.texts ? { texts: page.meta.texts } : {}),
    }, options) ?? false);
  return { ...response, listUpdated };
}

/** The same list with each row completed, e.g. with an `id`; Export gets those rows too. */
export function withRows<T, R>(
  list: ServerResource<T>,
  complete: (row: T) => R,
): ServerResource<R> {
  // A changed row comes in the endpoint's shape, not this one: saves here reload the page.
  const { applyChange: _rowsOfAnotherShape, applyPage: _pageOfAnotherShape, ...server } =
    list.server;
  const {
    putRow: _putRowOfAnotherShape,
    removeRow: _removeRow,
    updateRows: _updateRows,
    ...rest
  } = list;
  return {
    ...rest,
    items: list.items.map(complete),
    server: {
      ...server,
      fetchAll: async (q) => (await list.server.fetchAll(q)).map(complete),
    },
  };
}

/** One row of such a list by its id, or null when the caller may not see it. */
export async function fetchPagedRow<T>(endpoint: string, id: string): Promise<T | null> {
  const { data } = await api.get<PagedListResponse<T>>(endpoint, {
    params: { paged: 'true', limit: 1, id },
  });
  return pagedAnswer(data).data[0] ?? null;
}

/**
 * A table whose search, filters, sorting and paging run on the server. The ids of the page's
 * facets and sortable columns must be the ones the endpoint knows (its `PagedListSpec`).
 * `params` narrow the list itself, e.g. to a date; changing one reloads the list.
 */
export function usePagedResource<T>(
  endpoint: string,
  errorLabel: string,
  params?: Record<string, string | undefined>,
): ServerResource<T> {
  const paramsKey = JSON.stringify(params ?? {});
  const fetchPage = useCallback(
    (q: ServerListQuery) =>
      fetchPagedList<T>(endpoint, q, JSON.parse(paramsKey) as Record<string, string | undefined>),
    [endpoint, paramsKey],
  );
  return useServerResource<T>(fetchPage, errorLabel, { multiple: true });
}
