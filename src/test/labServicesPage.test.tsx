import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../context/PermissionContext', async (original) => ({
  ...(await original<typeof import('../context/PermissionContext')>()),
  usePermission: () => ({
    canCreate: () => true,
    canRead: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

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
    name: 'Routine Diagnostic Consultation',
    service_code: null,
    category: null,
    service_category: null,
    sample_type: null,
    price: 0,
    service_price: 0,
    status: 'INACTIVE',
    created_at: '2026-11-08T10:00:00.000Z',
    updated_at: '2026-11-08T10:00:00.000Z',
  },
];

describe('Lab Services Management Table', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(
      withPaging(() => Promise.resolve({ data: mockLabServices })),
    );
  });

  it('renders the service code and the columns Service Category, Sample Type, Service Price', async () => {
    renderWithProviders(<LabServices />);

    // Wait for services to load
    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    });

    // Check column headers exist in table
    expect(screen.getByText('Service Name')).toBeInTheDocument();
    expect(screen.getByText('Service Category')).toBeInTheDocument();
    expect(screen.getByText('Sample Type')).toBeInTheDocument();
    expect(screen.getByText('Service Price')).toBeInTheDocument();

    // Check row data values
    // The service code sits under the name.
    expect(screen.getByText('CBC-100')).toBeInTheDocument();
    expect(screen.getByText('Hematology')).toBeInTheDocument();
    expect(screen.getByText('Whole Blood (EDTA)')).toBeInTheDocument();
    expect(screen.getByText('₹450.00')).toBeInTheDocument();

    expect(screen.getByText('LIPID-200')).toBeInTheDocument();
    expect(screen.getByText('Biochemistry')).toBeInTheDocument();
    expect(screen.getByText('Serum')).toBeInTheDocument();
    expect(screen.getByText('₹850.50')).toBeInTheDocument();

    // Routine Diagnostic Consultation has 0 price
    expect(screen.getByText('Routine Diagnostic Consultation')).toBeInTheDocument();
    expect(screen.getByText('₹0.00')).toBeInTheDocument();
  });

  it('opens the View drawer when clicking a row or card, and opens the Edit drawer only from Edit', async () => {
    renderWithProviders(<LabServices />);

    const table = within(await screen.findByRole('table'));
    // Clicking a cell/row (including the category or service name) opens the View drawer, not Edit.
    fireEvent.click(table.getByText('Hematology'));
    const viewDrawer = await screen.findByRole('dialog');
    expect(viewDrawer).toHaveClass('profile-drawer');
    expect(within(viewDrawer).getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    expect(screen.queryByText(/Edit Diagnostic Service/i)).not.toBeInTheDocument();

    // Clicking the service name cell switches the View drawer to that service.
    fireEvent.click(table.getByText('Lipid Profile Screen'));
    await waitFor(() => {
      expect(within(screen.getByRole('dialog')).getByText('Lipid Profile Screen')).toBeInTheDocument();
    });
    expect(screen.getByRole('dialog')).toHaveClass('profile-drawer');

    // Close the View drawer before testing Card view and Edit action.
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Clicking the Edit button inside Actions still opens the Edit drawer.
    fireEvent.click(table.getByRole('button', { name: 'Edit Complete Blood Count (CBC)' }));
    await waitFor(() => {
      expect(screen.getByDisplayValue('Complete Blood Count (CBC)')).toBeInTheDocument();
    });
    expect(document.querySelector('.profile-drawer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByDisplayValue('Complete Blood Count (CBC)')).not.toBeInTheDocument();
    });

    // Switching to Cards view and clicking a card opens the View drawer too.
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = await screen.findByTestId('lab-service-card-srv-1');
    fireEvent.click(card);
    const cardDrawer = await screen.findByRole('dialog');
    expect(cardDrawer).toHaveClass('profile-drawer');
    expect(within(cardDrawer).getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
  });
});
