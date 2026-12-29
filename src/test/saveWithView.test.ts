import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { deleteWithView, saveWithView } from '../hooks/usePagedResource';
import { type ServerListQuery, type ServerPage, useServerResource } from '../hooks/useServerResource';

interface Row {
  id: string;
  name: string;
}
const query = (page: number): ServerListQuery => ({
  page,
  perPage: 25,
  search: '',
  filters: {},
  from: null,
  to: null,
  sort: null,
});
const page = (rows: Row[]): ServerPage<Row> => ({ items: rows, total: 30, overall: 30, stats: { n: 1 } });
const change = (row: Row | null) => ({
  data: { list: { row, meta: { total: 29, overall: 30, facets: {}, stats: { n: 2 } } } },
});

async function listOnPage1() {
  const fetchPage = vi.fn((q: ServerListQuery) =>
    Promise.resolve(page([{ id: `p${q.page}-a`, name: 'A' }, { id: `p${q.page}-b`, name: 'B' }])),
  );
  const hook = renderHook(() => useServerResource<Row>(fetchPage, 'rows'));
  act(() => hook.result.current.server.setQuery(query(1)));
  await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
  return { hook, fetchPage };
}

describe('saveWithView', () => {
  it('sends the view with the save, and puts the answer on screen without loading', async () => {
    const { hook, fetchPage } = await listOnPage1();
    const send = vi.fn(() => Promise.resolve(change({ id: 'p1-a', name: 'A changed' })));

    await act(() => saveWithView(hook.result.current, 'p1-a', send));

    expect(send).toHaveBeenCalledWith(expect.objectContaining({ paged: 'true', page: 1, limit: 25 }));
    expect(hook.result.current.items.map((r) => r.name)).toEqual(['A changed', 'B']);
    expect(hook.result.current.server.stats).toEqual({ n: 2 });
    expect(hook.result.current.server.total).toBe(29);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('loads the page instead when the user moved to another page meanwhile', async () => {
    const { hook, fetchPage } = await listOnPage1();
    let answer!: (v: ReturnType<typeof change>) => void;
    const saving = saveWithView(
      hook.result.current,
      'p1-a',
      () => new Promise<ReturnType<typeof change>>((r) => (answer = r)),
    );
    act(() => hook.result.current.server.setQuery(query(2)));
    await waitFor(() => expect(hook.result.current.items[0]?.id).toBe('p2-a'));

    await act(async () => {
      answer(change({ id: 'p1-a', name: 'A changed' }));
      await saving;
    });
    // Page 2 stays as loaded, then is loaded once more for the change.
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(3));
    expect(hook.result.current.items.map((r) => r.name)).toEqual(['A', 'B']);
  });

  it('changes nothing when the save fails', async () => {
    const { hook, fetchPage } = await listOnPage1();
    await expect(
      saveWithView(hook.result.current, 'p1-a', () => Promise.reject(new Error('refused'))),
    ).rejects.toThrow('refused');
    expect(hook.result.current.items.map((r) => r.name)).toEqual(['A', 'B']);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});

const pageAfterDelete = {
  data: {
    message: 'Deleted',
    list: {
      data: [{ id: 'p1-b', name: 'B' }, { id: 'p2-a', name: 'Moved up' }],
      meta: { total: 29, overall: 29, facets: {}, stats: { n: 3 } },
    },
  },
};

describe('deleteWithView', () => {
  it('sends the view with the delete, and shows the page from its answer without loading', async () => {
    const { hook, fetchPage } = await listOnPage1();
    const send = vi.fn(() => Promise.resolve(pageAfterDelete));

    const result = await act(() => deleteWithView(hook.result.current, send));

    expect(send).toHaveBeenCalledWith(expect.objectContaining({ paged: 'true', page: 1, limit: 25 }));
    expect(result.listUpdated).toBe(true);
    expect(result.data.message).toBe('Deleted');
    expect(hook.result.current.items.map((r) => r.name)).toEqual(['B', 'Moved up']);
    expect(hook.result.current.server.total).toBe(29);
    expect(hook.result.current.server.stats).toEqual({ n: 3 });
    // Data loaded next to the list sees it as a reload.
    expect(hook.result.current.server.refreshes).toBe(1);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('says the list is not updated when the user moved to another page meanwhile', async () => {
    const { hook } = await listOnPage1();
    let answer!: (v: typeof pageAfterDelete) => void;
    const deleting = deleteWithView(
      hook.result.current,
      () => new Promise<typeof pageAfterDelete>((r) => (answer = r)),
    );
    act(() => hook.result.current.server.setQuery(query(2)));
    await waitFor(() => expect(hook.result.current.items[0]?.id).toBe('p2-a'));

    let result!: Awaited<typeof deleting>;
    await act(async () => {
      answer(pageAfterDelete);
      result = await deleting;
    });
    expect(result.listUpdated).toBe(false);
    expect(hook.result.current.items.map((r) => r.id)).toEqual(['p2-a', 'p2-b']);
  });

  it('says the list is not updated when the answer has no page', async () => {
    const { hook } = await listOnPage1();
    const result = await act(() =>
      deleteWithView(hook.result.current, () => Promise.resolve({ data: { message: 'Deleted' } })),
    );
    expect(result.listUpdated).toBe(false);
    expect(hook.result.current.items.map((r) => r.id)).toEqual(['p1-a', 'p1-b']);
  });
});
