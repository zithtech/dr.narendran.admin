import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AdminAttendancePage from '../pages/attendance/AdminAttendancePage';
import {
  adminAttendanceStats,
  type DashboardStats,
} from '../pages/attendance/adminAttendanceStats';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const today = new Date().toISOString().slice(0, 10);
const at = (h: number, m = 0) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const stats: DashboardStats = {
  date: today,
  total_doctors: 4,
  active_doctors_on_duty: 3,
  total_staff: 6,
  active_staff_on_duty: 4,
  late_arrivals_today: 1,
  absent_today: 2,
  on_leave_today: 1,
  department_breakdown: [{ department: 'Oncology', total: 4, present: 3, percentage: 75 }],
  recent_punches: [],
};

const record = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id,
  user_id: `u-${id}`,
  user_name: name,
  user_role: 'Nurse',
  department: 'Ward A',
  user_type: 'STAFF',
  date: today,
  check_in_time: at(9),
  check_out_time: at(17),
  total_working_minutes: 450,
  total_break_minutes: 30,
  overtime_minutes: 0,
  status: 'PRESENT',
  check_in_method: 'WEB',
  is_manual_entry: false,
  punches: [
    { id: `${id}-1`, punch_type: 'IN', punched_at: at(9) },
    { id: `${id}-2`, punch_type: 'BREAK_START', punched_at: at(13) },
    { id: `${id}-3`, punch_type: 'BREAK_END', punched_at: at(13, 30) },
    { id: `${id}-4`, punch_type: 'OUT', punched_at: at(17) },
  ],
  ...more,
});
const records = [
  record('r1', 'Lakshmi N'),
  record('r2', 'Dr. Asha Menon', { user_type: 'DOCTOR', status: 'LATE', user_role: 'Oncologist' }),
];

const get = vi.mocked(api.get);
const recordCalls = () =>
  get.mock.calls.filter(([url]) => url === 'attendance/admin/records').map(([, cfg]) => cfg);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem('adminRole', 'SUPER_ADMIN');
  get.mockImplementation((url: string, cfg?: { params?: unknown }) => {
    if (url.startsWith('attendance/admin/dashboard')) {
      return Promise.resolve({ data: { data: stats } });
    }
    if (url === 'attendance/admin/records') {
      const status = (cfg?.params as Record<string, unknown> | undefined)?.status;
      const rows = records.filter((r) => !status || r.status === status);
      return Promise.resolve({ data: { data: { records: rows, total: rows.length } } });
    }
    if (url === 'attendance/today-status') {
      return Promise.resolve({ data: { data: { user: { userType: 'ADMIN', role: 'ADMIN' } } } });
    }
    if (url === 'attendance/my-history') {
      return Promise.resolve({ data: { data: { history: [], kpis: {} } } });
    }
    return Promise.resolve({ data: { data: [] } });
  });
});

const stat = (label: string) =>
  within(screen.getByRole('list', { name: 'Attendance summary' }))
    .getByText(label)
    .closest('li')!;

describe('Attendance & Shifts', () => {
  it('shows the day on the dashboard with the department panel', async () => {
    renderWithProviders(<AdminAttendancePage />, { initialEntries: ['/attendance'] });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Attendance & Shifts' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(stat('Doctors on duty')).toHaveTextContent('3'));
    expect(stat('Attendance rate')).toHaveTextContent('70%');
    expect(screen.getByText('Oncology')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage Attendance' })).toBeInTheDocument();
  });

  it('lists the day’s records and narrows them from a card', async () => {
    renderWithProviders(<AdminAttendancePage />, {
      initialEntries: ['/attendance?tab=manage'],
    });
    expect(await screen.findByText('Lakshmi N')).toBeInTheDocument();
    expect(recordCalls()[0]?.params).toMatchObject({ date: expect.any(String) });
    await waitFor(() => expect(stat('Late arrivals')).toHaveTextContent('1'));
    fireEvent.click(within(stat('Late arrivals')).getByRole('button'));
    await waitFor(() => expect(recordCalls().at(-1)?.params).toMatchObject({ status: 'LATE' }));
    await waitFor(() => expect(screen.queryByText('Lakshmi N')).not.toBeInTheDocument());
    expect(screen.getByText('Dr. Asha Menon')).toBeInTheDocument();
  });

  it('opens a member’s sessions in a drawer', async () => {
    renderWithProviders(<AdminAttendancePage />, {
      initialEntries: ['/attendance?tab=manage'],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Sessions of Lakshmi N' }));
    const sessions = within(await screen.findByRole('list', { name: 'Sessions' }));
    expect(sessions.getByText('Session 1')).toBeInTheDocument();
    expect(sessions.getByText('Break')).toBeInTheDocument();
    expect(sessions.getByText('Session 2')).toBeInTheDocument();
  });
});

describe('attendance & shifts figures', () => {
  it('selects a card and clears it on a second click', () => {
    const onChange = vi.fn();
    const items = adminAttendanceStats(stats, { status: 'LATE', role: '' }, onChange);
    const late = items.find((i) => i.id === 'late')!;
    expect(late.selected).toBe(true);
    late.onSelect?.();
    expect(onChange).toHaveBeenCalledWith({ status: '', role: '' });
    items.find((i) => i.id === 'doctors')!.onSelect?.();
    expect(onChange).toHaveBeenLastCalledWith({ status: '', role: 'DOCTOR' });
  });

  it('leaves the figures unknown until the day is loaded', () => {
    expect(
      adminAttendanceStats(null, { status: '', role: '' }, vi.fn()).every((i) => i.value === null),
    ).toBe(true);
  });
});
