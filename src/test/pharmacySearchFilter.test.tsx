import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Pharmacy from '../pages/Pharmacy';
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

const mockMedicines = [
  {
    id: 'med-001',
    medicine_code: 'MED-PARA-500',
    medicine_name: 'Dolo 650',
    generic_name: 'Paracetamol',
    therapeutic_category: 'Analgesics / Antipyretics',
    dosage_form: 'Tablet',
    strength: '650mg',
    manufacturer: 'Micro Labs Ltd',
    prescription_required: false,
    status: 'Active',
    created_at: '2026-11-01T10:00:00.000Z',
    updated_at: '2026-11-01T10:00:00.000Z',
    variants: [
      {
        id: 'var-001',
        medicine_id: 'med-001',
        dosage_form: 'Tablet',
        strength: '650mg',
        strength_unit: 'mg',
        mrp: 30,
        final_price: 28,
        status: 'Active',
      },
    ],
  },
  {
    id: 'med-002',
    medicine_code: 'MED-AMOX-500',
    medicine_name: 'Amoxil 500',
    generic_name: 'Amoxicillin',
    therapeutic_category: 'Antibiotics',
    dosage_form: 'Capsule',
    strength: '500mg',
    manufacturer: 'GSK',
    prescription_required: true,
    status: 'Active',
    created_at: '2026-11-10T12:00:00.000Z',
    updated_at: '2026-11-10T12:00:00.000Z',
    variants: [
      {
        id: 'var-002',
        medicine_id: 'med-002',
        dosage_form: 'Capsule',
        strength: '500mg',
        strength_unit: 'mg',
        mrp: 120,
        final_price: 110,
        status: 'Active',
      },
    ],
  },
  {
    id: 'med-003',
    medicine_code: 'MED-CET-10',
    medicine_name: 'Zyrtec',
    generic_name: 'Cetirizine',
    therapeutic_category: 'Antihistamines',
    dosage_form: 'Syrup',
    strength: '10mg/5ml',
    manufacturer: 'Dr. Reddys',
    prescription_required: false,
    status: 'Inactive',
    created_at: '2026-11-15T15:00:00.000Z',
    updated_at: '2026-11-15T15:00:00.000Z',
    variants: [],
  },
];

describe('Pharmacy Search and Filter UI Responsiveness & Alignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(
      withPaging(() => Promise.resolve({ data: mockMedicines })),
    );
  });

  it('renders search field with stable responsive width classes across desktop, tablet, and mobile', async () => {
    renderWithProviders(<Pharmacy />);

    await waitFor(() => {
      expect(screen.getAllByText('Dolo 650').length).toBeGreaterThan(0);
    });

    const searchInput = screen.getByRole('searchbox', { name: /search medicines/i });
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveAttribute(
      'placeholder',
      'Search medicine name, generic name, code, manufacturer, category...',
    );

    // Search container must have stable responsive width classes
    const searchContainer = searchInput.closest('div.flex.items-center');
    expect(searchContainer).not.toBeNull();
    expect(searchContainer?.className).toContain('w-full');
    expect(searchContainer?.className).toContain('sm:w-64');
    expect(searchContainer?.className).toContain('md:w-64');
    expect(searchContainer?.className).toContain('lg:w-64');
    expect(searchContainer?.className).toContain('shrink-0');
  });

  it('filters medicines by name, generic name, and code with clear button support', async () => {
    renderWithProviders(<Pharmacy />);

    await waitFor(() => {
      expect(screen.getAllByText('Dolo 650').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Amoxil 500').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Zyrtec').length).toBeGreaterThan(0);
    });

    const searchInput = screen.getByRole('searchbox', { name: /search medicines/i });

    // Initially displays ⌘K shortcut badge
    expect(screen.getByText('⌘K')).toBeInTheDocument();

    // Search for Amoxicillin
    fireEvent.change(searchInput, { target: { value: 'Amoxil' } });
    expect(screen.getAllByText('Amoxil 500').length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByText('Dolo 650')).not.toBeInTheDocument());
    expect(screen.queryByText('Zyrtec')).not.toBeInTheDocument();

    // Clear search button is present and functional
    const clearBtn = screen.getByTestId('clear-search-button');
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);

    expect(searchInput).toHaveValue('');
    expect((await screen.findAllByText('Dolo 650')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amoxil 500').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Zyrtec').length).toBeGreaterThan(0);
    expect(await screen.findByText('⌘K')).toBeInTheDocument();
  });

  it('renders filter controls container with flex-wrap and responsive alignment', async () => {
    renderWithProviders(<Pharmacy />);

    await waitFor(() => {
      expect(screen.getAllByText('Dolo 650').length).toBeGreaterThan(0);
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    expect(filterContent).toBeInTheDocument();
    expect(filterContent.className).toContain('flex-wrap');
    expect(filterContent.className).toContain('sm:flex-1');
    expect(filterContent.className).toContain('sm:min-w-0');
    expect(filterContent.className).toContain('gap-2');
  });

  it('renders all facet dropdowns with consistent min-width and max-width constraints', async () => {
    renderWithProviders(<Pharmacy />);

    await waitFor(() => {
      expect(screen.getAllByText('Dolo 650').length).toBeGreaterThan(0);
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    // Pharmacy has: Category, Dosage Form, Prescription, Status, Added, Time range (6 dropdown wrappers total)
    const dropdownWrappers = filterContent.querySelectorAll('div[class*="sm:min-w-"]');
    expect(dropdownWrappers.length).toBeGreaterThanOrEqual(5);

    dropdownWrappers.forEach((wrapper) => {
      expect(wrapper.className).toMatch(/sm:min-w-\[(90|95|100|110|130)px\]/);
      expect(wrapper.className).toMatch(/sm:max-w-\[(140|150|160|170|200)px\]/);
      expect(wrapper.className).toContain('shrink-0');
      expect(wrapper.className).toContain('w-full');
      expect(wrapper.className).toContain('sm:w-auto');
    });
  });

  it('renders date range picker and reset button with responsive width and height alignment', async () => {
    renderWithProviders(<Pharmacy />);

    await waitFor(() => {
      expect(screen.getAllByText('Dolo 650').length).toBeGreaterThan(0);
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    const daterange = filterContent.querySelector('.ui-daterange');
    expect(daterange).not.toBeNull();
    expect(daterange?.className).toContain('w-full');
    expect(daterange?.className).toContain('sm:w-auto');
    expect(daterange?.className).toContain('h-8');

    const resetBtn = screen.getByTestId('data-view-reset-filters');
    expect(resetBtn).toBeInTheDocument();
    expect(resetBtn.className).toContain('h-8');
    expect(resetBtn.className).toContain('w-full');
    expect(resetBtn.className).toContain('sm:w-auto');
  });

  it('supports mobile filter accordion toggle and mobile card/table switcher', async () => {
    renderWithProviders(<Pharmacy />);

    await waitFor(() => {
      expect(screen.getAllByText('Dolo 650').length).toBeGreaterThan(0);
    });

    // Mobile filter toggle button is rendered
    const toggleBtn = screen.getByTestId('filter-accordion-toggle');
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    // Mobile view switcher (Cards / Table) is rendered in the top row
    const switcher = screen.getByTestId('data-view-mobile-switcher');
    expect(switcher).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cards' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Table' })).toBeInTheDocument();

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
