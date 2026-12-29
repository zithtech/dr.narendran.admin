import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ClientPortals from '../pages/ClientPortals';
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

const portal = (id: string, lab: string, email: string) => ({
  id,
  lab_id: `lab-${id}`,
  lab_name: lab,
  username: `${id}_lab`,
  email,
  role: 'Lab Admin',
  status: 'ACTIVE',
  login_url: 'https://app.example.com/client/login',
  created_at: '2026-12-01T10:00:00.000Z',
});
const meta = (total: number) => ({ total, overall: total, facets: { status: { ACTIVE: total } }, stats: {} });

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  putAnswer = (config) => {
    const { email } = JSON.parse(String(config.data)) as { email: string };
    return { ...portal('p1', 'City Diagnostics', email), list: { row: portal('p1', 'City Diagnostics', email), meta: meta(2) } };
  };
  deleteAnswer = () => ({
    list: { data: [portal('p2', 'Ah Labs', 'ah@lab.com'), portal('p3', 'Raj Lab', 'raj@lab.com')], meta: meta(2) },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT'
        ? putAnswer(config)
        : method === 'DELETE'
          ? deleteAnswer()
          : url === 'client-portals'
            ? { data: [portal('p1', 'City Diagnostics', 'city@lab.com'), portal('p2', 'Ah Labs', 'ah@lab.com')], meta: meta(3) }
            : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const listLoads = () => sent.filter((s) => s.line === 'GET client-portals').length;
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;
const settle = () => new Promise((r) => setTimeout(r, 150));

async function openPage() {
  renderWithProviders(<ClientPortals />);
  await waitFor(() => expect(screen.getAllByText('City Diagnostics').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
}

async function editEmail() {
  await openPage();
  fireEvent.click(within(rowOf('City Diagnostics')).getByRole('button', { name: 'Edit City Diagnostics' }));
  fireEvent.change(await screen.findByDisplayValue('city@lab.com'), { target: { value: 'new@lab.com' } });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await settle();
  });
  return sent.slice(before);
}

describe('Client Portals: edits and deletes are single requests', () => {
  it('an edit sends only the PUT, with the view, and shows the row from its answer', async () => {
    const after = await editEmail();
    expect(after.map((s) => s.line)).toEqual(['PUT client-portals/p1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(within(rowOf('City Diagnostics')).getByText('new@lab.com')).toBeInTheDocument());
  });

  it('an edit loads the page again when the server sends no list (an older backend)', async () => {
    putAnswer = (config) => portal('p1', 'City Diagnostics', (JSON.parse(String(config.data)) as { email: string }).email);
    await editEmail();
    await waitFor(() => expect(listLoads()).toBe(2));
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    await openPage();
    fireEvent.click(within(rowOf('City Diagnostics')).getByRole('button', { name: 'Delete City Diagnostics' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete/ });
    const before = sent.length;
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await settle();
    });
    expect(sent.slice(before).map((s) => s.line)).toEqual(['DELETE client-portals/p1']);
    await waitFor(() => expect(screen.queryAllByText('City Diagnostics')).toHaveLength(0));
    expect(screen.getAllByText('Raj Lab').length).toBeGreaterThan(0);
  });

  it('a delete loads the page again when the server answers without a page (an older backend)', async () => {
    deleteAnswer = () => '';
    await openPage();
    fireEvent.click(within(rowOf('City Diagnostics')).getByRole('button', { name: 'Delete City Diagnostics' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete/ });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await settle();
    });
    await waitFor(() => expect(listLoads()).toBe(2));
  });
});
