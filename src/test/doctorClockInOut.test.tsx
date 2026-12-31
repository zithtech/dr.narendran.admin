import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clockStats, type MyAttendanceRecord } from '../pages/attendance/attendanceStats';
import DoctorAttendancePage from '../pages/attendance/DoctorAttendancePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const day = (date: string, more: Partial<MyAttendanceRecord> = {}) => ({
  id: date,
  date,
  check_in_time: `${date}T03:30:00.000Z`,
  check_out_time: `${date}T12:30:00.000Z`,
  total_working_minutes: 480,
  overtime_minutes: 0,
  status: 'PRESENT',
  ...more,
});
const punch = (date: string, type: string, time: string) => ({
  id: `${date}-${type}-${time}`,
  punch_type: type,
  punched_at: `${date}T${time}:00.000Z`,
});
const history = [
  {
    ...day('2026-12-04', { total_break_minutes: 30 }),
    punches: [
      punch('2026-12-04', 'IN', '03:30'),
      punch('2026-12-04', 'BREAK_START', '07:00'),
      punch('2026-12-04', 'BREAK_END', '07:30'),
      punch('2026-12-04', 'OUT', '12:30'),
    ],
  },
  day('2026-12-03', { status: 'LATE' }),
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
              ? { elapsedWorkingMinutes: 0, punches: [] }
              : [],
      },
    }),
  );
});

const openClock = async () => {
  renderWithProviders(<DoctorAttendancePage />, {
    initialEntries: ['/doctor/attendance?tab=check-in'],
  });
  await screen.findByText('4 Dec 2026');
};

describe('Doctor Attendance Check In / Out', () => {
  it('keeps the duty card above the figures and the list of days', async () => {
    await openClock();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Doctor Attendance' }),
    ).toBeInTheDocument();
    expect(screen.getByText('CURRENT DUTY SHIFT')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Work hours' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('30m')).toBeInTheDocument();
  });

  it("opens a day's sessions and breaks in a drawer", async () => {
    await openClock();
    fireEvent.click(screen.getByRole('button', { name: 'Sessions of 4 Dec 2026' }));
    const drawer = await screen.findByRole('dialog');
    const sessions = within(drawer).getByRole('list', { name: 'Sessions' });
    expect(within(sessions).getAllByRole('listitem')).toHaveLength(3);
    expect(within(sessions).getByText('Session 1')).toBeInTheDocument();
    expect(within(sessions).getByText('Break')).toBeInTheDocument();
    expect(within(sessions).getByText('Session 2')).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close details' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lays a day out in the section drawer with a menu', async () => {
    await openClock();
    fireEvent.click(screen.getByRole('button', { name: 'Sessions of 4 Dec 2026' }));
    const drawer = await screen.findByRole('dialog', { name: '4 Dec 2026' });
    expect(drawer).toHaveClass('sd-drawer');
    const menu = within(drawer).getByRole('navigation', { name: 'Day sessions sections' });
    expect(
      within(menu)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Overview', 'Hours', 'Sessions3']);
    expect(within(drawer).getByText('Sessions & breaks (3)')).toBeInTheDocument();
    expect(within(drawer).queryByRole('region', { name: 'Needs attention' })).toBeNull();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close details' }));
  });

  it('flags a past day with no clock out in the section drawer', async () => {
    const open = day('2026-12-02', { check_out_time: null, total_working_minutes: 0 });
    get.mockImplementation((url: string) =>
      Promise.resolve({
        data: {
          data:
            url === 'attendance/my-history'
              ? { history: [...history, open], kpis: {} }
              : url === 'attendance/today-status'
                ? { elapsedWorkingMinutes: 0, punches: [] }
                : [],
        },
      }),
    );
    await openClock();
    fireEvent.click(screen.getByText('2 Dec 2026'));
    const drawer = await screen.findByRole('dialog', { name: '2 Dec 2026' });
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('1 item needs attention');
    expect(bar).toHaveTextContent('No clock out recorded');
    expect(within(drawer).getAllByText('Not checked out').length).toBeGreaterThan(0);
  });

  it('switches to the Dashboard tab', async () => {
    await openClock();
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByRole('list', { name: 'Attendance summary' })).toBeInTheDocument();
  });
});

describe('work hour figures', () => {
  it("adds up this week's and month's hours, counting today's running duty", () => {
    // Friday 4 Dec 2026: the week runs from Sunday 29 Nov.
    const items = clockStats(
      [
        day('2026-11-30', { total_working_minutes: 300 }),
        day('2026-12-02', { overtime_minutes: 60 }),
        day('2026-12-03', { total_working_minutes: 0, status: 'ABSENT' }),
      ],
      120,
      (r) => (r.date === '2026-12-02' ? 20 : 0),
      new Date(2026, 11, 4, 10),
    );
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(byId.week?.value).toBe(300 + 480 + 120);
    expect(byId.month?.value).toBe(480 + 120);
    expect(byId.days?.value).toBe(2);
    expect(byId.average?.value).toBe(300);
    expect(byId.overtime?.value).toBe(60);
    expect(byId.breaks?.value).toBe(20);
  });
});
