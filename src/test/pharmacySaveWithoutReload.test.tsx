import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Pharmacy from '../pages/Pharmacy';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../context/PermissionContext', async (actual) => ({
  ...(await actual<object>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
    roleName: 'SUPER_ADMIN',
  }),
}));

const medicine = (id: string, name: string, status: 'Active' | 'Inactive') => ({
  id,
  medicine_name: name,
  medicine_code: `MED-${id}`,
  status,
  prescription_required: false,
  therapeutic_category: 'Analgesics',
  variants: [{ id: `${id}-v`, dosage_form: 'Tablet', strength: '500', strength_unit: 'mg' }],
  created_at: '2026-12-01T00:00:00Z',
});

const meta = (active: number, prescription: number) => ({
  total: 2,
  overall: 2,
  facets: { status: { Active: active, Inactive: 2 - active } },
  stats: { active, prescription, variants: 2, categories: 1, withoutVariants: 0 },
});

/** Every request, as "METHOD url", with its query parameters. */
let sent: { line: string; params: Record<string, unknown> }[] = [];
/** What the PUT answers; by default the medicine with the table's row and figures. */
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  putAnswer = () => ({
    ...medicine('m1', 'Paracetamol', 'Inactive'),
    list: { row: medicine('m1', 'Paracetamol', 'Inactive'), meta: meta(1, 9) },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT'
        ? putAnswer(config)
        : url === 'medicines'
          ? {
              data: [medicine('m1', 'Paracetamol', 'Active'), medicine('m2', 'Ibuprofen', 'Active')],
              meta: meta(2, 7),
            }
          : {};
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const lines = () => sent.map((s) => s.line);
const listLoads = () => lines().filter((l) => l === 'GET medicines').length;
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;

async function openPage() {
  renderWithProviders(<Pharmacy />);
  await waitFor(() => expect(screen.getAllByText('Paracetamol').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
}

async function deactivateParacetamol() {
  const before = sent.length;
  await act(async () => {
    fireEvent.click(within(rowOf('Paracetamol')).getByRole('button', { name: 'Deactivate Paracetamol' }));
    await new Promise((r) => setTimeout(r, 150));
  });
  return sent.slice(before);
}

describe('Pharmacy: a status change shows without loading the page again', () => {
  it('sends only the PUT, with the view, and shows the row and figures from its answer', async () => {
    await openPage();
    const after = await deactivateParacetamol();

    expect(after.map((s) => s.line)).toEqual(['PUT medicines/m1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() =>
      expect(within(rowOf('Paracetamol')).getByRole('button', { name: 'Activate Paracetamol' })).toBeInTheDocument(),
    );
    // "Prescription only" comes from the answer's figures (7 before).
    expect(screen.getByText('9')).toBeInTheDocument();
    // The other row is untouched.
    expect(within(rowOf('Ibuprofen')).getByRole('button', { name: 'Deactivate Ibuprofen' })).toBeInTheDocument();
  });

  it('takes the row out when the change moved it out of the view', async () => {
    putAnswer = () => ({
      ...medicine('m1', 'Paracetamol', 'Inactive'),
      list: { row: null, meta: { ...meta(1, 7), total: 1 } },
    });
    await openPage();
    await deactivateParacetamol();

    await waitFor(() => expect(screen.queryAllByText('Paracetamol')).toHaveLength(0));
    expect(listLoads()).toBe(1);
  });

  it('loads the page again when the server sends no list (an older backend)', async () => {
    putAnswer = () => medicine('m1', 'Paracetamol', 'Inactive');
    await openPage();
    await deactivateParacetamol();

    await waitFor(() => expect(listLoads()).toBe(2));
  });
});
