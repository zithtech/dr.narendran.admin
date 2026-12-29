import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetRecentLoads } from '../lib/recentLoads';
import Labs from '../pages/Labs';
import LinkedMedicals from '../pages/LinkedMedicals';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../context/PermissionContext', async (actual) => ({
  ...(await actual<object>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canRead: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
    roleName: 'SUPER_ADMIN',
  }),
}));

const record = (id: string, name: string) => ({
  id,
  name,
  phone: '9876543210',
  email: `${id}@example.com`,
  city: 'Chennai',
  status: 'ACTIVE',
  services: [],
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
});
const meta = (total: number) => ({ total, overall: total, facets: { status: { ACTIVE: total } }, stats: {} });

/** Every request, as "METHOD url", with its query parameters. */
let sent: { line: string; params: Record<string, unknown> }[] = [];
const original = api.defaults.adapter!;

const pages: { name: string; endpoint: string; page: () => ReactElement }[] = [
  { name: 'Linked Labs', endpoint: 'labs', page: () => <Labs /> },
  { name: 'Linked Medicals', endpoint: 'linked-medicals', page: () => <LinkedMedicals /> },
];

function serve(endpoint: string) {
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const body = JSON.parse(String(config.data ?? '{}')) as { name?: string };
    const data =
      method === 'PUT'
        ? {
            ...record('a1', body.name ?? 'Alpha'),
            list: { row: record('a1', body.name ?? 'Alpha'), meta: meta(2) },
          }
        : method === 'DELETE'
          ? {
              status: 'success',
              message: 'Deleted successfully',
              id: 'a1',
              list: { data: [record('b2', 'Bravo'), record('c3', 'Charlie')], meta: meta(2) },
            }
          : url === endpoint
            ? { data: [record('a1', 'Alpha'), record('b2', 'Bravo')], meta: meta(3) }
            : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
}

beforeEach(() => {
  sent = [];
  localStorage.clear();
  forgetRecentLoads();
});
afterEach(() => {
  api.defaults.adapter = original;
});

const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;
const settle = () => new Promise((r) => setTimeout(r, 150));

describe.each(pages)('$name: edits and deletes are single requests', ({ endpoint, page }) => {
  const listLoads = () => sent.filter((s) => s.line === `GET ${endpoint}`).length;

  async function openPage() {
    serve(endpoint);
    renderWithProviders(page());
    await waitFor(() => expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0));
    await waitFor(() => expect(listLoads()).toBe(1));
  }

  it('an edit sends only the PUT, with the view, and shows the row from its answer', async () => {
    await openPage();
    fireEvent.click(within(rowOf('Alpha')).getByRole('button', { name: 'Edit Alpha' }));
    fireEvent.change(await screen.findByDisplayValue('Alpha'), { target: { value: 'Alpha Renamed' } });
    const before = sent.length;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
      await settle();
    });

    const after = sent.slice(before);
    expect(after.map((s) => s.line)).toEqual([`PUT ${endpoint}/a1`]);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(screen.getAllByText('Alpha Renamed').length).toBeGreaterThan(0));
    expect(screen.getAllByText('Bravo').length).toBeGreaterThan(0);
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    await openPage();
    fireEvent.click(within(rowOf('Alpha')).getByRole('button', { name: 'Delete Alpha' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete/ });
    const before = sent.length;
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await settle();
    });

    expect(sent.slice(before).map((s) => s.line)).toEqual([`DELETE ${endpoint}/a1`]);
    await waitFor(() => expect(screen.queryAllByText('Alpha')).toHaveLength(0));
    // The row that moved up from the next page.
    expect(screen.getAllByText('Charlie').length).toBeGreaterThan(0);
  });
});

describe('Linked Labs: the edit form', () => {
  it('loads the services to pick from once across reopening', async () => {
    serve('labs');
    renderWithProviders(<Labs />);
    await waitFor(() => expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0));
    for (const name of ['Alpha', 'Bravo']) {
      fireEvent.click(within(rowOf(name)).getByRole('button', { name: `Edit ${name}` }));
      await screen.findByDisplayValue(name);
      await settle();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await settle();
    }
    expect(sent.filter((s) => s.line === 'GET lab-services')).toHaveLength(1);
  });
});
