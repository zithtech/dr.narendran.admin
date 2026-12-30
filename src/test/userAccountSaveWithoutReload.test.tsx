import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Users from '../pages/Users';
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

const account = (id: string, username: string) => ({
  id,
  username,
  role: 'ADMIN',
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
const meta = (total: number) => ({ total, overall: total, facets: { status: { ACTIVE: total } }, stats: {} });

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  putAnswer = (config) => {
    const { username } = JSON.parse(String(config.data)) as { username: string };
    return {
      ...account('u1', username),
      list: { row: account('u1', username), meta: meta(2) },
      onboarding: emailStatus('u1', 'NOT_SENT'),
    };
  };
  deleteAnswer = () => ({
    list: { data: [account('u2', 'second@clinic.com'), account('u3', 'third@clinic.com')], meta: meta(2) },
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
          : url === 'user-accounts'
            ? { data: [account('u1', 'first@clinic.com'), account('u2', 'second@clinic.com')], meta: meta(3) }
            : url === 'onboarding-emails/user-accounts'
              ? [emailStatus('u1', 'SENT'), emailStatus('u2', 'SENT')]
              : url === 'rbac/roles'
                ? [{ id: 'r1', name: 'ADMIN' }]
                : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const loadsOf = (line: string) => sent.filter((s) => s.line === line).length;
const listLoads = () => loadsOf('GET user-accounts');
const statusLoads = () => loadsOf('GET onboarding-emails/user-accounts');
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;
const settle = () => new Promise((r) => setTimeout(r, 150));

async function openPage() {
  renderWithProviders(<Users />);
  await waitFor(() => expect(screen.getAllByText('first@clinic.com').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
  await waitFor(() => expect(statusLoads()).toBe(1));
}

async function editUsername() {
  await openPage();
  fireEvent.click(within(rowOf('first@clinic.com')).getByRole('button', { name: 'Edit first@clinic.com' }));
  const input = await screen.findByDisplayValue('first@clinic.com');
  await waitFor(() => expect(loadsOf('GET rbac/roles')).toBe(1));
  fireEvent.change(input, { target: { value: 'renamed@clinic.com' } });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Changes' }).at(-1)!);
    await settle();
  });
  return sent.slice(before);
}

async function deleteFirst() {
  await openPage();
  fireEvent.click(within(rowOf('first@clinic.com')).getByRole('button', { name: 'Delete first@clinic.com' }));
  const dialog = await screen.findByRole('dialog', { name: /Delete/ });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await settle();
  });
  return sent.slice(before);
}

describe('User Accounts: edits and deletes are single requests', () => {
  it('an edit sends only the PUT, with the view, and shows the row and email status from its answer', async () => {
    const after = await editUsername();
    expect(after.map((s) => s.line)).toEqual(['PUT user-accounts/u1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(screen.getAllByText('renamed@clinic.com').length).toBeGreaterThan(0));
    expect(within(rowOf('renamed@clinic.com')).getByText('Not Sent')).toBeInTheDocument();
  });

  it('an edit loads the page and the statuses again when the server sends no list (an older backend)', async () => {
    putAnswer = (config) => account('u1', (JSON.parse(String(config.data)) as { username: string }).username);
    await editUsername();
    await waitFor(() => expect(listLoads()).toBe(2));
    await waitFor(() => expect(statusLoads()).toBe(2));
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    const after = await deleteFirst();
    expect(after.map((s) => s.line)).toEqual(['DELETE user-accounts/u1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1 });
    await waitFor(() => expect(screen.queryAllByText('first@clinic.com')).toHaveLength(0));
    expect(screen.getAllByText('third@clinic.com').length).toBeGreaterThan(0);
  });

  it('a delete loads the page and the statuses again when the server answers without a page', async () => {
    deleteAnswer = () => '';
    await deleteFirst();
    await waitFor(() => expect(listLoads()).toBe(2));
    await waitFor(() => expect(statusLoads()).toBe(2));
  });
});
