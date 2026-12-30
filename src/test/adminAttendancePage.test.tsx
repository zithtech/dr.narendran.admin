import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import dayjs from 'dayjs';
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

const today = dayjs().format('YYYY-MM-DD');
const localDay = (back: number) => dayjs().subtract(back, 'day').format('YYYY-MM-DD');
const oneDay = { from: today, to: today };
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
    expect(recordCalls()[0]?.params).toMatchObject({
      startDate: localDay(0),
      endDate: localDay(0),
    });
    await waitFor(() => expect(stat('Late arrivals')).toHaveTextContent('1'));
    fireEvent.click(within(stat('Late arrivals')).getByRole('button'));
    await waitFor(() => expect(recordCalls().at(-1)?.params).toMatchObject({ status: 'LATE' }));
    await waitFor(() => expect(screen.queryByText('Lakshmi N')).not.toBeInTheDocument());
    expect(screen.getByText('Dr. Asha Menon')).toBeInTheDocument();
  });

  it('shows and exports the chosen date range', async () => {
    vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(window.URL, 'revokeObjectURL').mockImplementation(() => undefined);
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      fileName = this.download;
    });
    renderWithProviders(<AdminAttendancePage />, {
      initialEntries: ['/attendance?tab=manage'],
    });
    await screen.findByText('Lakshmi N');
    fireEvent.mouseDown(screen.getAllByPlaceholderText('From')[0]!);
    fireEvent.click(screen.getAllByPlaceholderText('From')[0]!);
    fireEvent.click(await screen.findByText('Last 7 days'));

    const range = { startDate: localDay(6), endDate: localDay(0) };
    await waitFor(() => expect(recordCalls().at(-1)?.params).toMatchObject(range));
    expect(
      get.mock.calls.filter(([url]) => url === 'attendance/admin/dashboard').at(-1)?.[1],
    ).toMatchObject({ params: range });
    await waitFor(() => expect(stat('Attendance rate')).toHaveTextContent('Daily average'));

    fireEvent.click(screen.getAllByRole('button', { name: /export csv/i })[0]!);
    await waitFor(() =>
      expect(fileName).toBe(`attendance_report_${range.startDate}_to_${range.endDate}.csv`),
    );
    expect(get.mock.calls.find(([url]) => url === 'attendance/admin/export')?.[1]).toMatchObject({
      params: range,
    });
  });

  it('gives a doctor only their own Check In and Dashboard, never the admin view', async () => {
    localStorage.setItem('adminRole', 'Doctor');
    get.mockImplementation((url: string) => {
      if (url === 'attendance/today-status') {
        return Promise.resolve({
          data: { data: { user: { userType: 'DOCTOR', role: 'Doctor', name: 'Dr. Asha' } } },
        });
      }
      if (url === 'attendance/my-history') {
        return Promise.resolve({ data: { data: { history: [], kpis: {} } } });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    renderWithProviders(<AdminAttendancePage />, { initialEntries: ['/attendance'] });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Doctor Attendance' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(get.mock.calls.some(([url]) => url === 'attendance/today-status')).toBe(true),
    );
    const tabs = within(screen.getByRole('group', { name: 'Attendance sections' }));
    expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Dashboard',
      'Check In / Out',
    ]);
    expect(tabs.getByRole('button', { name: 'Check In / Out' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(tabs.getByRole('button', { name: 'Dashboard' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Doctor Attendance' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Attendance & Shift Management')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Attendance & Shifts' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Manage Attendance' })).toBeNull();
    // Nothing hospital-wide is loaded for a doctor.
    expect(get.mock.calls.map(([url]) => url)).not.toContainEqual(
      expect.stringContaining('attendance/admin/'),
    );
  });

  it('shows the new personal layout when the server reports the login as staff', async () => {
    // e.g. a doctor whose role is named "Consultant" and has no linked doctor profile.
    localStorage.setItem('adminRole', 'Consultant');
    get.mockImplementation((url: string) => {
      if (url === 'attendance/today-status') {
        return Promise.resolve({
          data: { data: { user: { userType: 'STAFF', role: 'Consultant', name: 'Dr. Ravi' } } },
        });
      }
      if (url === 'attendance/my-history') {
        return Promise.resolve({ data: { data: { history: [], kpis: {} } } });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    renderWithProviders(<AdminAttendancePage />, {
      initialEntries: ['/attendance?tab=dashboard'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My Attendance' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Attendance summary' })).toBeInTheDocument();
    expect(screen.queryByText('Attendance & Shift Management')).toBeNull();
    expect(screen.queryByText('Personal Duty & Attendance Logs')).toBeNull();
    const tabs = within(screen.getByRole('group', { name: 'Attendance sections' }));
    expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Dashboard',
      'Check In / Out',
    ]);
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
  it('lays a record out in the section drawer and edits it', async () => {
    renderWithProviders(<AdminAttendancePage />, {
      initialEntries: ['/attendance?tab=manage'],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Sessions of Lakshmi N' }));
    const drawer = await screen.findByRole('dialog', { name: 'Lakshmi N' });
    expect(drawer).toHaveClass('sd-drawer');
    const menu = within(drawer).getByRole('navigation', { name: 'Attendance record sections' });
    expect(
      within(menu)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Overview', 'Hours', 'Sessions3']);
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('1 item needs attention');
    expect(bar).toHaveTextContent('No shift set');
    expect(within(drawer).getByText('Web')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Edit record' }));
    expect(await screen.findByText('Edit Attendance Record')).toBeInTheDocument();
  });

  it('deletes a record from the section drawer', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    renderWithProviders(<AdminAttendancePage />, {
      initialEntries: ['/attendance?tab=manage'],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Sessions of Lakshmi N' }));
    const drawer = await screen.findByRole('dialog', { name: 'Lakshmi N' });
    const before = recordCalls().length;
    fireEvent.click(within(drawer).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete attendance record?' });
    fireEvent.click(within(confirm).getByRole('button', { name: /delete/i }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('attendance/admin/records/r1'));
    expect(await screen.findByText('Attendance record deleted')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Lakshmi N' })).toBeNull());
    await waitFor(() => expect(recordCalls().length).toBeGreaterThan(before));
  });
});

describe('attendance & shifts figures', () => {
  it('selects a card and clears it on a second click', () => {
    const onChange = vi.fn();
    const items = adminAttendanceStats(stats, oneDay, { status: 'LATE', role: '' }, onChange);
    const late = items.find((i) => i.id === 'late')!;
    expect(late.selected).toBe(true);
    late.onSelect?.();
    expect(onChange).toHaveBeenCalledWith({ status: '', role: '' });
    items.find((i) => i.id === 'doctors')!.onSelect?.();
    expect(onChange).toHaveBeenLastCalledWith({ status: '', role: 'DOCTOR' });
  });

  it('averages the rate over the days of a range that have started', () => {
    const rate = (from: string, to: string) =>
      adminAttendanceStats(
        { ...stats, attended_days: 10 },
        { from, to },
        { status: '', role: '' },
        vi.fn(),
      ).find((i) => i.id === 'rate')!.value;
    // 10 members over 2 started days; the 5 days still to come don't count.
    expect(rate(localDay(1), localDay(-5))).toBe(50);
    expect(rate(localDay(-1), localDay(-5))).toBeNull();
  });

  it('leaves the figures unknown until the day is loaded', () => {
    expect(
      adminAttendanceStats(null, oneDay, { status: '', role: '' }, vi.fn()).every(
        (i) => i.value === null,
      ),
    ).toBe(true);
  });
});
