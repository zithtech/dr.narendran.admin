import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetRecentLoads } from '../lib/recentLoads';
import StaffManagement from '../pages/StaffManagement';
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

const member = (id: string, name: string, status = 'ACTIVE') => ({
  id,
  staffCode: `STF-${id}`,
  name,
  phone: '+91 9876543210',
  email: `${id}@hospital.com`,
  address_line_1: '12 Health Colony',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600001',
  role: 'Senior Nurse',
  hospitalId: 'h1',
  hospitalName: 'Narendran Hospital',
  branchId: 'b1',
  branchName: 'Chennai',
  workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  joiningDate: '2025-01-15',
  status,
  documents: [],
  created_at: '2025-01-15T09:00:00.000Z',
  createdAt: '2025-01-15T09:00:00.000Z',
  updatedAt: '2025-01-15T09:00:00.000Z',
});
const meta = (total: number) => ({ total, overall: total, facets: { status: { ACTIVE: total } }, stats: {} });

let sent: { line: string; params: Record<string, unknown> }[] = [];
let writeAnswer: (config: InternalAxiosRequestConfig) => unknown;
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  forgetRecentLoads();
  writeAnswer = (config) => {
    const body = JSON.parse(String(config.data)) as { name?: string; status?: string };
    const row = member('s1', body.name ?? 'Mary Joseph', body.status ?? 'ACTIVE');
    return { status: 'success', data: row, list: { row, meta: meta(2) } };
  };
  deleteAnswer = () => ({
    status: 'success',
    message: 'Staff member deleted successfully.',
    list: { data: [member('s2', 'Rajesh Kumar'), member('s3', 'Anita Rao')], meta: meta(2) },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT' || method === 'PATCH'
        ? writeAnswer(config)
        : method === 'DELETE'
          ? deleteAnswer()
          : url === 'staff'
            ? { data: [member('s1', 'Mary Joseph'), member('s2', 'Rajesh Kumar')], meta: meta(3) }
            : url === 'shifts/users'
              ? { status: 'success', data: { users: [] } }
              : url === 'hospitals'
                ? [{ id: 'h1', name: 'Narendran Hospital' }]
                : url === 'branches'
                  ? [{ id: 'b1', name: 'Chennai', hospital_id: 'h1', hospitalId: 'h1' }]
                  : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const loadsOf = (line: string) => sent.filter((s) => s.line === line).length;
const listLoads = () => loadsOf('GET staff');
const shiftLoads = () => loadsOf('GET shifts/users');
const settle = () => new Promise((r) => setTimeout(r, 150));

async function openPage() {
  renderWithProviders(<StaffManagement />);
  await waitFor(() => expect(screen.getAllByText('Mary Joseph').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
  await waitFor(() => expect(shiftLoads()).toBe(1));
}

async function chooseFromMenu(item: string) {
  fireEvent.click(screen.getAllByRole('button', { name: /Actions for Mary Joseph/i })[0]!);
  fireEvent.click(await screen.findByText(item));
}

async function act150(run: () => void) {
  const before = sent.length;
  await act(async () => {
    run();
    await settle();
  });
  return sent.slice(before);
}

async function editName() {
  await openPage();
  await chooseFromMenu('Edit Staff Profile');
  const input = await screen.findByDisplayValue('Mary Joseph');
  await waitFor(() => expect(loadsOf('GET branches')).toBe(1));
  fireEvent.change(input, { target: { value: 'Mary Thomas' } });
  return act150(() => fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })));
}

async function deleteFromMenu() {
  await openPage();
  await chooseFromMenu('Delete Staff Member');
  return act150(() => fireEvent.click(screen.getByRole('button', { name: 'Delete Staff Member' })));
}

describe('Staff Management: edits and deletes are single requests', () => {
  it('an edit sends only the PUT, with the view, and shows the row from its answer', async () => {
    const after = await editName();
    expect(after.map((s) => s.line)).toEqual(['PUT staff/s1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(screen.getAllByText('Mary Thomas').length).toBeGreaterThan(0));
  });

  it('an edit loads the page again when the server sends no list (an older backend)', async () => {
    writeAnswer = (config) => ({
      status: 'success',
      data: member('s1', (JSON.parse(String(config.data)) as { name: string }).name),
    });
    await editName();
    await waitFor(() => expect(listLoads()).toBe(2));
  });

  it('reopening the form reuses the hospitals and branches', async () => {
    await openPage();
    await chooseFromMenu('Edit Staff Profile');
    await waitFor(() => expect(loadsOf('GET branches')).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await chooseFromMenu('Edit Staff Profile');
    await screen.findByDisplayValue('Mary Joseph');
    await settle();
    expect(loadsOf('GET hospitals')).toBe(1);
    expect(loadsOf('GET branches')).toBe(1);
  });

  it('deactivating from the menu sends only the PATCH', async () => {
    await openPage();
    fireEvent.click(screen.getAllByRole('button', { name: /Actions for Mary Joseph/i })[0]!);
    const after = await act150(() => fireEvent.click(screen.getByText('Deactivate Profile')));
    expect(after.map((s) => s.line)).toEqual(['PATCH staff/s1/status']);
    await waitFor(() =>
      expect(within(screen.getAllByText('Mary Joseph')[0]!.closest('tr')!).getByText('Inactive')).toBeInTheDocument(),
    );
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    const after = await deleteFromMenu();
    expect(after.map((s) => s.line)).toEqual(['DELETE staff/s1']);
    await waitFor(() => expect(screen.queryAllByText('Mary Joseph')).toHaveLength(0));
    expect(screen.getAllByText('Anita Rao').length).toBeGreaterThan(0);
  });

  it('a delete loads the page again when the server answers without a page (an older backend)', async () => {
    deleteAnswer = () => ({ status: 'success', message: 'Staff member deleted successfully.' });
    await deleteFromMenu();
    await waitFor(() => expect(listLoads()).toBe(2));
  });
});
