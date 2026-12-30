import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Doctors from '../pages/Doctors';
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

const doctor = (id: string, name: string) => ({
  id,
  name,
  doctor_code: `DOC-${id}`,
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  status: 'ACTIVE',
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
});
const emailStatus = (entityId: string, status: string) => ({
  entityId,
  status,
  detail: null,
  failureReason: null,
  recipientEmail: null,
  attempts: 0,
  lastAttemptAt: null,
  sentAt: null,
  nextRetryAt: null,
  canSend: status === 'NOT_SENT',
});
const meta = (total: number) => ({ total, overall: total, facets: {}, stats: {} });

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  putAnswer = (config) => {
    const { name } = JSON.parse(String(config.data)) as { name: string };
    return {
      status: 'success',
      data: doctor('d1', name),
      list: { row: doctor('d1', name), meta: meta(2) },
      onboarding: emailStatus('d1', 'NOT_SENT'),
    };
  };
  deleteAnswer = () => ({
    list: { data: [doctor('d2', 'Second Doctor'), doctor('d3', 'Third Doctor')], meta: meta(2) },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    const params = (config.params ?? {}) as Record<string, unknown>;
    sent.push({ line: `${method} ${url}`, params });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT'
        ? putAnswer(config)
        : method === 'DELETE'
          ? deleteAnswer()
          : url === 'doctors' && params.paged === 'true'
            ? { data: [doctor('d1', 'First Doctor'), doctor('d2', 'Second Doctor')], meta: meta(3) }
            : url === 'onboarding-emails/doctors'
              ? [emailStatus('d1', 'SENT'), emailStatus('d2', 'SENT')]
              : url === 'hospitals'
                ? [{ id: 'h1', name: 'City Hospital', status: 'ACTIVE' }]
                : url === 'doctors/linkable-accounts'
                  ? { data: { accounts: [], total_active: 0 } }
                  : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const loadsOf = (line: string) => sent.filter((s) => s.line === line).length;
const listLoads = () =>
  sent.filter((s) => s.line === 'GET doctors' && s.params.paged === 'true').length;
const statusLoads = () => loadsOf('GET onboarding-emails/doctors');
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;
const settle = () => new Promise((r) => setTimeout(r, 150));

async function openPage() {
  render(
    <AntApp>
      <MemoryRouter>
        <Doctors />
      </MemoryRouter>
    </AntApp>,
  );
  await waitFor(() => expect(screen.getAllByText('First Doctor').length).toBeGreaterThan(0));
  await waitFor(() => expect(statusLoads()).toBe(1));
}

async function rename() {
  await openPage();
  fireEvent.click(within(rowOf('First Doctor')).getByRole('button', { name: 'Edit First Doctor' }));
  const input = await screen.findByDisplayValue('First Doctor');
  await waitFor(() => expect(loadsOf('GET doctors/linkable-accounts')).toBe(1));
  fireEvent.change(input, { target: { value: 'Renamed Doctor' } });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /Save Changes/ }).at(-1)!);
    await settle();
  });
  return sent.slice(before);
}

async function deleteFirst() {
  await openPage();
  fireEvent.click(within(rowOf('First Doctor')).getByRole('button', { name: 'Delete First Doctor' }));
  const dialog = await screen.findByRole('dialog', { name: /Delete/ });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await settle();
  });
  return sent.slice(before);
}

describe('Doctors: edits and deletes are single requests (BUG-0285)', () => {
  it('an edit sends only the PUT, with the view, and shows the row from its answer', async () => {
    const after = await rename();
    expect(after.map((s) => s.line)).toEqual(['PUT doctors/d1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1 });
    await waitFor(() => expect(screen.getAllByText('Renamed Doctor').length).toBeGreaterThan(0));
  });

  it('an edit loads the page and the statuses again when the answer has no list', async () => {
    putAnswer = (config) => ({
      status: 'success',
      data: doctor('d1', (JSON.parse(String(config.data)) as { name: string }).name),
    });
    await rename();
    await waitFor(() => expect(listLoads()).toBe(2));
    await waitFor(() => expect(statusLoads()).toBe(2));
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    const after = await deleteFirst();
    expect(after.map((s) => s.line)).toEqual(['DELETE doctors/d1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1 });
    await waitFor(() => expect(screen.queryAllByText('First Doctor')).toHaveLength(0));
    expect(screen.getAllByText('Third Doctor').length).toBeGreaterThan(0);
  });

  it('a delete loads the page and the statuses again when the answer has no page', async () => {
    deleteAnswer = () => '';
    await deleteFirst();
    await waitFor(() => expect(listLoads()).toBe(2));
    await waitFor(() => expect(statusLoads()).toBe(2));
  });
});
