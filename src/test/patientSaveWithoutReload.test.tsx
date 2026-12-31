import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import type { AxiosAdapter } from 'axios';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Patients from '../pages/Patients';
import api from '../utils/api';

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

const patient = (id: string, name: string) => ({
  id,
  name,
  patient_id: `PAT-${id}`,
  status: 'ACTIVE',
  created_at: '2026-12-01T10:00:00.000Z',
});
const meta = (total: number) => ({ total, overall: total, facets: {}, stats: {} });

let sent: { line: string; params: Record<string, unknown> }[] = [];
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  deleteAnswer = () => ({
    list: { data: [patient('p2', 'Second Patient'), patient('p3', 'Third Patient')], meta: meta(2) },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'DELETE'
        ? deleteAnswer()
        : url === 'patients'
          ? { data: [patient('p1', 'First Patient'), patient('p2', 'Second Patient')], meta: meta(3) }
          : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const loadsOf = (line: string) => sent.filter((s) => s.line === line).length;
const listLoads = () => loadsOf('GET patients');
const statusLoads = () => loadsOf('GET onboarding-emails/patients');
const settle = () => new Promise((r) => setTimeout(r, 150));

async function deleteFirst() {
  render(
    <AntApp>
      <MemoryRouter>
        <Patients />
      </MemoryRouter>
    </AntApp>,
  );
  await waitFor(() => expect(screen.getAllByText('First Patient').length).toBeGreaterThan(0));
  await waitFor(() => expect(statusLoads()).toBe(1));
  const row = screen.getAllByText('First Patient')[0]!.closest('tr')!;
  fireEvent.click(within(row).getByRole('button', { name: /^Delete / }));
  const dialog = await screen.findByRole('dialog', { name: /Delete/ });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await settle();
  });
  return sent.slice(before);
}

describe('Patients: a delete is a single request (BUG-0287)', () => {
  it('sends only the DELETE, with the view, and shows the page from its answer', async () => {
    const after = await deleteFirst();
    expect(after.map((s) => s.line)).toEqual(['DELETE patients/p1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1 });
    await waitFor(() => expect(screen.queryAllByText('First Patient')).toHaveLength(0));
    expect(screen.getAllByText('Third Patient').length).toBeGreaterThan(0);
  });

  it('loads the page and the email statuses again when the answer has no page', async () => {
    deleteAnswer = () => '';
    await deleteFirst();
    await waitFor(() => expect(listLoads()).toBe(2));
    await waitFor(() => expect(statusLoads()).toBe(2));
  });
});
