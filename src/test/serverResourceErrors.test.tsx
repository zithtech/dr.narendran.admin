import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  type ServerListQuery,
  type ServerPage,
  useServerResource,
} from '../hooks/useServerResource';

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
