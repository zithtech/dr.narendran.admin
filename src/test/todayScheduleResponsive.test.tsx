import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DoctorTodayAppointments from '../pages/DoctorTodayAppointments';
import { firstVisit, visitsOf } from '../pages/schedule/visits';
import type { AppointmentStatus, DoctorScheduleSummary } from '../types/appointment';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const access = vi.hoisted(() => ({ update: true }));
vi.mock('../context/PermissionContext', async (original) => ({
  ...(await original<object>()),
  usePermission: () => ({
    canCreate: () => true,
    canView: () => true,
    canUpdate: () => access.update,
    canDelete: () => access.update,
    roleName: 'ADMIN',
  }),
}));

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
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
  patientRecordId: `record-${id}`,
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
  doctor('doc-1', 'Dr. Dr First', [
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

/** Patient names of the list, top to bottom. */
const names = () => {
  const list = screen.getByRole('region', { name: 'Appointments of the day' });
  return within(list)
    .queryAllByRole('listitem')
    .map((row) => row.querySelector('b')?.textContent);
};
const row = (name: string) => screen.getByRole('button', { name: new RegExp(`${name}.*Dr\\.`) });
const detail = (name: string) => screen.findByRole('region', { name: `Appointment of ${name}` });
const loaded = () => screen.findByText(/^Showing \d of/);

async function openPage() {
  renderWithProviders(<DoctorTodayAppointments />);
  await loaded();
}

describe("Today's Schedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.update = true;
    localStorage.clear();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(url.includes('doctor-schedules') ? answer(DOCTORS) : { data: [] }),
    );
  });

  it('lists the day in order of time beside one appointment', async () => {
    await openPage();
    expect(screen.getByRole('heading', { name: "Today's Schedule" })).toBeInTheDocument();
    expect(screen.getByTestId('workspace-count')).toHaveTextContent('3');
    expect(names()).toEqual(['Mia Demo', 'Zara Demo', 'Adam Demo']);
    expect(screen.getByText('Showing 3 of 3 appointments')).toBeInTheDocument();

    fireEvent.click(row('Zara Demo'));
    const shown = within(await detail('Zara Demo'));
    expect(shown.getByText('09:30 · Token #11')).toBeInTheDocument();
    // Stored as "Dr First"; the title is not repeated.
    expect(shown.getByText('Dr. First')).toBeInTheDocument();
    expect(shown.getByText('Branch of doc-1')).toBeInTheDocument();
    expect(shown.getByRole('link', { name: 'Open patient record' })).toHaveAttribute(
      'href',
      '/patients/record-11',
    );
  });

  it('filters by status chip and by search', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Completed 1' }));
    expect(names()).toEqual(['Adam Demo']);
    fireEvent.click(screen.getByRole('button', { name: 'All 3' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'dr. second' } });
    expect(names()).toEqual(['Mia Demo']);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody' } });
    expect(screen.getByText('No appointments match your search.')).toBeInTheDocument();
  });

  it('checks a patient in and then offers the consultation', async () => {
    await openPage();
    fireEvent.click(row('Zara Demo'));
    const checkedIn = [
      doctor('doc-1', 'Dr. First', [
        { ...DOCTORS[0]!.appointments[0]!, checkedInAt: '2026-11-30T09:20:00.000Z' },
      ]),
    ];
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    vi.mocked(api.get).mockResolvedValue(answer(checkedIn));
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));

    await screen.findByRole('button', { name: 'Undo check-in' });
    expect(api.post).toHaveBeenCalledWith('appointments/11/visit-step', { action: 'check_in' });
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start consultation' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Checked in 1' })).toBeInTheDocument();
  });

  it('asks before completing a visit, because the patient is notified', async () => {
    vi.mocked(api.get).mockResolvedValue(
      answer([
        doctor('doc-1', 'Dr. First', [
          { ...DOCTORS[0]!.appointments[0]!, consultationStartedAt: '2026-11-30T09:40:00.000Z' },
        ]),
      ]),
    );
    vi.mocked(api.patch).mockResolvedValue({ data: {} });
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Complete visit' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Zara Demo will be notified');
    expect(api.patch).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Complete visit' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('appointments/11/complete', {}));
  });

  it('only offers the steps on the day itself', async () => {
    await openPage();
    fireEvent.click(screen.getByTitle('Next Day'));
    await loaded();
    fireEvent.click(row('Zara Demo'));
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Complete visit' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeInTheDocument();
  });

  it('saves a note when its field is left, also when it is changed back', async () => {
    vi.mocked(api.put).mockResolvedValue({ data: {} });
    await openPage();
    fireEvent.click(row('Zara Demo'));
    const field = screen.getByLabelText('Notes');
    fireEvent.blur(field);
    expect(api.put).not.toHaveBeenCalled();

    for (const note of ['Needs a wheelchair', '']) {
      fireEvent.change(field, { target: { value: note } });
      fireEvent.blur(field);
      await screen.findByText('Saved');
      expect(api.put).toHaveBeenLastCalledWith('appointments/11/staff-note', { note });
    }
    expect(api.put).toHaveBeenCalledTimes(2);
  });

  it('keeps a note that could not be saved', async () => {
    vi.mocked(api.put).mockRejectedValue(new Error('Server is down'));
    await openPage();
    fireEvent.click(row('Zara Demo'));
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Call first' } });
    fireEvent.blur(screen.getByLabelText('Notes'));
    await screen.findByText('Not saved');
    fireEvent.click(row('Mia Demo'));
    expect(screen.getByLabelText('Notes')).toHaveValue('');
    fireEvent.click(row('Zara Demo'));
    expect(screen.getByLabelText('Notes')).toHaveValue('Call first');
  });

  it('offers no changes without the permission', async () => {
    access.update = false;
    await openPage();
    fireEvent.click(row('Zara Demo'));
    for (const name of ['Check in', 'Start consultation', 'Reschedule', 'Cancel appointment']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByLabelText('Notes')).toHaveAttribute('readonly');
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
    expect(names()).toEqual([]);
    await loaded();
    expect(scheduleCalls()[1]?.[1]).toEqual({ params: { date: dateInput.value } });

    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(dateInput.value).toBe(today);
    await loaded();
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
    await loaded();

    answerLate(answer([doctor('doc-9', 'Dr. Late', [DOCTORS[0]!.appointments[0]!])]));
    await waitFor(() => expect(scheduleCalls()).toHaveLength(3));
    expect(names()).toHaveLength(3);
    expect(screen.queryByText('Dr. Late')).not.toBeInTheDocument();
  });

  it('shows the error and no list when the day cannot be loaded', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      url.includes('doctor-schedules')
        ? Promise.reject(new Error('Server is down'))
        : Promise.resolve({ data: [] }),
    );
    renderWithProviders(<DoctorTodayAppointments />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});

describe('firstVisit', () => {
  it('prefers whoever is waiting, then the next one still to come', () => {
    const visits = visitsOf(DOCTORS);
    const at = (time: string) => new Date(`2026-11-30T${time}:00.000Z`).getTime();
    expect(firstVisit(visits, at('09:00'))?.id).toBe('11');
    // All passed or completed: the first of the day.
    expect(firstVisit(visits, at('12:00'))?.id).toBe('21');
    const waiting = visits.map((v) => (v.id === '21' ? { ...v, checkedInAt: 'now' } : v));
    expect(firstVisit(waiting, at('09:00'))?.id).toBe('21');
  });
});
