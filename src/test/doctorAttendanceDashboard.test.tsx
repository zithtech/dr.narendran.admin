import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { attendanceStats, type MyAttendanceRecord } from '../pages/attendance/attendanceStats';
import DoctorAttendancePage from '../pages/attendance/DoctorAttendancePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const day = (date: string, status: string, more: Partial<MyAttendanceRecord> = {}) => ({
  id: date,
  date,
  shift_name: 'Morning Shift',
  check_in_time: `${date}T03:30:00.000Z`,
  check_out_time: `${date}T12:30:00.000Z`,
  total_working_minutes: 480,
  overtime_minutes: 0,
  status,
  ...more,
});
const history: MyAttendanceRecord[] = [
  day('2026-12-04', 'PRESENT', { overtime_minutes: 45 }),
  day('2026-12-03', 'LATE'),
  day('2026-12-02', 'ABSENT', {
    check_in_time: null,
    check_out_time: null,
    total_working_minutes: 0,
  }),
  day('2026-12-01', 'HALF_DAY', { total_working_minutes: 240 }),
];

const get = vi.mocked(api.get);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  get.mockImplementation((url: string) =>
    Promise.resolve({
      data: {
        data:
          url === 'attendance/my-history'
            ? { history, kpis: {} }
            : url === 'attendance/today-status'
              ? { elapsedWorkingMinutes: 125, punches: [] }
              : [],
      },
    }),
  );
});

const openDashboard = async () => {
  renderWithProviders(<DoctorAttendancePage />, {
    initialEntries: ['/doctor/attendance?tab=dashboard'],
  });
  await screen.findByText('4 Dec 2026');
};

const stat = (label: string) =>
  within(screen.getByRole('list', { name: 'Attendance summary' }))
    .getByText(label)
    .closest('li')!;

describe('Doctor Attendance dashboard', () => {
  it('lists the days of the month with the figures above them', async () => {
    await openDashboard();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Doctor Attendance' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(5);
    expect(stat("Today's duty")).toHaveTextContent('2h 05m');
    expect(stat('Days present')).toHaveTextContent('2');
    expect(screen.getAllByText('Not checked in').length).toBeGreaterThan(0);
  });

  it('filters by status from a card, and shows every day again on a second click', async () => {
    await openDashboard();
    const card = () => within(stat('Absent')).getByRole('button');
    fireEvent.click(card());
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2));
    expect(screen.getByText('2 Dec 2026')).toBeInTheDocument();
    fireEvent.click(card());
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(5));
  });

  it('reports a history that cannot be loaded', async () => {
    get.mockImplementation((url: string) =>
      url === 'attendance/my-history'
        ? Promise.reject(new Error('Server is down'))
        : Promise.resolve({ data: { data: null } }),
    );
    renderWithProviders(<DoctorAttendancePage />, {
      initialEntries: ['/doctor/attendance?tab=dashboard'],
    });
    expect(await screen.findByText(/Server is down/)).toBeInTheDocument();
  });

  it('switches to the Check In / Out tab', async () => {
    await openDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Check In / Out' }));
    expect(await screen.findByText('CURRENT DUTY SHIFT')).toBeInTheDocument();
  });
});

describe('attendance figures', () => {
  it('counts late days as present and adds up hours and overtime', () => {
    const items = attendanceStats(history, null, '', vi.fn());
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(byId.today?.value).toBeNull();
    expect(byId.today?.note).toBe('Not available');
    expect(byId.present?.value).toBe(2);
    expect(byId.late?.note).toBe('50% of days present');
    expect(byId.hours?.value).toBe(1200);
    expect(byId.hours?.note).toBe('45m overtime');
  });
});
