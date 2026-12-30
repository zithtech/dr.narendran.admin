import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MedicineInventory from '../pages/MedicineInventory';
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

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const variant = (reorder: number) => ({
  id: ID,
  medicine_id: 'm1',
  medicine_name: 'Paracetamol',
  strength: '500',
  strength_unit: 'mg',
  dosage_form: 'Tablet',
  tablets_per_strip: 10,
  available_quantity: 40,
  reorder_level: reorder,
  mrp: 20,
  status: 'ACTIVE',
});
const summary = (inStock: number) => ({
  total_active_variants: 1,
  in_stock_count: inStock,
  low_stock_count: 1 - inStock,
  out_of_stock_count: 0,
  total_valuation: 800,
});

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: () => unknown;
let summaryOf: () => object;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  summaryOf = () => summary(1);
  putAnswer = () => ({
    success: true,
    data: variant(50),
    list: {
      row: variant(50),
      meta: { total: 1, overall: 1, facets: {}, stats: {} },
      counts: { summary: summary(0), all: 1 },
    },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT'
        ? putAnswer()
        : url === 'inventory/summary'
          ? { data: summaryOf() }
          : url === 'medicine-strengths'
            ? { items: [variant(10)], total: 1 }
            : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const lines = () => sent.map((s) => s.line);
/** The figure on a summary card, e.g. "In stock". */
const card = (name: string) =>
  within(screen.getByRole('list', { name: 'Inventory summary' }))
    .getByText(name)
    .nextElementSibling?.textContent;
const gets = () => lines().filter((l) => l.startsWith('GET'));

async function openAndEdit() {
  renderWithProviders(<MedicineInventory />);
  await waitFor(() => expect(gets()).toContain('GET inventory/summary'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit Paracetamol 500 mg' })).toBeInTheDocument());
  await waitFor(() => expect(card('In stock')).toBe('1'));
  const loadsBefore = gets().length;
  fireEvent.click(screen.getByRole('button', { name: 'Edit Paracetamol 500 mg' }));
  const save = await screen.findByRole('button', { name: /Save Changes/ });
  // Opening the edit form loads nothing: it shows the variant's own medicine.
  expect(gets()).toHaveLength(loadsBefore);
  const before = sent.length;
  await act(async () => {
    fireEvent.click(save);
    await new Promise((r) => setTimeout(r, 200));
  });
  return sent.slice(before);
}

describe('Medicine Inventory: opening the page', () => {
  it('asks for the rows and the summary once each, with the count of all variants in the summary', async () => {
    summaryOf = () => ({ ...summary(1), total_variants: 3 });
    renderWithProviders(<MedicineInventory />);
    await waitFor(() => expect(gets()).toContain('GET inventory/summary'));
    await new Promise((r) => setTimeout(r, 100));

    expect(gets().filter((l) => l === 'GET medicine-strengths')).toHaveLength(1);
    expect(card('Inactive variants')).toBe('2');
  });

  it('asks for the count of all variants itself from an older server', async () => {
    renderWithProviders(<MedicineInventory />);
    await waitFor(() => expect(gets().filter((l) => l === 'GET medicine-strengths')).toHaveLength(2));
    expect(sent.find((s) => s.params.status === 'ALL')?.params).toMatchObject({ limit: 1 });
  });
});

describe('Medicine Inventory: an edit shows without loading the page and cards again', () => {
  it('sends only the PUT, with the view, and shows the cards from its answer', async () => {
    const after = await openAndEdit();

    expect(after.map((s) => s.line)).toEqual([`PUT medicine-strengths/${ID}`]);
    expect(after[0]!.params).toMatchObject({ view: 'true', page: 1, limit: 25, status: 'ACTIVE' });
    // "In stock" went from 1 to 0 and "Low stock" from 0 to 1 with the answer's figures.
    await waitFor(() => expect(card('In stock')).toBe('0'));
    expect(card('Low stock')).toBe('1');
  });

  it('loads the page and cards again when the server sends no list (an older backend)', async () => {
    putAnswer = () => ({ success: true, data: variant(50) });
    const start = sent.length;
    await openAndEdit();

    // The reloads may come a moment after the save: watch every request since.
    await waitFor(() =>
      expect(lines().slice(start)).toEqual(
        expect.arrayContaining(['GET medicine-strengths', 'GET inventory/summary']),
      ),
    );
  });
});
