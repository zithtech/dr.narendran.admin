import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGet } = vi.hoisted(() => ({
  mockGet: vi.fn(),
}));

vi.mock('../utils/api', () => ({
  default: { get: mockGet, post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canRead: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

import { DoctorLocationCardsView } from '../features/locations/components/DoctorLocationCardsView';
import { DoctorLocationsTable } from '../features/locations/components/DoctorLocationsTable';
import { withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

describe('Location Management card View icon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockImplementation(
      withPaging((url: string) => {
        if (url === 'doctors') {
          return Promise.resolve({
            data: [
              {
                id: 'doc-1',
                name: 'Asha Menon',
                doctor_code: 'DOC-1',
                specialization: 'Cardiology',
                hospital_name: 'City Hospital',
                branch_name: 'Main',
                status: 'ACTIVE',
                location_count: 1,
                primary_location: 'Heart Care Clinic',
                created_at: '2026-01-01T00:00:00.000Z',
              },
            ],
          });
        }
        if (url === 'doctors/doc-1/locations/all') {
          return Promise.resolve({
            data: [
              {
                id: 'loc-1',
                doctor_id: 'doc-1',
                location_name: 'Heart Care Clinic',
                address: '42 Anna Salai, Chennai',
                status: 'ACTIVE',
                is_primary: true,
                created_at: '2026-01-01T00:00:00.000Z',
              },
            ],
          });
        }
        return Promise.resolve({ data: [] });
      }),
    );
  });

  it('shows a View icon on doctor location cards in Cards view and opens the view drawer', async () => {
    renderWithProviders(<DoctorLocationsTable />);
    expect((await screen.findAllByText('Dr. Asha Menon')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = await screen.findByTestId('doctor-locations-card-doc-1');
    fireEvent.click(within(card).getByRole('button', { name: 'View Dr. Asha Menon' }));

    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveClass('profile-drawer');
    expect(within(drawer).getByText('Dr. Asha Menon')).toBeInTheDocument();
  });

  it('shows a View icon on individual location cards in Cards view and opens the view drawer', async () => {
    renderWithProviders(<DoctorLocationCardsView doctorId="doc-1" />);
    expect((await screen.findAllByText('Heart Care Clinic')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = await screen.findByTestId('location-card-loc-1');
    fireEvent.click(within(card).getByRole('button', { name: 'View Heart Care Clinic' }));

    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveClass('profile-drawer');
    expect(within(drawer).getAllByText('Heart Care Clinic').length).toBeGreaterThan(0);
  });
});
