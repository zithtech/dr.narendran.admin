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
import { figures, withPaging } from './paged';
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
  orders: {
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
  'inventory/dispenses': { data: [ledgerItem] },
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

const STATS = {
  medicines: { stats: { prescription: 1 } },
  'medicines/packages/all': { stats: { averageValue: 100 } },
  'lab-services': { stats: { averagePrice: 450 } },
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
  vi.mocked(api.get).mockImplementation(
    withPaging((url: string) => Promise.resolve({ data: RESPONSES[url] ?? [] }), STATS),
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

  it('Medicine Packages: the section drawer lists the medicines and deletes the package', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    renderWithProviders(<MedicinePackages />);
    fireEvent.click(await screen.findByRole('button', { name: 'Demo Package' }));
    const drawer = await screen.findByRole('dialog', { name: 'Demo Package' });
    expect(drawer).toHaveClass('sd-drawer');
    const menu = within(drawer).getByRole('navigation', { name: 'Medicine package sections' });
    expect(
      within(menu)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Overview', 'Medicines1', 'Pricing', 'Record']);
    expect(within(drawer).getByText('Demo Medicine')).toBeInTheDocument();
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('1 item needs attention');
    expect(bar).toHaveTextContent('No description');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete medicine package?' });
    fireEvent.click(within(confirm).getByRole('button', { name: /delete/i }));
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith('medicines/packages/abcd1234-0000'),
    );
    expect(await screen.findByText('Medicine package deleted')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Demo Package' })).toBeNull());
  });

  it('Orders: the section drawer shows the order and what needs attention', async () => {
    const details = {
      id: 'o1',
      order_number: 'ORD-1',
      status: 'packed',
      payment_status: 'pending',
      cancellation_reason: null,
      created_at,
      updated_at: created_at,
      pricing: {
        subtotal: 410,
        medicine_cost: 410,
        discounts: 0,
        delivery_charge: 40,
        total_amount: 450,
      },
      patient: { id: 'p1', name: 'Demo Patient', phone: '', email: '' },
      prescription: null,
      delivery: {
        delivery_method: null,
        delivery_address: {
          full_address: '12 Demo Street',
          lat: null,
          lng: null,
          city: null,
          pincode: null,
          state: null,
        },
      },
      medicines: [
        {
          id: 1,
          medicine_id: 'm1',
          name: 'Demo Medicine',
          strength: '500mg',
          quantity: 2,
          unit_price: 205,
          total_price: 410,
          dosage_instruction: '',
          duration: '',
        },
      ],
      payment: null,
      status_timeline: [],
    };
    vi.mocked(api.get).mockImplementation(
      withPaging(
        (url: string) =>
          Promise.resolve({
            data: url === 'orders/o1' ? { data: details } : (RESPONSES[url] ?? []),
          }),
        STATS,
      ),
    );
    renderWithProviders(<OrdersPage />);
    fireEvent.click(await screen.findByText('ORD-1'));
    const drawer = await screen.findByRole('dialog', { name: 'ORD-1' });
    expect(drawer).toHaveClass('sd-drawer');
    const menu = within(drawer).getByRole('navigation', { name: 'Order sections' });
    expect(
      within(menu)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Overview', 'Patient', 'Delivery', 'Items1', 'Payment', 'History0']);
    expect(within(drawer).getByText('Demo Medicine · 500mg')).toBeInTheDocument();
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('3 items need attention');
    expect(bar).toHaveTextContent('Payment is pending');
    expect(bar).toHaveTextContent('No delivery method set');
    expect(bar).toHaveTextContent('No phone number for the patient');
    expect(within(drawer).getByRole('button', { name: 'Update status' })).toBeInTheDocument();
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
    expect(await screen.findByRole('dialog', { name: 'Demo Medicine' })).toHaveClass('sd-drawer');
  });

  it.each([
    [
      'Reduce Medicine',
      <ReduceMedicineManagement key="p" />,
      'Demo Patient',
      /^dispense record$/i,
      'sd-drawer',
    ],
    ['Lab Services', <LabServices key="p" />, 'T-1', /service details/i, 'profile-drawer'],
  ])('%s opens the details from the row and the name', async (_name, page, text, label, look) => {
    renderWithProviders(page);
    const row = (await screen.findByText(text)).closest('tr');
    const cells = row?.querySelectorAll('td');
    const name = row?.querySelector('button.underline');
    if (!cells || !name) throw new Error('row not found');
    for (const target of [cells[cells.length - 2]!, name]) {
      fireEvent.click(target);
      const drawer = await screen.findByRole('dialog');
      expect(drawer).toHaveClass(look);
      expect(within(drawer).getAllByText(label)[0]).toBeVisible();
      fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  });

  it('Reduce Medicine shows a dispense in the section drawer and opens its slip', async () => {
    renderWithProviders(<ReduceMedicineManagement />);
    const row = (await screen.findByText('Demo Patient')).closest('tr');
    fireEvent.click(row!.querySelector('button.underline')!);
    const drawer = within(await screen.findByRole('dialog', { name: 'Demo Medicine' }));
    expect(drawer.getByText('Patient Dispense', { selector: '.sd-status' })).toBeInTheDocument();
    expect(drawer.getByText('3 units', { selector: '.sd-fact' })).toBeInTheDocument();
    const menu = within(drawer.getByRole('navigation', { name: 'Dispense record sections' }));
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Recipient',
      'Stock',
      'Reference',
      'Record',
    ]);
    expect(drawer.getByText('15 units')).toBeInTheDocument();
    expect(drawer.getByText('12 units')).toBeInTheDocument();
    expect(drawer.queryByRole('region', { name: 'Needs attention' })).toBeNull();

    fireEvent.click(drawer.getByRole('button', { name: 'View slip' }));
    expect(await screen.findByRole('dialog', { name: /Dispense Receipt Voucher/ })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Demo Medicine' })).toBeNull();
  });

  it('Reduce Medicine opens the slip of a dispense and prints it', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    localStorage.setItem('adminFullName', 'Sunrise Care Hospital');
    renderWithProviders(<ReduceMedicineManagement />);
    await screen.findByText('Demo Patient');
    fireEvent.click(screen.getAllByRole('button', { name: /^View slip for/ })[0]!);
    const slip = within(await screen.findByRole('dialog', { name: /Dispense Receipt Voucher/ }));
    expect(slip.getByText('Demo Patient')).toBeInTheDocument();
    expect(slip.getByText('Sunrise Care Hospital')).toBeInTheDocument();
    expect(slip.queryByText('Dr. Narendran Medical Center')).toBeNull();
    fireEvent.click(slip.getByRole('button', { name: 'Print Voucher' }));
    expect(print).toHaveBeenCalledOnce();
    fireEvent.click(slip.getAllByRole('button', { name: 'Close' })[1]!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    print.mockRestore();
  });

  it('Lab Services keeps its own layout in the client portal', async () => {
    const { container } = renderWithProviders(<LabServices inClientPortal />);
    expect(await screen.findByText('Demo Test')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /summary$/ })).toBeNull();
    expect(container.querySelector('.ui-page--workspace')).toBeNull();
  });

  it('shows "Not available" when the order figures cannot be loaded', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(
        (url: string) =>
          url === 'orders/summary'
            ? Promise.reject(new Error('down'))
            : Promise.resolve({ data: RESPONSES[url] }),
        STATS,
      ),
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
    const list = figures(
      2,
      { status: { Active: 1, Inactive: 1 }, added: { '2026-01': 2 } },
      { prescription: 1, withoutVariants: 2 },
    );
    const stats = pharmacyStats(list, now);
    expect(values(stats)).toMatchObject({
      total: [2, '2 added this year'],
      active: [1, '1 inactive'],
      prescription: [1, '1 over the counter'],
      'no-variants': [2, 'No stock is kept for them'],
    });
  });

  it('averages the packages, also when there are none', () => {
    const list = figures(
      2,
      {},
      { medicines: 1, medicineRows: 1, averageValue: 50, highestValue: 100 },
    );
    expect(values(packageStats(list, now))).toMatchObject({
      medicines: [1, '0.5 per package'],
      value: [50, 'Highest ₹100'],
    });
    expect(values(packageStats(figures(0), now))).toMatchObject({
      medicines: [0, '0 per package'],
      value: [0, 'Highest ₹0'],
    });
  });

  it('adds up the orders still to prepare', () => {
    expect(values(orderStats(orderSummary))).toMatchObject({
      open: [18, '9 just placed'],
      delivered: [370, '18 cancelled'],
      payment: [12, '6 failed'],
    });
  });

  it('shows the prices of the lab services', () => {
    const list = figures(2, {}, { averagePrice: 450, highestPrice: 450, missing: 1 });
    expect(values(labServiceStats(list, now))).toMatchObject({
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
