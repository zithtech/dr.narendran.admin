import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DoctorAvailabilitySlot, DoctorBlockedDate } from '../api/doctorAvailabilityApi';
import { PermissionProvider } from '../context/PermissionContext';
import {
  bookableOf,
  daySummary,
  formatSpan,
  totalsOf,
} from '../pages/availability/availabilityStats';
import { planCopy } from '../pages/availability/copyHours';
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

  const dayRow = (name: string) =>
    within(screen.getByRole('region', { name: 'Week at a glance' })).getByRole('button', {
      name: new RegExp(name),
    });
  const openPage = async () => {
    renderPage();
    await screen.findByRole('button', { name: '9:00 AM – 1:00 PM' });
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  it('shows the week, its totals and the hours of the first working day', async () => {
    await openPage();

    const summary = screen.getByRole('list', { name: 'Availability summary' });
    // Monday 4h + 3h, Wednesday 2h; Friday's session is inactive.
    expect(within(summary).getByText('9h')).toBeInTheDocument();
    // 8 + 6 + 4 half-hour appointments.
    expect(within(summary).getByText('18')).toBeInTheDocument();
    expect(within(summary).getByText('0 / 1')).toBeInTheDocument();

    expect(dayRow('Monday')).toHaveTextContent('9:00 AM – 5:00 PM · 2 sessions · 14 appts');
    expect(dayRow('Tuesday')).toHaveTextContent('Day off');
    expect(dayRow('Friday')).toHaveTextContent('Inactive hours only');
    expect(dayRow('Monday')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Starts')).toHaveValue('09:00');
    expect(screen.getByLabelText('Ends')).toHaveValue('13:00');
    expect(screen.getByText('4 hours')).toBeInTheDocument();
  });

  it('opens the blocked dates from the Blocked / upcoming card, filtered to upcoming ones', async () => {
    await openPage();

    fireEvent.click(screen.getByRole('button', { name: /Show upcoming blocks/ }));

    expect(await screen.findByText('Medical Conference')).toBeInTheDocument();
    expect(screen.queryByText('Clinic Maintenance')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Blocked Dates & Time Slots/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('saves the edited hours of a day, and copies them to the ticked days', async () => {
    vi.mocked(api.put).mockResolvedValue({ data: {} });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await openPage();
    fireEvent.click(dayRow('Wednesday'));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '14:00' } });
    fireEvent.click(screen.getByRole('button', { name: '20 min' }));
    expect(screen.getByText('12 appointments')).toBeInTheDocument();

    // Monday has two sessions that clash with 10 to 2.
    expect(screen.getByRole('checkbox', { name: 'Monday' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tuesday' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Friday' }));
    expect(
      screen.getByText(
        'Replaces the current hours on Fri. Adds hours on Tue. Clashes with the current hours on Mon.',
      ),
    ).toBeInTheDocument();
    save();

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2));
    const hours = { start_time: '10:00:00', end_time: '14:00:00', slot_length: 20 };
    expect(api.put).toHaveBeenCalledWith(
      'doctor-availability/s3',
      expect.objectContaining({ ...hours, day_of_week: 'WEDNESDAY' }),
    );
    expect(api.put).toHaveBeenCalledWith(
      'doctor-availability/s4',
      expect.objectContaining({ ...hours, day_of_week: 'FRIDAY', status: 'ACTIVE' }),
    );
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith(
      'doctor-availability',
      expect.objectContaining({ ...hours, day_of_week: 'TUESDAY' }),
    );
  });

  it('keeps only the unsaved days ticked when copying fails part way', async () => {
    vi.mocked(api.put).mockResolvedValue({ data: {} });
    vi.mocked(api.post).mockRejectedValue(new Error('Thursday is taken'));
    await openPage();
    fireEvent.click(dayRow('Wednesday'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Thursday' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Friday' }));
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '13:00' } });
    save();

    expect(await screen.findByText(/Saved Wednesday only\. Thursday is taken/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Thursday' })).toBeEnabled());
    expect(screen.getByRole('checkbox', { name: 'Thursday' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Friday' })).toBeChecked();
  });

  it('refuses hours that overlap another session of the day', async () => {
    await openPage();
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '15:00' } });
    save();
    expect(
      await screen.findByText(/overlaps with an existing Monday schedule/),
    ).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('adds another session after the last one of the day', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 's9' } });
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Add another session' }));
    expect(screen.getByLabelText('Starts')).toHaveValue('17:00');
    fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'doctor-availability',
        expect.objectContaining({
          day_of_week: 'MONDAY',
          start_time: '17:00:00',
          end_time: '19:00:00',
        }),
      ),
    );
  });

  it('asks before another day replaces unsaved changes', async () => {
    await openPage();
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '12:00' } });
    fireEvent.click(dayRow('Wednesday'));
    expect(dayRow('Monday')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(dayRow('Wednesday')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Starts')).toHaveValue('10:00');
  });

  it('deletes a session after confirmation', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Monday 9:00 AM – 1:00 PM' }));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('doctor-availability/s1'));
  });
});

describe('planCopy', () => {
  const hours = {
    branch_id: 'br-1',
    start_time: '10:00',
    end_time: '12:00',
    status: 'ACTIVE',
  } as const;

  it('replaces the hours of a one-session day, and adds to a free day', () => {
    const from = { day: 'WEDNESDAY', slotId: 's3' } as const;
    expect(planCopy(SLOTS, from, hours, 'FRIDAY')).toMatchObject({
      kind: 'replace',
      slot: { id: 's4' },
    });
    expect(planCopy(SLOTS, from, hours, 'SUNDAY')).toEqual({ kind: 'add' });
    expect(planCopy(SLOTS, from, hours, 'MONDAY').kind).toBe('blocked');
  });

  it('never replaces hours when the edited day has several sessions', () => {
    const afternoon = { ...hours, start_time: '14:00', end_time: '17:00' };
    const from = { day: 'MONDAY', slotId: 's2' } as const;
    expect(planCopy(SLOTS, from, afternoon, 'WEDNESDAY')).toEqual({ kind: 'add' });
    expect(planCopy(SLOTS, from, hours, 'WEDNESDAY')).toMatchObject({
      kind: 'replace',
      slot: { id: 's3' },
    });
  });
});

describe('availability figures', () => {
  it('counts the active sessions only', () => {
    expect(totalsOf(SLOTS)).toEqual({ sessions: 3, minutes: 540, bookable: 18 });
    expect(daySummary([])).toBe('Day off');
    expect(daySummary([slot('x', 'MONDAY', '09:00', '17:00')])).toBe(
      '9:00 AM – 5:00 PM · 16 appts',
    );
  });

  it('formats session lengths and fits whole appointments only', () => {
    expect(formatSpan(270)).toBe('4h 30m');
    expect(formatSpan(45)).toBe('45m');
    expect(bookableOf({ ...slot('x', 'MONDAY', '09:00', '10:10'), slot_length: 20 })).toBe(3);
  });
});
