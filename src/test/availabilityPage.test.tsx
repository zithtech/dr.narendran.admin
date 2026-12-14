import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DoctorAvailabilitySlot, DoctorBlockedDate } from '../api/doctorAvailabilityApi';
import { PermissionProvider } from '../context/PermissionContext';
import { availabilityStats, bookableOf, formatSpan } from '../pages/availability/availabilityStats';
import DoctorAvailabilityPage from '../pages/DoctorAvailabilityPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { put: ReturnType<typeof vi.fn> }).put = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

const slot = (
  id: string,
  day: DoctorAvailabilitySlot['day_of_week'],
  start: string,
  end: string,
  status: DoctorAvailabilitySlot['status'] = 'ACTIVE',
): DoctorAvailabilitySlot => ({
  id,
  doctor_id: 'doc-1',
  branch_id: 'br-1',
  branch_name: 'Chennai',
  day_of_week: day,
  start_time: `${start}:00`,
  end_time: `${end}:00`,
  slot_length: 30,
  status,
});

const SLOTS = [
  slot('s1', 'MONDAY', '09:00', '13:00'),
  slot('s2', 'MONDAY', '14:00', '17:00'),
  slot('s3', 'WEDNESDAY', '10:00', '12:00'),
  slot('s4', 'FRIDAY', '09:00', '12:00', 'INACTIVE'),
];

const BLOCKS: DoctorBlockedDate[] = [
  {
    id: 'b1',
    doctor_id: 'doc-1',
    blocked_date: '2026-12-24',
    start_time: '00:00',
    end_time: '23:59',
    is_all_day: true,
    reason: 'Medical Conference',
    status: 'UPCOMING',
  },
  {
    id: 'b2',
    doctor_id: 'doc-1',
    blocked_date: '2026-11-02',
    start_time: '14:00',
    end_time: '16:00',
    is_all_day: false,
    reason: 'Clinic Maintenance',
    status: 'PAST',
  },
];

function mockApi() {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === 'doctors') {
      return Promise.resolve({
        data: [
          {
            id: 'doc-1',
            name: 'Dr. Bharathi',
            specialization: 'Haematology',
            hospital_id: 'h-1',
            hospital_name: 'Narendran Hospital',
            branch_name: 'Chennai',
          },
        ],
      });
    }
    if (url === 'branches') {
      return Promise.resolve({ data: [{ id: 'br-1', name: 'Chennai', hospital_id: 'h-1' }] });
    }
    if (url === 'doctor-availability/doctor/doc-1') return Promise.resolve({ data: SLOTS });
    if (url === 'doctor-availability/doctor/doc-1/blocked-dates') {
      return Promise.resolve({ data: BLOCKS });
    }
    return Promise.resolve({ data: [] });
  });
}

const renderPage = () =>
  renderWithProviders(
    <PermissionProvider>
      <DoctorAvailabilityPage />
    </PermissionProvider>,
  );

describe('Availability & Slots page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    mockApi();
  });

  it('shows the summary cards and the sessions grouped by weekday', async () => {
    renderPage();

    expect(await screen.findByText('9:00 AM – 1:00 PM')).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: 'Availability summary' });
    // Monday 4h + 3h, Wednesday 2h; Friday's session is inactive.
    expect(within(summary).getByText('9h')).toBeInTheDocument();
    expect(within(summary).getByText('2 working days')).toBeInTheDocument();
    // 8 + 6 + 4 half-hour appointments.
    expect(within(summary).getByText('18')).toBeInTheDocument();

    // Every weekday has a heading, days off included, each with its own add button.
    for (const day of ['Monday', 'Tuesday', 'Sunday']) {
      expect(screen.getByRole('button', { name: `Add to ${day}` })).toBeInTheDocument();
    }
    expect(screen.getAllByText('Day off · no consultation hours').length).toBeGreaterThan(0);
  });

  it('opens the blocked dates from the Upcoming blocks card, filtered to upcoming ones', async () => {
    renderPage();
    await screen.findByText('9:00 AM – 1:00 PM');

    fireEvent.click(screen.getByRole('button', { name: 'Show upcoming blocks' }));

    expect(await screen.findByText('Medical Conference')).toBeInTheDocument();
    expect(screen.queryByText('Clinic Maintenance')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Blocked Dates & Time Slots/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('edits a session from its row in the drawer', async () => {
    renderPage();
    await screen.findByText('9:00 AM – 1:00 PM');

    fireEvent.click(screen.getByRole('button', { name: 'Edit Monday 9:00 AM – 1:00 PM' }));

    await waitFor(() => {
      expect(document.querySelector('.doctor-create-drawer-modal')).not.toBeNull();
    });
  });
});

describe('availabilityStats', () => {
  const noop = () => undefined;
  const filters = {
    slotStatus: '',
    blockStatus: '',
    onSlotStatus: noop,
    onBlockStatus: noop,
  } as const;

  it('counts hours, bookable appointments, days off and blocks', () => {
    const stats = availabilityStats(SLOTS, BLOCKS, 30, filters);
    const byId = Object.fromEntries(stats.map((s) => [s.id, s]));
    expect(byId.hours?.value).toBe(9);
    expect(byId.active?.value).toBe(3);
    expect(byId.active?.note).toBe('1 inactive');
    expect(byId.bookable?.value).toBe(18);
    expect(byId.off?.value).toBe(5);
    expect(byId.off?.note).toBe('Tue, Thu, Fri, Sat, Sun');
    expect(byId.today?.value).toBe(0);
    expect(byId.upcoming?.value).toBe(1);
    expect(byId.upcoming?.note).toBe('1 past');
  });

  it('toggles a selected card back off', () => {
    const onBlockStatus = vi.fn();
    const stats = availabilityStats(SLOTS, BLOCKS, 30, {
      ...filters,
      blockStatus: 'UPCOMING',
      onBlockStatus,
    });
    stats.find((s) => s.id === 'upcoming')?.onSelect?.();
    expect(onBlockStatus).toHaveBeenCalledWith('');
  });

  it('formats session lengths and fits whole appointments only', () => {
    expect(formatSpan(270)).toBe('4h 30m');
    expect(formatSpan(45)).toBe('45m');
    expect(bookableOf({ ...slot('x', 'MONDAY', '09:00', '10:10'), slot_length: 20 })).toBe(3);
  });
});
