import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PrescriptionsPage from '../features/prescriptions/pages/PrescriptionsPage';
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

const mockPrescriptions = [
  {
    id: 'rx-001',
    prescription_number: 'RX-2026-0001',
    patient_id: 'pat-001',
    patient_name: 'Anitha Sharma',
    patient_phone: '9876543210',
    patient_gender: 'Female',
    prescription_date: '2026-11-20',
    status: 'active',
    diagnosis: 'Hypertension',
    doctor: {
      id: 'doc-001',
      name: 'Dr. Narendran',
      specialization: 'Cardiology',
    },
    medicines: [
      {
        id: 'med-001',
        medicine_name: 'Amlodipine',
        generic_name: 'Amlodipine Besylate',
        dosage: '5mg',
        frequency: '1-0-0',
        duration: '30 days',
      },
    ],
  },
  {
    id: 'rx-002',
    prescription_number: 'RX-2026-0002',
    patient_id: 'pat-002',
    patient_name: 'Kavitha Raj',
    patient_phone: '9123456789',
    patient_gender: 'Female',
    prescription_date: '2026-11-22',
    status: 'completed',
    diagnosis: 'Type 2 Diabetes',
    doctor: {
      id: 'doc-002',
      name: 'Dr. Bharathi',
      specialization: 'Endocrinology',
    },
    medicines: [
      {
        id: 'med-002',
        medicine_name: 'Metformin',
        generic_name: 'Metformin HCl',
        dosage: '500mg',
        frequency: '1-0-1',
        duration: '60 days',
      },
    ],
  },
  {
    id: 'rx-003',
    prescription_number: 'RX-2026-0003',
    patient_id: 'pat-003',
    patient_name: 'Suresh Kumar',
    patient_phone: '9988776655',
    patient_gender: 'Male',
    prescription_date: '2026-11-25',
    status: 'cancelled',
    diagnosis: 'Acute Bronchitis',
    doctor: {
      id: 'doc-001',
      name: 'Dr. Narendran',
      specialization: 'Cardiology',
    },
    medicines: [
      {
        id: 'med-003',
        medicine_name: 'Azithromycin',
        generic_name: 'Azithromycin',
        dosage: '500mg',
        frequency: '1-0-0',
        duration: '5 days',
      },
    ],
  },
];

describe('Prescription Search and Filter UI Responsiveness & Alignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(withPaging(async (url: string) => {
      if (url === 'prescriptions') {
        return { data: { data: mockPrescriptions } };
      }
      return { data: [] };
    }));
  });

  it('renders search field with stable responsive width classes across desktop, tablet, and mobile', async () => {
    renderWithProviders(<PrescriptionsPage />);

    await waitFor(() => {
      expect(screen.getByText('Anitha Sharma')).toBeInTheDocument();
    });

    const searchInput = screen.getByRole('searchbox', { name: /search/i });
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveAttribute(
      'placeholder',
      'Search patient name, phone, doctor, diagnosis, or medicine...',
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

  it('filters prescriptions with search input and supports clear button', async () => {
    renderWithProviders(<PrescriptionsPage />);

    await waitFor(() => {
      expect(screen.getByText('Anitha Sharma')).toBeInTheDocument();
      expect(screen.getByText('Kavitha Raj')).toBeInTheDocument();
      expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();
    });

    const searchInput = screen.getByRole('searchbox', { name: /search/i });

    // Initially shows ⌘K shortcut hint
    expect(screen.getByText('⌘K')).toBeInTheDocument();

    // Search for Kavitha
    fireEvent.change(searchInput, { target: { value: 'Kavitha' } });
    expect(screen.getByText('Kavitha Raj')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Anitha Sharma')).not.toBeInTheDocument());
    expect(screen.queryByText('Suresh Kumar')).not.toBeInTheDocument();

    // Clear search button is present
    const clearBtn = screen.getByTestId('clear-search-button');
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);

    expect(searchInput).toHaveValue('');
    expect(await screen.findByText('Anitha Sharma')).toBeInTheDocument();
    expect(screen.getByText('Kavitha Raj')).toBeInTheDocument();
    expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();
    expect(screen.getByText('⌘K')).toBeInTheDocument();
  });

  it('renders filter controls container with flex-wrap and responsive alignment', async () => {
    renderWithProviders(<PrescriptionsPage />);

    await waitFor(() => {
      expect(screen.getByText('Anitha Sharma')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('common-filter-content');
    expect(filterContent).toBeInTheDocument();
    expect(filterContent.className).toContain('flex-wrap');
    expect(filterContent.className).toContain('sm:flex-1');
    expect(filterContent.className).toContain('sm:min-w-0');
    expect(filterContent.className).toContain('gap-2');
  });

  it('renders filter dropdowns (Status, Doctor) with consistent min-width and max-width constraints', async () => {
    renderWithProviders(<PrescriptionsPage />);

    await waitFor(() => {
      expect(screen.getByText('Anitha Sharma')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('common-filter-content');
    const dropdownWrappers = filterContent.querySelectorAll('div[class*="sm:min-w-"]');
    // Prescriptions has Status and Doctor dropdowns
    expect(dropdownWrappers.length).toBeGreaterThanOrEqual(2);

    dropdownWrappers.forEach((wrapper) => {
      expect(wrapper.className).toMatch(/sm:min-w-\[(90|95|100|110|130)px\]/);
      expect(wrapper.className).toMatch(/sm:max-w-\[(140|150|160|170|200)px\]/);
      expect(wrapper.className).toContain('shrink-0');
      expect(wrapper.className).toContain('w-full');
      expect(wrapper.className).toContain('sm:w-auto');
    });
  });

  it('renders reset button with consistent height and responsive width', async () => {
    renderWithProviders(<PrescriptionsPage />);

    await waitFor(() => {
      expect(screen.getByText('Anitha Sharma')).toBeInTheDocument();
    });

    const resetBtn = screen.getByTestId('common-filter-reset');
    expect(resetBtn).toBeInTheDocument();
    expect(resetBtn.className).toContain('h-8');
    expect(resetBtn.className).toContain('w-full');
    expect(resetBtn.className).toContain('sm:w-auto');
  });

  it('provides mobile filter accordion toggle', async () => {
    renderWithProviders(<PrescriptionsPage />);

    await waitFor(() => {
      expect(screen.getByText('Anitha Sharma')).toBeInTheDocument();
    });

    const toggleBtn = screen.getByTestId('common-filter-accordion-toggle');
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    // Click to open
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const filterContent = screen.getByTestId('common-filter-content');
    expect(filterContent.className).toContain('flex-col');
    expect(filterContent.className).toContain('items-stretch');

    // Click to close
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
  });
});

