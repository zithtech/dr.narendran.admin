import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionProvider } from '../context/PermissionContext';
import MedicineInventory from '../pages/MedicineInventory';
import type { MedicineStrength } from '../types/inventory';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const variant: MedicineStrength = {
  id: '11111111-1111-4111-8111-111111111111',
  medicine_id: 'med-1',
  medicine_name: 'Paracetamol',
  strength: '500',
  strength_unit: 'mg',
  dosage_form: 'Tablet',
  strip_count: 10,
  tablets_per_strip: 10,
  total_tablets: 100,
  available_quantity: 100,
  mrp: 20,
  discount_type: null,
  discount_value: null,
  final_price: 20,
  purchase_price: 15,
  reorder_level: 10,
  variant_code: null,
  barcode: null,
  status: 'ACTIVE',
  notes: null,
  stock_status: 'IN_STOCK',
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
};

type Grant = Partial<Record<'can_read' | 'can_create' | 'can_update' | 'can_delete' | 'can_manage', boolean>>;

let inventoryGrant: Grant = {};

function mockApi() {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url.startsWith('rbac/roles/') || url === '/rbac/portal-modules/me') {
      const permissions = [{ module_slug: 'INVENTORY', can_write: false, ...inventoryGrant }];
      return Promise.resolve({ data: { name: 'STOREKEEPER', is_system_role: false, permissions } });
    }
    if (url === 'medicine-strengths') {
      return Promise.resolve({ data: { success: true, items: [variant], total: 1, page: 1, limit: 10, totalPages: 1 } });
    }
    if (url === 'inventory/summary') return Promise.resolve({ data: { success: true, data: {} } });
    return Promise.resolve({ data: [] });
  });
}

function renderPage() {
  return renderWithProviders(
    <PermissionProvider>
      <MedicineInventory />
    </PermissionProvider>,
  );
}

const q = {
  add: () => screen.queryByRole('button', { name: /Add Strength Variant/i }),
  importExcel: () => screen.queryByRole('button', { name: /Import Excel/i }),
  stockIn: () => screen.queryAllByTitle('Receive Stock'),
  edit: () => screen.queryAllByLabelText('Edit Variant'),
  del: () => screen.queryAllByLabelText('Delete Variant'),
};

describe('Medicine Inventory RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
    localStorage.clear();
    localStorage.setItem('adminRole', 'STOREKEEPER');
  });

  it('Read only: lists variants but shows no create, edit, stock or delete action', async () => {
    inventoryGrant = { can_read: true };
    mockApi();
    renderPage();

    await screen.findAllByLabelText('Stock History');
    expect(q.add()).toBeNull();
    expect(q.importExcel()).toBeNull();
    expect(q.stockIn()).toHaveLength(0);
    expect(q.edit()).toHaveLength(0);
    expect(q.del()).toHaveLength(0);
  });

  it('each grant shows only its own actions', async () => {
    inventoryGrant = { can_read: true, can_create: true };
    mockApi();
    const { unmount } = renderPage();
    await screen.findAllByLabelText('Stock History');
    expect(q.add()).not.toBeNull();
    expect(q.importExcel()).not.toBeNull();
    expect(q.edit()).toHaveLength(0);
    expect(q.stockIn()).toHaveLength(0);
    expect(q.del()).toHaveLength(0);
    unmount();

    inventoryGrant = { can_read: true, can_update: true };
    mockApi();
    const second = renderPage();
    await screen.findAllByLabelText('Stock History');
    expect(q.add()).toBeNull();
    expect(q.edit().length).toBeGreaterThan(0);
    expect(q.stockIn().length).toBeGreaterThan(0);
    expect(q.del()).toHaveLength(0);
    second.unmount();

    inventoryGrant = { can_read: true, can_delete: true };
    mockApi();
    renderPage();
    await screen.findAllByLabelText('Stock History');
    expect(q.add()).toBeNull();
    expect(q.edit()).toHaveLength(0);
    expect(q.del().length).toBeGreaterThan(0);
  });

  it('Manage grants every action', async () => {
    inventoryGrant = { can_manage: true };
    mockApi();
    renderPage();
    await screen.findAllByLabelText('Stock History');
    expect(q.add()).not.toBeNull();
    expect(q.importExcel()).not.toBeNull();
    expect(q.edit().length).toBeGreaterThan(0);
    expect(q.stockIn().length).toBeGreaterThan(0);
    expect(q.del().length).toBeGreaterThan(0);
  });

  it('Delete asks for confirmation, then deletes the variant', async () => {
    inventoryGrant = { can_read: true, can_delete: true };
    mockApi();
    vi.mocked(api.delete).mockResolvedValue({ data: { success: true } });
    renderPage();

    const [deleteBtn] = await screen.findAllByLabelText('Delete Variant');
    fireEvent.click(deleteBtn!);
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith(`medicine-strengths/${variant.id}`));
  });

  it('follows a role change without a re-login', async () => {
    inventoryGrant = { can_read: true };
    mockApi();
    renderPage();
    await screen.findAllByLabelText('Stock History');
    expect(q.del()).toHaveLength(0);

    inventoryGrant = { can_read: true, can_delete: true };
    act(() => {
      window.dispatchEvent(new Event('rbac-roles-changed'));
    });
    await waitFor(() => expect(q.del().length).toBeGreaterThan(0));

    inventoryGrant = { can_read: true };
    act(() => {
      window.dispatchEvent(new Event('rbac-roles-changed'));
    });
    await waitFor(() => expect(q.del()).toHaveLength(0));
    // The page stayed mounted: a background re-check never shows the loading guard.
    expect(screen.getAllByLabelText('Stock History').length).toBeGreaterThan(0);
  });
});
