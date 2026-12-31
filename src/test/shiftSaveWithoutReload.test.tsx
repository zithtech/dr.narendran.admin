import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ShiftManagementPage from '../pages/shifts/ShiftManagementPage';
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

const shift = (id: string, name: string, over: object = {}) => ({
  id,
  name,
  code: id.toUpperCase(),
  shift_type: 'REGULAR',
  start_time: '09:00:00',
  end_time: '17:00:00',
  break_minutes: 0,
  grace_period_minutes: 15,
  color_code: '#0f766e',
  is_active: true,
  created_at: '2026-12-01T10:00:00.000Z',
  working_minutes: 480,
  active_assignments: 0,
  ...over,
});
const meta = (total: number) => ({ total, overall: total, facets: { status: { ACTIVE: total } }, stats: {} });
const shiftMeta = (roles: string[]) => ({
  roles,
  departments: [],
  branches: [],
  categories: ['REGULAR'],
  assignmentTypes: [],
  today: '2026-12-28',
});

let sent: { line: string; params: Record<string, unknown> }[] = [];
let writeAnswer: (config: InternalAxiosRequestConfig) => unknown;
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  writeAnswer = (config) => {
    const body = JSON.parse(String(config.data)) as { name?: string; isActive?: boolean };
    const row = shift('gen', body.name ?? 'General Shift', { is_active: body.isActive ?? true });
    return { status: 'success', data: row, list: { row, meta: meta(2) }, shiftMeta: shiftMeta(['NURSE']) };
  };
  deleteAnswer = () => ({
    status: 'success',
    list: { data: [shift('eve', 'Evening Shift'), shift('ngt', 'Night Shift')], meta: meta(2) },
    shiftMeta: shiftMeta([]),
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    const params = (config.params ?? {}) as Record<string, unknown>;
    sent.push({ line: `${method} ${url}${url === 'shifts' && method === 'GET' && params.paged ? ' (page)' : ''}`, params });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT' || method === 'PATCH'
        ? writeAnswer(config)
        : method === 'DELETE'
          ? deleteAnswer()
          : url === 'shifts' && params.paged
            ? { data: [shift('gen', 'General Shift'), shift('eve', 'Evening Shift')], meta: meta(3) }
            : url === 'shifts'
              ? { status: 'success', data: [shift('gen', 'General Shift'), shift('eve', 'Evening Shift')] }
              : url === 'shifts/meta'
                ? { status: 'success', data: shiftMeta([]) }
                : url === 'shifts/users'
                  ? { status: 'success', data: { users: [] } }
                  : { status: 'success', data: [] };
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const settle = () => new Promise((r) => setTimeout(r, 150));
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;

async function openPage() {
  renderWithProviders(<ShiftManagementPage />);
  await waitFor(() => expect(screen.getAllByText('General Shift').length).toBeGreaterThan(0));
  await waitFor(() => expect(sent.filter((s) => s.line === 'GET shifts/meta')).toHaveLength(1));
  await settle();
}

async function whileDoing(run: () => void) {
  const before = sent.length;
  await act(async () => {
    run();
    await settle();
  });
  return sent.slice(before).map((s) => s.line);
}

async function deleteGeneral() {
  await openPage();
  fireEvent.click(within(rowOf('General Shift')).getByRole('button', { name: 'Delete General Shift' }));
  const dialog = await screen.findByRole('dialog', { name: /Delete/ });
  return whileDoing(() => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' })));
}

describe('Shift Management: edits and deletes are single requests', () => {
  it('an edit sends only the PUT, and shows the row from its answer', async () => {
    await openPage();
    fireEvent.click(within(rowOf('General Shift')).getByRole('button', { name: 'Edit General Shift' }));
    fireEvent.change(await screen.findByDisplayValue('General Shift'), { target: { value: 'General Day Shift' } });
    const after = await whileDoing(() => fireEvent.click(screen.getByRole('button', { name: 'Save shift' })));
    expect(after).toEqual(['PUT shifts/gen']);
    expect(sent.find((s) => s.line === 'PUT shifts/gen')!.params).toMatchObject({ paged: 'true', page: 1 });
    await waitFor(() => expect(screen.getAllByText('General Day Shift').length).toBeGreaterThan(0));
  });

  it('switching a shift off sends only the PATCH', async () => {
    await openPage();
    const after = await whileDoing(() =>
      fireEvent.click(screen.getByRole('switch', { name: 'Deactivate General Shift' })),
    );
    expect(after).toEqual(['PATCH shifts/gen/status']);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Activate General Shift' })).toBeInTheDocument());
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    const after = await deleteGeneral();
    expect(after).toEqual(['DELETE shifts/gen']);
    await waitFor(() => expect(screen.queryAllByText('General Shift')).toHaveLength(0));
    expect(screen.getAllByText('Night Shift').length).toBeGreaterThan(0);
  });

  it('a delete loads the page and the meta again when the server answers without them', async () => {
    deleteAnswer = () => ({ status: 'success' });
    const after = await deleteGeneral();
    expect(after).toEqual(expect.arrayContaining(['DELETE shifts/gen', 'GET shifts (page)', 'GET shifts/meta']));
  });

  it('after a change the full shift list loads once, when the Assign drawer opens', async () => {
    await openPage();
    const fullLoads = () => sent.filter((s) => s.line === 'GET shifts').length;
    expect(fullLoads()).toBe(1);
    await whileDoing(() => fireEvent.click(screen.getByRole('switch', { name: 'Deactivate General Shift' })));
    expect(fullLoads()).toBe(1);
    await whileDoing(() => fireEvent.click(screen.getByRole('button', { name: /Assign shift/ })));
    expect(fullLoads()).toBe(2);
  });
});
