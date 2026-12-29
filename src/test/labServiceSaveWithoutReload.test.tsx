import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LabServices from '../pages/LabServices';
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

const service = (id: string, name: string, price: number) => ({
  id,
  name,
  service_code: `CODE-${id}`,
  category: 'Hematology',
  service_category: 'Hematology',
  sample_type: 'Serum',
  price,
  service_price: price,
  status: 'ACTIVE',
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
});
const meta = (missing: number) => ({
  total: 2,
  overall: 2,
  facets: { status: { ACTIVE: 2 } },
  stats: { categories: 1, sampleTypes: 1, averagePrice: 300, highestPrice: 500, missing },
});

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
/** What a DELETE answers; by default the message with the page as it is now. */
let deleteAnswer: (config: InternalAxiosRequestConfig) => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  putAnswer = () => ({
    ...service('s1', 'Blood Sugar', 200),
    list: { row: service('s1', 'Blood Sugar', 200), meta: meta(4) },
  });
  deleteAnswer = () => ({
    message: 'Lab service deleted successfully',
    list: {
      data: [service('s2', 'Lipid Profile', 500), service('s3', 'Thyroid Panel', 300)],
      meta: { ...meta(2), total: 2, overall: 2 },
    },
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
          ? deleteAnswer(config)
          : url === 'lab-services'
          ? { data: [service('s1', 'Blood Sugar', 100), service('s2', 'Lipid Profile', 500)], meta: meta(9) }
          : {};
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const listLoads = () => sent.filter((s) => s.line === 'GET lab-services').length;
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;
const missingStat = () =>
  screen.getAllByText('Missing details')[0]!.closest('li')!;

async function editBloodSugar() {
  renderWithProviders(<LabServices />);
  await waitFor(() => expect(screen.getAllByText('Blood Sugar').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
  fireEvent.click(within(rowOf('Blood Sugar')).getByRole('button', { name: /Edit Blood Sugar/i }));
  const price = await screen.findByDisplayValue('100');
  fireEvent.change(price, { target: { value: '200' } });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    await new Promise((r) => setTimeout(r, 150));
  });
  return sent.slice(before);
}

describe('Lab Services: an edit shows without loading the page again', () => {
  it('sends only the PUT, with the view, and shows the row and figures from its answer', async () => {
    const after = await editBloodSugar();

    expect(after.map((s) => s.line)).toEqual(['PUT lab-services/s1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(within(rowOf('Blood Sugar')).getByText('₹200.00')).toBeInTheDocument());
    expect(missingStat()).toHaveTextContent('4');
    expect(within(rowOf('Lipid Profile')).getByText('₹500.00')).toBeInTheDocument();
  });

  it('takes the row out when the edit moved it out of the view', async () => {
    putAnswer = () => ({ ...service('s1', 'Blood Sugar', 200), list: { row: null, meta: { ...meta(9), total: 1 } } });
    await editBloodSugar();
    await waitFor(() => expect(screen.queryAllByText('Blood Sugar')).toHaveLength(0));
    expect(listLoads()).toBe(1);
  });

  it('loads the page again when the server sends no list (an older backend)', async () => {
    putAnswer = () => service('s1', 'Blood Sugar', 200);
    await editBloodSugar();
    await waitFor(() => expect(listLoads()).toBe(2));
  });
});

async function openPage() {
  renderWithProviders(<LabServices />);
  await waitFor(() => expect(screen.getAllByText('Blood Sugar').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
}

async function confirmDelete(open: () => void) {
  open();
  const dialog = await screen.findByRole('dialog', { name: /Delete/ });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await new Promise((r) => setTimeout(r, 150));
  });
  return sent.slice(before);
}

describe('Lab Services: a delete is a single request', () => {
  it('sends only the DELETE, with the view, and shows the page from its answer', async () => {
    await openPage();
    const after = await confirmDelete(() =>
      fireEvent.click(within(rowOf('Blood Sugar')).getByRole('button', { name: 'Delete Blood Sugar' })),
    );

    expect(after.map((s) => s.line)).toEqual(['DELETE lab-services/s1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(screen.queryAllByText('Blood Sugar')).toHaveLength(0));
    // The row that moved up from the next page.
    expect(screen.getAllByText('Thyroid Panel').length).toBeGreaterThan(0);
    expect(missingStat()).toHaveTextContent('2');
    expect(await screen.findByText('Lab service deleted successfully')).toBeInTheDocument();
  });

  it('loads the page again when the server sends no page (an older backend)', async () => {
    deleteAnswer = () => ({ message: 'Lab service deleted successfully' });
    await openPage();
    await confirmDelete(() =>
      fireEvent.click(within(rowOf('Blood Sugar')).getByRole('button', { name: 'Delete Blood Sugar' })),
    );
    await waitFor(() => expect(listLoads()).toBe(2));
  });

  it('loads the page once after deleting several at a time', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all on this page' }));
    const after = await confirmDelete(() =>
      fireEvent.click(screen.getByRole('button', { name: /^Delete$/ })),
    );
    expect(after.filter((s) => s.line.startsWith('DELETE')).length).toBe(2);
    await waitFor(() => expect(listLoads()).toBe(2));
  });
});
