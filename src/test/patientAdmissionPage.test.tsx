import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PatientAdmission, PatientAdmissions } from '../api/patientPortalApi';
import PatientAdmissionPage from '../pages/patient/PatientAdmissionPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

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
  transfers: [
    {
      id: 'e2',
      at: '2026-12-11T09:00:00Z',
      reason: 'Needs oxygen',
      from: { ward: 'General Ward', room: '101', bed: 'B1' },
      to: { ward: 'General Ward', room: '102', bed: 'B3' },
    },
  ],
  bed_stays: [],
  ...over,
});

const serve = (data: PatientAdmissions | Error) =>
  vi
    .mocked(api.get)
    .mockImplementation((url: string) =>
      url === 'patient-portal/admissions'
        ? data instanceof Error
          ? Promise.reject(data)
          : Promise.resolve({ data: { status: 'success', data } })
        : Promise.resolve({ data: {} }),
    );

const table = () => within(screen.getByRole('table'));

describe('My Admission', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the current admission, its bed and its transfers', async () => {
    serve({
      patient: { name: 'Asha', patient_code: 'PAT000031' },
      current: admission(),
      history: [],
    });
    renderWithProviders(<PatientAdmissionPage />);

    const current = await screen.findByRole('region', { name: 'Current admission' });
    const facts = within(current);
    expect(facts.getByText('ADM-316C988F')).toBeInTheDocument();
    expect(facts.getByText('PAT000031')).toBeInTheDocument();
    // The banner: status, number, hospital and type at a glance.
    expect(facts.getByText("You're admitted at City Hospital")).toBeInTheDocument();
    expect(facts.getAllByText('Admitted').length).toBeGreaterThan(0);
    expect(facts.getAllByText('Emergency')).toHaveLength(2);
    // Hospital and room are not repeated in the details: the banner and the bed path show them.
    expect(facts.queryByText('City Hospital · North')).toBeNull();
    expect(facts.getByText('Dengue fever')).toBeInTheDocument();

    // The stay so far, on a timeline only when a discharge date is set.
    expect(facts.getByRole('progressbar', { name: 'Your stay so far' })).toBeInTheDocument();
    expect(facts.getByText('Not decided yet')).toBeInTheDocument();

    // The care team: the doctor and the nurse assigned in Bed Booking.
    expect(facts.getByText('Dr. Rao')).toBeInTheDocument();
    expect(facts.getByText('Meena')).toBeInTheDocument();
    expect(facts.getByText('Senior Nurse')).toBeInTheDocument();

    // Ward → room → bed; the latest transfer is summed up beneath.
    const bed = within(facts.getByRole('list', { name: 'Your bed' }));
    expect(bed.getByText('General Ward')).toBeInTheDocument();
    expect(bed.getByText('Room 102 · ICU room')).toBeInTheDocument();
    expect(bed.getByText('Bed B3')).toBeInTheDocument();
    expect(bed.getByText('ICU bed')).toBeInTheDocument();
    expect(facts.getByText('Floor: 1st floor')).toBeInTheDocument();
    expect(
      facts.getByText(
        /Moved from General Ward · Room 101 · Bed B1 to General Ward · Room 102 · Bed B3/,
      ),
    ).toBeInTheDocument();

    // The details drawer lists every transfer.
    expect(facts.getByRole('button', { name: 'Bed transfers (1)' })).toBeInTheDocument();
    fireEvent.click(facts.getByRole('button', { name: /View full details/ }));
    const drawer = within(await screen.findByRole('dialog'));
    const transfers = within(drawer.getByRole('list', { name: 'Bed transfers' }));
    expect(transfers.getByText('General Ward · Room 101 · Bed B1')).toBeInTheDocument();
    expect(transfers.getByText('General Ward · Room 102 · Bed B3')).toBeInTheDocument();
    // The nurse assigned in Bed Booking, with their role.
    expect(drawer.getByText('Assigned nurse')).toBeInTheDocument();
    expect(drawer.getByText('Meena')).toBeInTheDocument();
    expect(drawer.getByText('Senior Nurse')).toBeInTheDocument();
    expect(transfers.getByText(/Needs oxygen/)).toBeInTheDocument();

    // Only the patient's own admissions are asked for; no patient id is sent.
    expect(api.get).toHaveBeenCalledWith('patient-portal/admissions');
    // The current stay is also the first row of the list.
    expect(table().getByText('Current')).toBeInTheDocument();
  });

  it('shows a scheduled discharge while the patient keeps the bed', async () => {
    serve({
      patient: { name: 'Asha', patient_code: 'PAT000031' },
      current: admission({
        status: 'DischargeRequested',
        status_label: 'Discharge scheduled',
        discharge: {
          requested_at: '2026-12-12T08:00:00Z',
          planned_date: '2026-12-13T10:00:00Z',
          reason: 'Recovering well',
          discharged_at: null,
        },
      }),
      history: [],
    });
    renderWithProviders(<PatientAdmissionPage />);
    const current = within(await screen.findByRole('region', { name: 'Current admission' }));
    expect(current.getByText(/You keep your bed until the hospital completes/)).toBeInTheDocument();
    expect(current.getByText(/Recovering well/)).toBeInTheDocument();
    expect(current.getByText('Discharge scheduled')).toBeInTheDocument();
    expect(current.getByText('Bed B3')).toBeInTheDocument();
    // A discharge date puts the stay on a timeline that has passed it: going home any time.
    expect(current.getByRole('progressbar', { name: 'Your stay so far' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    expect(current.getByText('Any time now')).toBeInTheDocument();
  });

  it('says plainly when the expected discharge time has passed', async () => {
    serve({
      patient: { name: 'Asha', patient_code: 'PAT000031' },
      current: admission({
        admitted_at: new Date(Date.now() - 21 * 3_600_000).toISOString(),
        discharge: {
          requested_at: null,
          planned_date: new Date(Date.now() - 3_600_000).toISOString(),
          reason: null,
          discharged_at: null,
        },
        transfers: [],
      }),
      history: [],
    });
    renderWithProviders(<PatientAdmissionPage />);
    const current = within(await screen.findByRole('region', { name: 'Current admission' }));
    expect(current.getByText('Discharge due')).toBeInTheDocument();
    expect(
      current.getByText(/Your care team will tell you when you can go home/),
    ).toBeInTheDocument();
    expect(current.getByText('21')).toBeInTheDocument();
    expect(current.getByText('hours so far')).toBeInTheDocument();
    // No transfers: no button that opens nothing about them.
    expect(current.queryByRole('button', { name: /Bed transfers/ })).toBeNull();
    // The summary agrees with the card: the patient is on day 1, not "0".
    const stats = within(screen.getByRole('list', { name: 'Admission summary' }));
    const card = stats.getByText('Current stay').closest('li')!;
    expect(within(card).getByText('1')).toBeInTheDocument();
    expect(within(card).getByText(/Day of your stay/)).toBeInTheDocument();
  });

  it('shows a patient waiting for a bed, with no nurse yet', async () => {
    serve({
      patient: { name: 'Asha', patient_code: 'PAT000031' },
      current: admission({
        status: 'Requested',
        status_label: 'Awaiting bed',
        admitted_at: null,
        ward_name: null,
        room: null,
        room_type: null,
        floor: null,
        bed: null,
        bed_type: null,
        assigned_nurse: null,
        transfers: [],
      }),
      history: [],
    });
    renderWithProviders(<PatientAdmissionPage />);
    const current = within(await screen.findByRole('region', { name: 'Current admission' }));
    expect(
      current.getByText('Your admission is confirmed, a bed is on its way'),
    ).toBeInTheDocument();
    expect(current.getByText(/waiting for a bed/)).toBeInTheDocument();
    expect(
      within(current.getByRole('list', { name: 'Your bed' })).getAllByText('Not allocated yet'),
    ).toHaveLength(3);
    expect(current.queryByRole('button', { name: /Bed transfers/ })).toBeNull();
    expect(current.getByText('The ward will assign a nurse to you shortly')).toBeInTheDocument();
    expect(current.getByText('Pending')).toBeInTheDocument();
  });

  it('lists past admissions and opens one with its discharge details', async () => {
    serve({
      patient: { name: 'Asha', patient_code: 'PAT000031' },
      current: null,
      history: [
        admission({
          id: 'k0',
          admission_number: 'ADM-292B6598',
          status: 'Discharged',
          status_label: 'Discharged',
          bed: 'B1',
          room: '101',
          discharge: {
            requested_at: '2026-11-04T08:00:00Z',
            planned_date: '2026-11-05T10:00:00Z',
            reason: 'Recovered',
            discharged_at: '2026-11-05T10:00:00Z',
          },
          transfers: [],
        }),
      ],
    });
    renderWithProviders(<PatientAdmissionPage />);

    expect(await screen.findByText('You are not admitted at the moment')).toBeInTheDocument();
    const history = table();
    expect(history.getByText('ADM-292B6598')).toBeInTheDocument();
    expect(history.getByText('General Ward · Room 101 · Bed B1')).toBeInTheDocument();
    expect(history.getByText('Recovered')).toBeInTheDocument();

    fireEvent.click(history.getByText('ADM-292B6598'));
    const drawer = within(await screen.findByRole('dialog'));
    expect(drawer.getByText('Admission ADM-292B6598')).toBeInTheDocument();
    expect(drawer.getByText(/Discharged on/)).toBeInTheDocument();
    expect(drawer.getByText('Last bed')).toBeInTheDocument();
  });

  it('shows an error with a way to try again', async () => {
    serve(new Error('Network down'));
    renderWithProviders(<PatientAdmissionPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Network down|Failed to load/);

    serve({ patient: null, current: null, history: [] });
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('You are not admitted at the moment')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('checks again for changes when the patient comes back to the page', async () => {
    serve({ patient: null, current: null, history: [] });
    renderWithProviders(<PatientAdmissionPage />);
    await screen.findByText('You are not admitted at the moment');

    // The hospital admits the patient meanwhile.
    serve({
      patient: { name: 'Asha', patient_code: 'PAT000031' },
      current: admission(),
      history: [],
    });
    fireEvent.focus(window);
    const current = within(await screen.findByRole('region', { name: 'Current admission' }));
    expect(await current.findByText('ADM-316C988F')).toBeInTheDocument();
    expect(table().getByText('ADM-316C988F')).toBeInTheDocument();
  });
});
