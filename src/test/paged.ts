import type { AxiosRequestConfig } from 'axios';

import type { ListFigures } from '../hooks/useServerResource';

type Row = object;
type Params = Record<string, unknown>;

interface PagedOptions {
  /** Filter id -> its value in a row. `status` and `added` are always there. */
  facets?: Record<string, (row: any) => string | null | undefined>;
  stats?: Record<string, number>;
  texts?: Record<string, string>;
  tabs?: Record<string, (row: any) => boolean>;
}

/** The rows of a full-list answer, whatever it wraps them in. */
function rowsOf(data: any): Row[] {
  if (Array.isArray(data)) return data as Row[];
  for (const key of ['data', 'medicines', 'items', 'users', 'articles']) {
    if (data?.[key]) return rowsOf(data[key]);
  }
  return [];
}

const count = (values: (string | null | undefined)[]) => {
  const counts: Record<string, number> = {};
  for (const v of values) if (v) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
};

/** What `GET <list>?paged=true` answers for these rows: one page and figures over all rows. */
export function pagedAnswer(all: Row[], params: Params, options: PagedOptions = {}) {
  const facets: Required<PagedOptions>['facets'] = {
    status: (r: { status?: string }) => r.status,
    added: (r: { created_at?: string }) => r.created_at?.slice(0, 7),
    ...options.facets,
  };
  const tabs = options.tabs ?? {};
  const chosen = JSON.parse((params.filters as string | undefined) ?? '{}') as Record<
    string,
    string[]
  >;
  const search = ((params.search as string | undefined) ?? '').toLowerCase();
  const matching = all.filter(
    (row) =>
      (!params.id || (row as { id?: string }).id === params.id) &&
      (!params.tab || tabs[params.tab as string]?.(row) === true) &&
      Object.entries(chosen).every(([id, values]) => values.includes(facets[id]?.(row) ?? '')) &&
      JSON.stringify(Object.values(row)).toLowerCase().includes(search),
  );
  const limit = Number(params.limit ?? 25);
  const page = Number(params.page ?? 1);
  return {
    data: matching.slice((page - 1) * limit, page * limit),
    meta: {
      total: matching.length,
      overall: all.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(matching.length / limit)),
      facets: {
        ...Object.fromEntries(Object.entries(facets).map(([id, of]) => [id, count(all.map(of))])),
        tab: Object.fromEntries(
          Object.entries(tabs).map(([id, belongs]) => [id, all.filter(belongs).length]),
        ),
      },
      stats: options.stats ?? {},
      ...(options.texts && { texts: options.texts }),
    },
  };
}

/** A mocked `api.get` that answers with whole lists, also asked for pages of them. */
export const withPaging =
  (
    get: (url: string, config?: AxiosRequestConfig<unknown>) => Promise<{ data: unknown }>,
    options: Record<string, PagedOptions> = {},
  ) =>
  async (url: string, config?: AxiosRequestConfig<unknown>) => {
    const answer = await get(url, config);
    const params = config?.params as Params | undefined;
    if (params?.paged !== 'true') return answer;
    return { data: pagedAnswer(rowsOf(answer.data), params, options[url]) };
  };

/** Figures as a list resource holds them, for the functions behind the summary cards. */
export const figures = (
  overall: number,
  facetCounts: ListFigures['facetCounts'] = {},
  stats: ListFigures['stats'] = {},
): ListFigures => ({ overall, facetCounts, stats });
