import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabServices from '../pages/LabServices';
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

const mockLabServices = [
  {
    id: 'srv-1',
    name: 'Complete Blood Count (CBC)',
    service_code: 'CBC-100',
    category: 'Hematology',
    service_category: 'Hematology',
    sample_type: 'Whole Blood (EDTA)',
    price: 450,
    service_price: 450,
    status: 'ACTIVE',
    created_at: '2026-11-01T10:00:00.000Z',
    updated_at: '2026-11-02T10:00:00.000Z',
  },
  {
    id: 'srv-2',
    name: 'Lipid Profile Screen',
    service_code: 'LIPID-200',
    category: 'Biochemistry',
    service_category: 'Biochemistry',
    sample_type: 'Serum',
    price: 850.5,
    service_price: 850.5,
    status: 'ACTIVE',
    created_at: '2026-11-05T10:00:00.000Z',
    updated_at: '2026-11-05T10:00:00.000Z',
  },
  {
    id: 'srv-3',
    name: 'Thyroid Function Test',
    service_code: 'TFT-300',
    category: 'Endocrinology',
    service_category: 'Endocrinology',
    sample_type: 'Serum',
    price: 600,
    service_price: 600,
    status: 'INACTIVE',
    created_at: '2026-11-10T10:00:00.000Z',
    updated_at: '2026-11-10T10:00:00.000Z',
  },
];

describe('Lab Services Search and Filter UI Responsiveness & Alignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(
      withPaging(() => Promise.resolve({ data: mockLabServices })),
    );
  });

  it('renders search field with suitable responsive width classes and proper alignment', async () => {
    renderWithProviders(<LabServices />);

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    });

    const searchInput = screen.getByRole('searchbox', { name: /search services/i });
    expect(searchInput).toBeInTheDocument();

    // Check search container has stable, non-erratic width classes across mobile, tablet, and desktop
    const searchContainer = searchInput.closest('div.flex.items-center');
    expect(searchContainer).not.toBeNull();
    expect(searchContainer?.className).toContain('w-full');
    expect(searchContainer?.className).toContain('sm:w-64');
    expect(searchContainer?.className).toContain('md:w-64');
    expect(searchContainer?.className).toContain('lg:w-64');
    expect(searchContainer?.className).toContain('shrink-0');
  });

  it('displays clear button when text is entered and clears search when clicked', async () => {
    renderWithProviders(<LabServices />);

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    });

    const searchInput = screen.getByRole('searchbox', { name: /search services/i });

    // Initially shows keyboard shortcut ⌘K
    expect(screen.getByText('⌘K')).toBeInTheDocument();

    // Enter search text
    fireEvent.change(searchInput, { target: { value: 'Lipid' } });
    expect(searchInput).toHaveValue('Lipid');

    // Only Lipid Profile Screen should be visible
    expect(screen.getByText('Lipid Profile Screen')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText('Complete Blood Count (CBC)')).not.toBeInTheDocument(),
    );

    // Clear button appears and ⌘K is hidden
    const clearBtn = screen.getByTestId('clear-search-button');
    expect(clearBtn).toBeInTheDocument();
    expect(screen.queryByText('⌘K')).not.toBeInTheDocument();

    // Clicking clear resets search
    fireEvent.click(clearBtn);
    expect(searchInput).toHaveValue('');
    expect(await screen.findByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    expect(screen.getByText('⌘K')).toBeInTheDocument();
  });

  it('renders filter controls container with flex-wrap and responsive alignment', async () => {
    renderWithProviders(<LabServices />);

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    expect(filterContent).toBeInTheDocument();
    expect(filterContent.className).toContain('flex-wrap');
    expect(filterContent.className).toContain('sm:flex-1');
    expect(filterContent.className).toContain('sm:min-w-0');
    expect(filterContent.className).toContain('gap-2');
  });

  it('renders facet dropdowns with consistent min-width and max-width constraints', async () => {
    renderWithProviders(<LabServices />);

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    });

    const filterContent = screen.getByTestId('data-view-filter-content');
    // Find dropdown wrappers
    const facetWrappers = filterContent.querySelectorAll('div[class*="sm:min-w-"]');
    // Should have Status, Category, Added, and Time Range (4 dropdown wrappers)
    expect(facetWrappers.length).toBeGreaterThanOrEqual(3);

    facetWrappers.forEach((wrapper) => {
      expect(wrapper.className).toMatch(/sm:min-w-\[(90|95|100|110|130)px\]/);
      expect(wrapper.className).toMatch(/sm:max-w-\[(140|150|160|170|200)px\]/);
      expect(wrapper.className).toContain('shrink-0');
      expect(wrapper.className).toContain('w-full');
      expect(wrapper.className).toContain('sm:w-auto');
    });
  });

  it('renders date range and reset button with responsive width and height alignment', async () => {
    renderWithProviders(<LabServices />);

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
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

  it('supports mobile filter accordion toggle', async () => {
    renderWithProviders(<LabServices />);

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    });

    const toggleBtn = screen.getByTestId('filter-accordion-toggle');
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    // Click to open
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const filterContent = screen.getByTestId('data-view-filter-content');
    expect(filterContent.className).toContain('flex-col');
    expect(filterContent.className).toContain('items-stretch');

    // Click to close
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
  });
});
