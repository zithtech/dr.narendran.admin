import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getPatientName } from '../components/DispenseListParts';
import OrdersPage from '../features/orders/pages/OrdersPage';
import LabServices from '../pages/LabServices';
import MedicineInventory from '../pages/MedicineInventory';
import MedicinePackages from '../pages/MedicinePackages';
import { labServiceStats, orderStats, packageStats, pharmacyStats } from '../pages/operationsStats';
import Pharmacy from '../pages/Pharmacy';
import ReduceMedicineManagement from '../pages/ReduceMedicineManagement';
import type { StockHistoryItem } from '../types/inventory';
import type { Medicine, MedicinePackage } from '../types/pharmacy';
import api from '../utils/api';
import { openViewFromCard } from './cardView';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

const created_at = '2026-01-03T00:00:00.000Z';
const medicine: Medicine = {
  id: 'm1',
  medicine_name: 'Demo Medicine',
  generic_name: null,
  strength: null,
  strength_unit: null,
  dosage_form: 'Tablet',
  therapeutic_category: ' ',
  sub_category: null,
  manufacturer: null,
  prescription_required: true,
  status: 'Active',
  medicine_code: 'MED-1',
  barcode: null,
  mrp: 120,
  discount_type: null,
  discount_value: null,
  final_price: 100,
  frequency: null,
  duration: null,
  description: null,
  created_at,
  updated_at: created_at,
};
const variant = {
  id: 'v1',
  medicine_id: 'm1',
  medicine_name: 'Demo Medicine',
  strength: '500',
  strength_unit: 'mg',
  dosage_form: 'Tablet',
  strip_count: 1,
  tablets_per_strip: 10,
  available_quantity: 12,
  loose_tablets: 2,
  mrp: 120,
  discount_type: 'PERCENTAGE',
  discount_value: 10,
  final_price: 108,
  reorder_level: 20,
  variant_code: 'SKU-1',
  status: 'ACTIVE',
  created_at,
  updated_at: created_at,
};
const ledgerItem: StockHistoryItem = {
  id: 'l1',
  medicine_strength_id: 'v1',
  medicine_name: 'Demo Medicine',
  strength: '500',
  strength_unit: 'mg',
  dosage_form: 'Tablet',
  transaction_type: 'DISPENSE',
  quantity_change: -3,
  quantity_before: 15,
  quantity_after: 12,
  unit_cost: null,
  reference_number: 'RX-1',
  reason: 'Given to Patient (Demo Patient)',
  notes: null,
  performed_by: null,
  created_at,
};
const medicinePackage: MedicinePackage = {
  id: 'abcd1234-0000',
  name: 'Demo Package',
  created_at,
  updated_at: created_at,
  medicines: [medicine],
};
const orderSummary = {
  totalOrders: 412,
  totalRevenue: 12345.6,
  todayOrders: 3,
  statusCounts: {
    placed: 9,
    processing: 5,
    packed: 4,
    out_for_delivery: 6,
    delivered: 370,
    cancelled: 18,
  },
  paymentCounts: { paid: 390, pending: 12, failed: 6, refunded: 4 },
};
const service = {
  id: 's1',
  name: 'Demo Test',
  service_code: 'T-1',
  category: 'Hematology',
  price: '450',
  status: 'ACTIVE' as const,
  created_at,
  updated_at: created_at,
};

const RESPONSES: Record<string, unknown> = {
  medicines: [medicine],
  'medicines/packages/all': [medicinePackage],
  'lab-services': [service],
  'orders?limit=250': {
    data: [
      {
        id: 'o1',
        order_number: 'ORD-1',
        total_amount: 450,
        delivery_charge: 40,
        status: 'placed',
        payment_status: 'paid',
        item_count: 2,
        medicines_preview: 'Demo Medicine',
        delivery_address: '12 Demo Street',
        created_at,
        updated_at: created_at,
        patient: { id: 'p1', name: 'Demo Patient', phone: '9000000001', email: '' },
      },
    ],
  },
  'orders/summary': { data: orderSummary },
  'inventory/dispenses?transaction_type=ALL_REDUCTIONS&limit=500': { data: [ledgerItem] },
  'inventory/reduce-summary': {
    data: {
      today_tablets_reduced: 4,
      today_transactions_count: 1,
      total_tablets_reduced: 30,
      total_transactions_count: 4,
      in_stock_variants: 9,
      low_stock_variants: 2,
    },
  },
  'inventory/summary': {
    data: {
      total_active_variants: 28,
      in_stock_count: 18,
      low_stock_count: 5,
      out_of_stock_count: 5,
      total_valuation: 845321.4,
    },
  },
  'medicine-strengths': { items: [variant], total: 31 },
};

const values = (stats: ReturnType<typeof orderStats>) =>
  Object.fromEntries(stats.map((s) => [s.id, [s.value, s.note]]));

/** Parameters of the list requests of the inventory page, newest last. */
const variantQueries = () =>
  vi
    .mocked(api.get)
    .mock.calls.filter(([url]) => url === 'medicine-strengths')
    .map(([, config]) => config?.params as Record<string, unknown>)
    .filter((params) => params.limit !== 1);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(api.get).mockImplementation((url: string) =>
    Promise.resolve({ data: RESPONSES[url] ?? [] }),
  );
});

describe('Operations list pages', () => {
  it.each([
    ['Pharmacy', <Pharmacy key="p" />, 'MED-1', /Prescription only1/],
    ['Medicine Inventory', <MedicineInventory key="p" />, 'SKU-1', /Inactive variants3/],
    [
      'Reduce Medicine',
      <ReduceMedicineManagement key="p" />,
      'Demo Patient',
      /Units per record7.5/,
    ],
    ['Medicine Packages', <MedicinePackages key="p" />, 'ABCD1234', /Average value₹100/],
    ['Orders', <OrdersPage key="p" />, 'ORD-1', /Total orders4123 today/],
    ['Lab Services', <LabServices key="p" />, 'T-1', /Average price₹450/],
  ])('%s shows six figures above the list', async (_name, page, text, figure) => {
    const { container } = renderWithProviders(page);
    expect(await screen.findByText(text)).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: /summary$/ });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    await waitFor(() => {
      expect(summary).toHaveTextContent(figure);
    });
    expect(container.querySelector('.ui-page--workspace')).not.toBeNull();
  });

  it('Lab Services: the View button of a card opens the view drawer', async () => {
    renderWithProviders(<LabServices />);
    const drawer = await openViewFromCard('lab-service-card-', 'Demo Test');
    expect(drawer.getByText('Demo Test', { selector: '.profile-name' })).toBeInTheDocument();
  });

  it('Reduce Medicine: the View button of a card opens the view drawer', async () => {
    renderWithProviders(<ReduceMedicineManagement />);
    await screen.findAllByText('Demo Patient');
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = within(await screen.findByTestId(/^reduce-medicine-card-/));
    // The slip stays on the card next to View.
    expect(card.getByRole('button', { name: /View slip for/ })).toBeInTheDocument();
    fireEvent.click(card.getByRole('button', { name: /^View (?!slip)/ }));
    expect(await screen.findByRole('dialog')).toHaveClass('profile-drawer');
  });

  it('Lab Services keeps its own layout in the client portal', async () => {
    const { container } = renderWithProviders(<LabServices inClientPortal />);
    expect(await screen.findByText('Demo Test')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /summary$/ })).toBeNull();
    expect(container.querySelector('.ui-page--workspace')).toBeNull();
  });

  it('shows "Not available" when the order figures cannot be loaded', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      url === 'orders/summary'
        ? Promise.reject(new Error('down'))
        : Promise.resolve({ data: RESPONSES[url] }),
    );
    renderWithProviders(<OrdersPage />);
    expect(await screen.findByText('ORD-1')).toBeInTheDocument();
    expect(await screen.findAllByText('Not available')).toHaveLength(6);
  });
});

describe('Medicine Inventory', () => {
  it('asks the API for active variants, and for one stock level after a card is clicked', async () => {
    renderWithProviders(<MedicineInventory />);
    expect(await screen.findByText('12 units')).toBeInTheDocument();
    expect(variantQueries()).toEqual([{ page: 1, limit: 25, status: 'ACTIVE' }]);

    const card = await screen.findByRole('button', { name: 'Show low stock' });
    fireEvent.click(card);
    await waitFor(() => {
      expect(variantQueries().at(-1)).toMatchObject({ page: 1, stock_status: 'LOW_STOCK' });
    });
    expect(card).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(card);
    await waitFor(() => {
      expect(variantQueries().at(-1)).not.toHaveProperty('stock_status');
    });
  });

  it('starts with the search of the link', async () => {
    renderWithProviders(<MedicineInventory />, { initialEntries: ['/inventory?search=Demo'] });
    expect(await screen.findByText('12 units')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('Demo');
    expect(variantQueries()).toEqual([{ page: 1, limit: 25, status: 'ACTIVE', search: 'Demo' }]);
  });

  it('opens the stock form of the chosen variant', async () => {
    renderWithProviders(<MedicineInventory />);
    fireEvent.click(await screen.findByRole('button', { name: 'Stock in: Demo Medicine 500 mg' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Demo Medicine');
  });
});

describe('operationsStats', () => {
  const now = new Date(2026, 0, 15);

  it('counts medicines by status, policy and variants', () => {
    const stats = pharmacyStats(
      [medicine, { ...medicine, status: 'Inactive', prescription_required: false }],
      now,
    );
    expect(values(stats)).toMatchObject({
      total: [2, '2 added this year'],
      active: [1, '1 inactive'],
      prescription: [1, '1 over the counter'],
      'no-variants': [2, 'No stock is kept for them'],
    });
  });

  it('handles packages without medicines and an empty list', () => {
    const empty = { ...medicinePackage, medicines: undefined } as unknown as MedicinePackage;
    expect(values(packageStats([medicinePackage, empty], now))).toMatchObject({
      medicines: [1, '0.5 per package'],
      value: [50, 'Highest ₹100'],
    });
    expect(values(packageStats([], now)).value).toEqual([0, 'Highest ₹0']);
  });

  it('adds up the orders still to prepare', () => {
    expect(values(orderStats(orderSummary))).toMatchObject({
      open: [18, '9 just placed'],
      delivered: [370, '18 cancelled'],
      payment: [12, '6 failed'],
    });
  });

  it('leaves services without a price out of the average', () => {
    const stats = labServiceStats([service, { ...service, price: 0, category: null }], now);
    expect(values(stats)).toMatchObject({
      price: [450, 'Highest ₹450'],
      missing: [1, 'No price or category'],
    });
  });
});

describe('getPatientName', () => {
  it('reads the name from the reason, then the notes', () => {
    expect(getPatientName(ledgerItem)).toBe('Demo Patient');
    const notes = 'Patient: Other Patient | After food';
    expect(getPatientName({ ...ledgerItem, reason: 'Routine', notes })).toBe('Other Patient');
    expect(getPatientName({ ...ledgerItem, reason: null })).toBe('Clinical / OP Recipient');
  });
});
