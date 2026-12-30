import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  type FacetCounts,
  type ServerListQuery,
  type ServerPage,
  type ServerResource,
  useServerResource,
} from './useServerResource';

/** One figure per key; null when that figure could not be loaded. */
export type Counts<K extends string> = Record<K, number | null>;

/**
 * Runs one small count request per key, two at a time to stay light on the server.
 * For list APIs that only report the total of a query and have no summary endpoint.
 */
export async function loadCounts<K extends string>(
  requests: Record<K, () => Promise<number>>,
): Promise<Counts<K>> {
  const queue = Object.entries(requests) as [K, () => Promise<number>][];
  const counts = Object.fromEntries(queue.map(([key]) => [key, null])) as Counts<K>;
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [key, request] = next;
      try {
        counts[key] = await request();
      } catch {
        // Stays null and shows as "—"; the list reports its own errors.
      }
    }
  };
  await Promise.all([worker(), worker()]);
  return counts;
}

/**
 * A server-paged list plus the counts behind its summary cards and filters. The counts follow
 * the first page and are reloaded by `refresh`, not when turning pages or filtering.
 * Pass stable functions (defined outside the component).
 */
export function useCountedServerResource<T, C extends Counts<'total'>>(
  fetchPage: (query: ServerListQuery) => Promise<ServerPage<T>>,
  errorLabel: string,
  fetchCounts: (now: Date) => Promise<C>,
  facetCountsOf: (counts: C) => FacetCounts,
): { resource: ServerResource<T>; counts: C | null; showCounts: (counts: C) => void } {
  const list = useServerResource<T>(fetchPage, errorLabel);
  const [counts, setCounts] = useState<C | null>(null);

  const refreshCounts = useCallback(() => fetchCounts(new Date()).then(setCounts), [fetchCounts]);
  const listLoaded = list.syncedAt !== null;
  useEffect(() => {
    if (listLoaded) void refreshCounts();
  }, [listLoaded, refreshCounts]);

  const { refresh: refreshList, server } = list;
  const refresh = useCallback(async () => {
    await Promise.all([refreshList(), refreshCounts()]);
  }, [refreshList, refreshCounts]);

  const resource = useMemo(
    () => ({
      ...list,
      refresh,
      server: {
        ...server,
        overall: counts?.total ?? server.overall,
        facetCounts: counts && facetCountsOf(counts),
      },
    }),
    [list, refresh, server, counts, facetCountsOf],
  );
  // Figures that came with a save, in place of loading them again.
  return { resource, counts, showCounts: setCounts };
}
