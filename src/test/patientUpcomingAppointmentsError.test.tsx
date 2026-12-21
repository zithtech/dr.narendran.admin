import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PatientAppointmentsPage from '../pages/patient/PatientAppointmentsPage';
import PatientDashboardPage from '../pages/patient/PatientDashboardPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const pastVisit = {
  id: 'appt-9',
  patientId: 'u3',
  doctorId: 'doc-1',
  scheduledStart: '2026-11-03T04:30:00.000Z',
  scheduledEnd: '2026-11-03T05:00:00.000Z',
  date: '03 Nov 2026',
  time: '10:00 AM',
  tokenNumber: '#07',
  purpose: 'Review',
  status: 'completed',
  doctorName: 'Dr. Narendran',
  doctorSpecialty: 'Medical Oncology',
};

const nextVisit = {
  ...pastVisit,
  id: 'appt-10',
  scheduledStart: '2027-01-05T04:30:00.000Z',
  scheduledEnd: '2027-01-05T05:00:00.000Z',
  date: '05 Jan 2027',
  time: '10:00 AM',
  tokenNumber: '#03',
  status: 'scheduled',
};

/** Serves the appointments; the upcoming list fails while `upcoming` is null. */
function serve(upcoming: unknown[] | null) {
  vi.mocked(api.get).mockImplementation((url, config) => {
    if (url === 'patient-portal/appointments') {
      if ((config?.params as { tab?: string } | undefined)?.tab === 'upcoming') {
        return upcoming
          ? Promise.resolve({ data: { status: 'success', data: upcoming } })
          : Promise.reject(new Error('Upcoming appointments are unavailable'));
      }
      return Promise.resolve({ data: { status: 'success', data: [pastVisit] } });
    }
    return Promise.resolve({ data: {} });
  });
}

/** The upcoming list fails; the history list and everything else loads. */
const serveWithoutUpcoming = () => serve(null);

describe('patient portal – upcoming appointments that fail to load', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows an error on the dashboard, not an empty schedule', async () => {
    serveWithoutUpcoming();
    renderWithProviders(<PatientDashboardPage />);

    expect(await screen.findByText('Could not load upcoming visits')).toBeInTheDocument();
    expect(screen.queryByText('No upcoming appointments')).toBeNull();
    expect(screen.queryByText('No upcoming consultations')).toBeNull();
    // The upcoming tab of the appointments table says the list failed too.
    expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('No appointments found in this view')).toBeNull();
    // The history that did load is still there.
    fireEvent.click(screen.getByRole('button', { name: /^Completed/ }));
    expect(await screen.findAllByText('Dr. Narendran')).not.toHaveLength(0);
  });

  it('says on the appointments page that the upcoming list could not be loaded', async () => {
    serveWithoutUpcoming();
    renderWithProviders(<PatientAppointmentsPage />);

    expect(
      (await screen.findAllByText(/Your upcoming appointments could not be loaded/)).length,
    ).toBeGreaterThan(0);
    // The past visits that did load are still listed.
    fireEvent.click(screen.getByRole('button', { name: /Past & Cancelled/ }));
    await waitFor(() => expect(screen.getAllByText('Dr. Narendran').length).toBeGreaterThan(0));
  });

  it('shows no count and no empty schedule for the failed list, and retries it', async () => {
    serveWithoutUpcoming();
    renderWithProviders(<PatientAppointmentsPage />);
    await screen.findAllByText(/Your upcoming appointments could not be loaded/);

    // "Upcoming (0)" and "No upcoming appointments" would say nothing is booked.
    expect(screen.getByRole('button', { name: 'Upcoming' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Upcoming\s*0/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Past & Cancelled\s*1/ })).toBeInTheDocument();
    expect(screen.queryByText('No upcoming appointments')).toBeNull();
    // Figures that need the failed list are unknown, not 0.
    const summary = screen.getByRole('list', { name: 'Appointment summary' });
    expect(within(summary).getAllByText('Could not be loaded').length).toBeGreaterThan(0);

    // Retry loads it again; once it loads, the count and the visit are back.
    serve([nextVisit]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]!);
    expect(await screen.findByRole('button', { name: /^Upcoming\s*1/ })).toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
  });

  it('marks the dashboard next visit as out of date when a refresh fails', async () => {
    serve([nextVisit]);
    renderWithProviders(<PatientDashboardPage />);
    expect(await screen.findByText('Next: 05 Jan 2027 at 10:00 AM')).toBeInTheDocument();
    expect(screen.queryByText('May be out of date')).toBeNull();

    serveWithoutUpcoming();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Dashboard' }));
    expect(await screen.findByText('May be out of date')).toBeInTheDocument();
    expect(
      screen.getByText(/upcoming appointments could not be refreshed; those shown were loaded/),
    ).toBeInTheDocument();
    expect(screen.getByText('Could not refresh: may be out of date')).toBeInTheDocument();
    expect(screen.queryByText('Next: 05 Jan 2027 at 10:00 AM')).toBeNull();

    // A refresh that works clears the warning.
    serve([nextVisit]);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByText('May be out of date')).toBeNull());
    expect(screen.queryByText(/could not be refreshed/)).toBeNull();
  });

  it('shows no error when both lists load', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(
        url === 'patient-portal/appointments'
          ? { data: { status: 'success', data: [] } }
          : { data: {} },
      ),
    );
    renderWithProviders(<PatientAppointmentsPage />);
    expect(await screen.findByText('No upcoming appointments')).toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
  });
});
