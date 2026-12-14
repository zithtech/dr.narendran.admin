import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DoctorTodayAppointments from '../pages/DoctorTodayAppointments';
import { scheduleStats } from '../pages/scheduleStats';
import type { AppointmentStatus, DoctorScheduleSummary } from '../types/appointment';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock('../services/aiPrescriptionService', () => ({
  fetchMedicinesCatalog: vi.fn().mockResolvedValue([]),
  searchMedicinesCatalog: vi.fn().mockResolvedValue([]),
}));

const appointment = (
  id: string,
  patientName: string,
  time: string,
  status: AppointmentStatus,
  doctorId: string,
) => ({
  id,
  patientId: `patient-${id}`,
  patientName,
  patientPhone: '9000000000',
  doctorId,
  scheduledStart: `2026-11-30T${time}:00.000Z`,
  scheduledEnd: `2026-11-30T${time}:00.000Z`,
  date: 'Nov 30, 2026',
  time,
  tokenNumber: `#${id}`,
  purpose: 'Consultation',
  status,
  createdAt: '2026-11-01T00:00:00.000Z',
});

const doctor = (
  id: string,
  name: string,
  appointments: DoctorScheduleSummary['appointments'],
): DoctorScheduleSummary => ({
  id,
  name,
  specialization: `Speciality of ${id}`,
  branchName: `Branch of ${id}`,
  stats: { total: appointments.length, scheduled: 0, completed: 0, cancelled: 0 },
  appointments,
});

const DOCTORS = [
  doctor('doc-1', 'Dr. First', [
    appointment('11', 'Zara Demo (PA_011)', '09:30', 'scheduled', 'doc-1'),
    appointment('12', 'Adam Demo', '10:00', 'completed', 'doc-1'),
  ]),
  doctor('doc-2', 'Dr. Second', [appointment('21', 'Mia Demo', '08:00', 'rescheduled', 'doc-2')]),
  doctor('doc-3', 'Dr. Free', []),
];

const scheduleCalls = () =>
  vi.mocked(api.get).mock.calls.filter(([url]) => url === 'appointments/doctor-schedules');
const answer = (doctors: DoctorScheduleSummary[]) => ({
  data: { status: 'success', data: { date: '', totalAppointments: 0, doctors } },
});

/** Doctor headings and patient names of the table, top to bottom. */
const tableOrder = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .map((row) => /Dr\. (First|Second|Free)|(Zara|Adam|Mia) Demo/.exec(row.textContent)?.[0])
    .filter((name) => name !== undefined);

/** The rows that repeat the column headings under a doctor. */
const columnRows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .filter((row) => row.closest('tbody') && row.textContent.startsWith('Time & token'));

async function openPage() {
  renderWithProviders(<DoctorTodayAppointments />);
  await screen.findByText('Dr. First');
}

describe("Today's Schedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(url.includes('doctor-schedules') ? answer(DOCTORS) : { data: [] }),
    );
  });

  it('shows the day as figures and lists the appointments under their doctor', async () => {
    await openPage();

    expect(screen.getByRole('heading', { name: "Today's Schedule" })).toBeInTheDocument();
    expect(screen.getByTestId('workspace-count')).toHaveTextContent('3');
    const summary = screen.getByRole('list', { name: 'Schedule summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);

    expect(tableOrder()).toEqual(['Dr. First', 'Zara Demo', 'Adam Demo', 'Dr. Second', 'Mia Demo']);
    expect(screen.getByText('Speciality of doc-1')).toBeInTheDocument();
    expect(screen.getByText('Branch of doc-1')).toBeInTheDocument();
    expect(screen.getByText('PA_011')).toBeInTheDocument();
    for (const name of [
      /time & token/i,
      /patient/i,
      /contact/i,
      /purpose/i,
      /status/i,
      /actions/i,
    ]) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
  });

  it('sorts inside each doctor and keeps the doctors in place', async () => {
    await openPage();
    // Every doctor's row of headings sorts the whole day.
    fireEvent.click(screen.getAllByRole('button', { name: 'Patient' })[1]!);
    expect(tableOrder()).toEqual(['Dr. First', 'Adam Demo', 'Zara Demo', 'Dr. Second', 'Mia Demo']);
  });

  it('shows the column headings under each doctor and folds a doctor away', async () => {
    await openPage();
    expect(columnRows()).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Hide 2 rows of Dr. First' }));
    expect(tableOrder()).toEqual(['Dr. First', 'Dr. Second', 'Mia Demo']);
    expect(columnRows()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Show 2 rows of Dr. First' }));
    expect(tableOrder()).toEqual(['Dr. First', 'Zara Demo', 'Adam Demo', 'Dr. Second', 'Mia Demo']);
  });

  it('searches by doctor and hides the doctors without a match', async () => {
    await openPage();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'dr. second' } });
    expect(tableOrder()).toEqual(['Dr. Second', 'Mia Demo']);
  });

  it('lists doctors without appointments on request, also when nobody has any', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('doctor-schedules') ? answer([doctor('doc-3', 'Dr. Free', [])]) : { data: [] },
      ),
    );
    renderWithProviders(<DoctorTodayAppointments />);

    expect(await screen.findByText(/^No appointments on \w{3},/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /doctors without appointments/i }));
    expect(screen.getByText('Dr. Free')).toBeInTheDocument();
    expect(screen.getByText('No appointments on this day')).toBeInTheDocument();
  });

  it('opens the booking form for the doctor whose Book button is pressed', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Book for Dr. Second' }));
    expect(await screen.findByText('Schedule New Appointment')).toBeInTheDocument();
  });

  it('steps through the days and returns to today', async () => {
    await openPage();
    const dateInput = screen.getByLabelText<HTMLInputElement>('Date');
    const today = dateInput.value;
    expect(scheduleCalls()).toHaveLength(1);
    expect(scheduleCalls()[0]?.[1]).toEqual({ params: { date: today } });

    fireEvent.click(screen.getByTitle('Previous Day'));
    expect(dateInput.value < today).toBe(true);
    // Yesterday's rows are not here yet, so today's must not stand under the new date.
    expect(screen.queryByText('Dr. First')).not.toBeInTheDocument();
    await screen.findByText('Dr. First');
    expect(scheduleCalls()[1]?.[1]).toEqual({ params: { date: dateInput.value } });

    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(dateInput.value).toBe(today);
    await screen.findByText('Dr. First');
  });

  it('ignores the late answer for a day that was left', async () => {
    await openPage();
    let answerLate: (value: unknown) => void = () => undefined;
    vi.mocked(api.get).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerLate = resolve;
        }),
    );
    fireEvent.click(screen.getByTitle('Previous Day'));
    fireEvent.click(screen.getByTitle('Next Day'));
    await screen.findByText('Dr. First');

    answerLate(answer([doctor('doc-9', 'Dr. Late', [DOCTORS[0]!.appointments[0]!])]));
    await waitFor(() => expect(scheduleCalls()).toHaveLength(3));
    expect(screen.getByText('Dr. First')).toBeInTheDocument();
    expect(screen.queryByText('Dr. Late')).not.toBeInTheDocument();
  });

  it('shows the error and no figures when the day cannot be loaded', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      url.includes('doctor-schedules')
        ? Promise.reject(new Error('Server is down'))
        : Promise.resolve({ data: [] }),
    );
    renderWithProviders(<DoctorTodayAppointments />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Schedule summary' })).not.toBeInTheDocument();
  });
});

describe('scheduleStats', () => {
  it('counts the day', () => {
    const stats = scheduleStats(DOCTORS, new Date('2026-11-30T09:00:00.000Z'));
    expect(stats.map((s) => [s.id, s.value, s.note])).toEqual([
      ['total', 3, '3 patients'],
      ['doctors', 2, '1 without appointments'],
      ['scheduled', 2, '1 still to come'],
      ['completed', 1, '33% of the day'],
      ['cancelled', 0, '0 no-show'],
      ['overdue', 1, 'Time passed, still open'],
    ]);
  });
});
