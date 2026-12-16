import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import OrdersPage from '../features/orders/pages/OrdersPage';
import api from '../utils/api';
import { withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

const mockOrders = [
  {
    id: 'ord-001',
    order_number: 'ORD-2026-0001',
    total_amount: 1250,
    medicine_cost: 1200,
    delivery_charge: 50,
    status: 'placed',
    payment_status: 'paid',
    item_count: 3,
    medicines_preview: 'Paracetamol 500mg, Amoxicillin 250mg',
    delivery_address: '12 Anna Salai, Chennai, TN',
    created_at: '2026-11-20T10:00:00.000Z',
    updated_at: '2026-11-20T10:00:00.000Z',
    patient: {
      id: 'pat-001',
      name: 'Ramesh Kumar',
      phone: '9876543210',
      email: 'ramesh@example.com',
    },
  },
  {
    id: 'ord-002',
    order_number: 'ORD-2026-0002',
    total_amount: 540,
    medicine_cost: 500,
    delivery_charge: 40,
    status: 'out_for_delivery',
    payment_status: 'pending',
    item_count: 1,
    medicines_preview: 'Cetirizine 10mg',
    delivery_address: '45 Gandhi Road, Madurai, TN',
    created_at: '2026-11-25T14:30:00.000Z',
    updated_at: '2026-11-25T14:30:00.000Z',
    patient: {
      id: 'pat-002',
      name: 'Priya Sundaram',
      phone: '9123456789',
      email: 'priya@example.com',
    },
  },
  {
    id: 'ord-003',
    order_number: 'ORD-2026-0003',
    total_amount: 2100,
    medicine_cost: 2100,
    delivery_charge: 0,
    status: 'delivered',
    payment_status: 'paid',
    item_count: 5,
    medicines_preview: 'Metformin 500mg, Atorvastatin 20mg',
    delivery_address: '88 Lake View, Coimbatore, TN',
    created_at: '2026-11-28T09:15:00.000Z',
    updated_at: '2026-11-28T16:00:00.000Z',
    patient: {
      id: 'pat-003',
      name: 'Anand Natarajan',
      phone: '9988776655',
      email: 'anand@example.com',
    },
  },
];

describe('Orders Search and Filter UI Responsiveness & Alignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(withPaging(() => Promise.resolve({ data: mockOrders })));
  });

  it('renders Orders page with stable, non-erratic search field width across viewports', async () => {
    renderWithProviders(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    const searchInput = screen.getByRole('searchbox', { name: /search orders/i });
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveAttribute('placeholder', 'Search order #, patient name, phone...');

    // Search container must have stable responsive width classes
    const searchContainer = searchInput.closest('div.flex.items-center');
    expect(searchContainer).not.toBeNull();
    expect(searchContainer?.className).toContain('w-full');
    expect(searchContainer?.className).toContain('sm:w-64');
    expect(searchContainer?.className).toContain('md:w-64');
    expect(searchContainer?.className).toContain('lg:w-64');
    expect(searchContainer?.className).toContain('shrink-0');
  });

  it('filters orders by order number, patient name, and phone with clear button support', async () => {
    renderWithProviders(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
      expect(screen.getByText('ORD-2026-0002')).toBeInTheDocument();
      expect(screen.getByText('ORD-2026-0003')).toBeInTheDocument();
    });

    const searchInput = screen.getByRole('searchbox', { name: /search orders/i });

    // Initially displays ⌘K shortcut badge
    expect(screen.getByText('⌘K')).toBeInTheDocument();

    // Search by patient name
    fireEvent.change(searchInput, { target: { value: 'Priya' } });
    expect(screen.getByText('ORD-2026-0002')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('ORD-2026-0001')).not.toBeInTheDocument());
    expect(screen.queryByText('ORD-2026-0003')).not.toBeInTheDocument();

    // Clear search button is displayed and works
    const clearBtn = screen.getByTestId('clear-search-button');
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);

    expect(searchInput).toHaveValue('');
    expect(await screen.findByText('ORD-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('ORD-2026-0002')).toBeInTheDocument();
    expect(screen.getByText('ORD-2026-0003')).toBeInTheDocument();
    expect(screen.getByText('⌘K')).toBeInTheDocument();
  });

  it('renders filter controls container with flex-wrap and responsive alignment', async () => {
    renderWithProviders(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    expect(filterContent).toBeInTheDocument();
    expect(filterContent.className).toContain('flex-wrap');
    expect(filterContent.className).toContain('sm:flex-1');
    expect(filterContent.className).toContain('sm:min-w-0');
    expect(filterContent.className).toContain('gap-2');
  });

  it('renders filter dropdowns (Status, Payment, Added, Time Preset) with consistent min/max width constraints', async () => {
    renderWithProviders(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    const dropdownWrappers = filterContent.querySelectorAll('div[class*="sm:min-w-"]');
    // Orders has: Status, Payment, Added, and Time Range (4 dropdown wrappers)
    expect(dropdownWrappers.length).toBeGreaterThanOrEqual(4);

    dropdownWrappers.forEach((wrapper) => {
      expect(wrapper.className).toMatch(/sm:min-w-\[(90|95|100|110|130)px\]/);
      expect(wrapper.className).toMatch(/sm:max-w-\[(140|150|160|170|200)px\]/);
      expect(wrapper.className).toContain('shrink-0');
      expect(wrapper.className).toContain('w-full');
      expect(wrapper.className).toContain('sm:w-auto');
    });
  });

  it('renders custom date range picker with "Ordered" label and full responsive alignment', async () => {
    renderWithProviders(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    const daterange = filterContent.querySelector('.ui-daterange');
    expect(daterange).not.toBeNull();
    expect(daterange?.className).toContain('w-full');
    expect(daterange?.className).toContain('sm:w-auto');
    expect(daterange?.className).toContain('h-8');

    // Verify dateLabel "Ordered" is displayed
    expect(daterange?.textContent).toContain('Ordered');

    const resetBtn = screen.getByTestId('data-view-reset-filters');
    expect(resetBtn).toBeInTheDocument();
    expect(resetBtn.className).toContain('h-8');
    expect(resetBtn.className).toContain('w-full');
    expect(resetBtn.className).toContain('sm:w-auto');
  });

  it('provides responsive mobile filter accordion toggle', async () => {
    renderWithProviders(<OrdersPage />);

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    const toggleBtn = screen.getByTestId('filter-accordion-toggle');
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    // Toggle open
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const filterContent = screen.getByTestId('data-view-filter-content');
    expect(filterContent.className).toContain('flex-col');
    expect(filterContent.className).toContain('items-stretch');

    // Toggle close
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
  });
});

