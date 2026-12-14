import { fireEvent, screen, within } from '@testing-library/react';
import dayjs from 'dayjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AdminAttendancePage from '../pages/attendance/AdminAttendancePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { patch: ReturnType<typeof vi.fn> }).patch = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

describe('Attendance Break Duration & Session Display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    localStorage.setItem('adminToken', 'test-jwt-token');

    const todayStr = dayjs().format('YYYY-MM-DD');
    const tIn = `${todayStr}T08:30:00.000Z`;
    const bStart = `${todayStr}T09:00:00.000Z`;
    const bEnd = `${todayStr}T09:15:00.000Z`;

    const punches = [
      { id: 'p1', punch_type: 'IN', punched_at: tIn },
      { id: 'p2', punch_type: 'BREAK_START', punched_at: bStart },
      { id: 'p3', punch_type: 'BREAK_END', punched_at: bEnd },
    ];

    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'attendance/today-status') {
        return Promise.resolve({
          data: {
            data: {
              isCheckedIn: true,
              isOnBreak: false,
              elapsedWorkingMinutes: 115,
              punches,
              record: {
                id: 'rec-today',
                date: todayStr,
                check_in_time: tIn,
                check_out_time: null,
                total_working_minutes: 0,
                total_break_minutes: 15,
                status: 'PRESENT',
              },
              user: { id: 'u1', name: 'Admin User', role: 'ADMIN', userType: 'ADMIN' },
            },
          },
        });
      }
      if (url === 'attendance/my-history') {
        return Promise.resolve({
          data: {
            data: {
              history: [
                {
                  id: 'rec-today',
                  user_id: 'u1',
                  user_type: 'ADMIN',
                  date: todayStr,
                  check_in_time: tIn,
                  check_out_time: null,
                  total_working_minutes: 0,
                  total_break_minutes: 15,
                  status: 'LATE',
                  punches,
                },
              ],
              kpis: {},
            },
          },
        });
      }
      return Promise.resolve({ data: { data: { records: [], total: 0 } } });
    });
  });

  it('displays break duration and Break + resumed Session 2 rows after resuming from a break', async () => {
    renderWithProviders(<AdminAttendancePage defaultTab="check-in" />);

    expect(await screen.findByText('0h 15m')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    // The day's sessions open in a drawer.
    fireEvent.click(await screen.findByRole('button', { name: /^Sessions of / }));
    const sessions = within(await screen.findByRole('list', { name: 'Sessions' }));
    expect(sessions.getByText('Break')).toBeInTheDocument();
    expect(sessions.getByText('Session 1')).toBeInTheDocument();
    expect(sessions.getByText('Session 2')).toBeInTheDocument();
    expect(sessions.getByText('15m')).toBeInTheDocument();
  });
});

