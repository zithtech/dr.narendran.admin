import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { fetchPagedList } from '../hooks/usePagedResource';
import {
  type ServerListQuery,
  type ServerPage,
  useServerResource,
} from '../hooks/useServerResource';
import api from '../utils/api';

const query = (over: Partial<ServerListQuery> = {}): ServerListQuery => ({
  page: 1,
  perPage: 2,
  search: '',
  filters: {},
  from: null,
  to: null,
  sort: null,
  ...over,
});

/** Pages of a, b, c, d; `failing` makes the next requests fail. */
function list() {
  const state = { failing: false };
  const fetchPage = (q: ServerListQuery): Promise<ServerPage<string>> =>
    state.failing
      ? Promise.reject(new Error('network down'))
      : Promise.resolve({
          items: ['a', 'b', 'c', 'd'].slice((q.page - 1) * q.perPage, q.page * q.perPage),
          total: 4,
          overall: 4,
        });
  return { state, fetchPage };
}

describe('useServerResource when a request fails', () => {
  it('does not leave the rows of another page under the page that failed', async () => {
    const { state, fetchPage } = list();
    const { result } = renderHook(() => useServerResource(fetchPage, 'items'));
    act(() => result.current.server.setQuery(query()));
    await waitFor(() => expect(result.current.items).toEqual(['a', 'b']));

    state.failing = true;
    act(() => result.current.server.setQuery(query({ page: 2 })));
    await waitFor(() => expect(result.current.error).toBe('network down'));
    expect(result.current.items).toEqual([]);
    expect(result.current.server.total).toBe(0);
    // The figures over every row still hold.
    expect(result.current.server.overall).toBe(4);
  });

  it('does the same for another search', async () => {
    const { state, fetchPage } = list();
    const { result } = renderHook(() => useServerResource(fetchPage, 'items'));
    act(() => result.current.server.setQuery(query()));
    await waitFor(() => expect(result.current.items).toEqual(['a', 'b']));

    state.failing = true;
    act(() => result.current.server.setQuery(query({ search: 'zz' })));
    await waitFor(() => expect(result.current.error).toBe('network down'));
    expect(result.current.items).toEqual([]);
  });

  it('keeps the rows of the same page when its reload fails, and reports the failure', async () => {
    const { state, fetchPage } = list();
    const { result } = renderHook(() => useServerResource(fetchPage, 'items'));
    act(() => result.current.server.setQuery(query()));
    await waitFor(() => expect(result.current.items).toEqual(['a', 'b']));

    state.failing = true;
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.server.reload();
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe('network down');
    expect(result.current.items).toEqual(['a', 'b']);

    state.failing = false;
    await act(async () => {
      ok = await result.current.server.reload();
    });
    expect(ok).toBe(true);
    expect(result.current.error).toBe('');
  });
});

describe('useServerResource when a newer request replaces a reload', () => {
  /** Requests answered by hand, in any order. */
  function manual() {
    const requests: { q: ServerListQuery; resolve: () => void; reject: () => void }[] = [];
    const fetchPage = (q: ServerListQuery) =>
      new Promise<ServerPage<string>>((resolve, reject) => {
        requests.push({
          q,
          resolve: () => resolve({ items: [`page ${q.page}`], total: 4, overall: 4 }),
          reject: () => reject(new Error('network down')),
        });
      });
    return { requests, fetchPage };
  }

  /** Answers a request and lets the list take it in. */
  const answer = (respond: () => void) =>
    act(() => {
      respond();
      return Promise.resolve();
    });

  async function replacedReload() {
    const { requests, fetchPage } = manual();
    const { result } = renderHook(() => useServerResource(fetchPage, 'items'));
    act(() => result.current.server.setQuery(query()));
    await waitFor(() => expect(requests).toHaveLength(1));
    await answer(requests[0]!.resolve);
    const outcome: { ok?: boolean } = {};
    act(() => {
      void result.current.server.reload().then((ok) => {
        outcome.ok = ok;
      });
    });
    await waitFor(() => expect(requests).toHaveLength(2));
    act(() => result.current.server.setQuery(query({ page: 2 })));
    await waitFor(() => expect(requests).toHaveLength(3));
    return { requests, result, outcome };
  }

  it('does not report success when the list ends up with an error', async () => {
    const { requests, result, outcome } = await replacedReload();
    await answer(requests[1]!.reject);
    expect(outcome.ok).toBeUndefined(); // The newer request decides.
    await answer(requests[2]!.reject);
    expect(outcome.ok).toBe(false);
    expect(result.current.error).toBe('network down');
  });

  it('reports success when the newer request loads, though the reload itself failed', async () => {
    const { requests, result, outcome } = await replacedReload();
    await answer(requests[2]!.resolve);
    await answer(requests[1]!.reject);
    expect(outcome.ok).toBe(true);
    expect(result.current.items).toEqual(['page 2']);
    expect(result.current.error).toBe('');
  });

  it('reloads the page on screen from a reload held since an earlier page', async () => {
    const { fetchPage } = list();
    const { result } = renderHook(() => useServerResource(fetchPage, 'items'));
    act(() => result.current.server.setQuery(query()));
    await waitFor(() => expect(result.current.items).toEqual(['a', 'b']));
    const held = result.current.server.reload;
    act(() => result.current.server.setQuery(query({ page: 2 })));
    await waitFor(() => expect(result.current.items).toEqual(['c', 'd']));

    await act(async () => {
      await held();
    });
    expect(result.current.items).toEqual(['c', 'd']);
    expect(result.current.loading).toBe(false);
  });
});

describe('fetchPagedList', () => {
  it('says the server is outdated when it answers without paging', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [{ id: 1 }] } });
    await expect(fetchPagedList('roles', query())).rejects.toThrow(/newer version of the server/);
    get.mockRestore();
  });
});
