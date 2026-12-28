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

/** One page of `GET /api/<endpoint>?paged=true`. `params` narrow the list itself. */
export async function fetchPagedList<T>(
  endpoint: string,
  q: ServerListQuery,
  params: Record<string, string | undefined> = {},
): Promise<ServerPage<T>> {
  const filters = q.filterValues ?? {};
  const response = await api.get<PagedListResponse<T>>(endpoint, {
    params: {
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
    },
  });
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

/** The same list with each row completed, e.g. with an `id`; Export gets those rows too. */
export function withRows<T, R>(
  list: ServerResource<T>,
  complete: (row: T) => R,
): ServerResource<R> {
  return {
    ...list,
    items: list.items.map(complete),
    server: {
      ...list.server,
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
