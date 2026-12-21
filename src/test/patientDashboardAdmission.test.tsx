import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PatientAdmission } from '../api/patientPortalApi';
import PatientDashboardPage from '../pages/patient/PatientDashboardPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => mockNavigate,
}));
vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const admission = (over: Partial<PatientAdmission> = {}): PatientAdmission => ({
  id: 'k1',
  admission_number: 'ADM-316C988F',
  status: 'Active',
  status_label: 'Admitted',
  patient_name: 'Asha',
  patient_code: 'PAT000031',
  hospital_name: 'City Hospital',
  branch_name: 'North',
  ward_name: 'General Ward',
  room: '102 · ICU room',
  room_type: 'ICU',
  floor: '1st floor',
  bed: 'B3',
  bed_type: 'ICU',
  admission_date: '2026-12-10T10:00:00Z',
  admitted_at: '2026-12-10T10:00:00Z',
  admission_type: 'Emergency',
  admission_reason: 'Dengue fever',
  attending_doctor_name: 'Dr. Rao',
  assigned_nurse: { name: 'Meena', role: 'Senior Nurse' },
  department: 'General Medicine',
  discharge: { requested_at: null, planned_date: null, reason: null, discharged_at: null },
  cancelled: null,
  transfers: [],
  bed_stays: [],
  ...over,
});

const serve = (current: PatientAdmission | null) =>
  vi
    .mocked(api.get)
    .mockImplementation((url: string) =>
      Promise.resolve(
        url === 'patient-portal/admissions'
          ? { data: { status: 'success', data: { patient: null, current, history: [] } } }
          : { data: {} },
      ),
    );

describe('Patient Dashboard – current admission card', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the status, ward, room, bed and nurse, and opens My Admission', async () => {
    serve(admission());
    renderWithProviders(<PatientDashboardPage />);

    const card = within(await screen.findByRole('region', { name: 'Current admission' }));
    expect(card.getByText('You are currently admitted')).toBeInTheDocument();
    expect(card.getByText('Admitted')).toBeInTheDocument();
    expect(card.getByText('General Ward')).toBeInTheDocument();
    expect(card.getByText('102 · ICU room')).toBeInTheDocument();
    expect(card.getByText('B3')).toBeInTheDocument();
    expect(card.getByText('Meena')).toBeInTheDocument();
    expect(card.getByText('Senior Nurse')).toBeInTheDocument();

    fireEvent.click(card.getByRole('button', { name: 'View Details' }));
    expect(mockNavigate).toHaveBeenCalledWith('/patient/admission');
  });

  it('says when no nurse is assigned yet and when discharge is scheduled', async () => {
    serve(
      admission({
        status: 'DischargeRequested',
        status_label: 'Discharge scheduled',
        assigned_nurse: null,
        discharge: {
          requested_at: '2026-12-12T10:00:00Z',
          planned_date: '2026-12-14T10:00:00Z',
          reason: 'Recovered',
          discharged_at: null,
        },
      }),
    );
    renderWithProviders(<PatientDashboardPage />);

    const card = within(await screen.findByRole('region', { name: 'Current admission' }));
    expect(card.getByText('Not assigned yet')).toBeInTheDocument();
    expect(card.getByText(/Discharge scheduled for 14 Dec 2026/)).toBeInTheDocument();
  });

  it.each([
    ['no admission', null],
    ['an admission still waiting for a bed', admission({ status: 'Requested', bed: null })],
  ])('is not shown with %s', async (_name, current) => {
    serve(current);
    renderWithProviders(<PatientDashboardPage />);
    await waitFor(() =>
      expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).toContain(
        'patient-portal/admissions',
      ),
    );
    await screen.findByRole('list', { name: 'Your summary' });
    expect(screen.queryByRole('region', { name: 'Current admission' })).toBeNull();
  });
});
