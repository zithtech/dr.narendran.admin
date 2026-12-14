import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RescheduleAppointmentModal from '../components/RescheduleAppointmentModal';
import ScheduleAppointmentModal from '../components/ScheduleAppointmentModal';
import type { Appointment, AppointmentSlot } from '../types/appointment';
import api from '../utils/api';
import { istDateKey, isPastSlot, isPastTimeLabel } from '../utils/slotTime';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const DAY = '2027-01-15';
const ist = (time: string, day = DAY) => new Date(`${day}T${time}:00+05:30`);

const slot = (start: string, end: string, isBooked = false): AppointmentSlot => ({
  id: `slot-${start}`,
  doctorId: 'd-1',
  slotTime: `${DAY}T${start}:00`,
  start_time: `${start}:00`,
  end_time: `${end}:00`,
  session: start < '12' ? 'morning' : 'afternoon',
  maxCapacity: 1,
  isBooked,
});
const slots = [slot('10:00', '10:30'), slot('14:00', '14:30'), slot('15:00', '15:30'), slot('15:30', '16:00', true), slot('16:00', '16:30')];

const button = (time: string) => screen.getByText(time).closest('button')!;

describe('past appointment slots', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(ist('15:00'));
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'doctors') return Promise.resolve({ data: [{ id: 'd-1', name: 'Dr. Asha', status: 'ACTIVE' }] });
      if (url === 'appointments/slots') return Promise.resolve({ data: { data: { summaries: [{ date: DAY, slots }] } } });
      return Promise.resolve({ data: [] });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('treats a slot as past only once it has ended, in clinic time', () => {
    const s = slot('15:00', '15:30');
    expect(isPastSlot(s, ist('15:29').getTime())).toBe(false);
    expect(isPastSlot(s, ist('15:30').getTime())).toBe(true);
    expect(isPastSlot({ ...s, isPast: true }, ist('09:00').getTime())).toBe(true);
    expect(isPastTimeLabel(DAY, '02:00 PM', ist('15:00').getTime())).toBe(true);
    expect(isPastTimeLabel(DAY, '12:00 PM', ist('11:00').getTime())).toBe(false);
    // 02:00 IST is still the previous day in UTC.
    expect(istDateKey(ist('02:00'))).toBe(DAY);
  });

  it('shows past slots greyed out and only lets current and future ones be picked', async () => {
    renderWithProviders(<ScheduleAppointmentModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
    await screen.findByText('10:00 AM');

    expect(api.get).toHaveBeenCalledWith('appointments/slots', { params: expect.objectContaining({ startDate: DAY }) as unknown });
    for (const time of ['10:00 AM', '2:00 PM']) {
      expect(button(time)).toBeDisabled();
      expect(button(time)).toHaveTextContent('Passed');
    }
    expect(button('3:30 PM')).toHaveTextContent('Booked');
    expect(button('3:00 PM')).toBeEnabled();
    expect(button('4:00 PM')).toBeEnabled();
  });

  it('disables a slot when its time passes while the form is open', async () => {
    renderWithProviders(<ScheduleAppointmentModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
    await screen.findByText('3:00 PM');
    fireEvent.click(button('3:00 PM'));
    expect(button('3:00 PM')).toBeEnabled();

    vi.setSystemTime(ist('15:31'));
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(button('3:00 PM')).toBeDisabled();
    expect(button('3:00 PM')).toHaveTextContent('Passed');
    expect(button('4:00 PM')).toBeEnabled();
  });

  it('applies to rescheduling, and opens an old appointment on today', async () => {
    const appointment = { id: 'a-1', doctorId: 'd-1', date: '2027-01-10', patientName: 'Ravi' } as unknown as Appointment;
    renderWithProviders(<RescheduleAppointmentModal isOpen appointment={appointment} onClose={vi.fn()} onSuccess={vi.fn()} />);
    await screen.findByText('2:00 PM');
    expect(button('2:00 PM')).toBeDisabled();
    expect(button('4:00 PM')).toBeEnabled();
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('appointments/slots', { params: expect.objectContaining({ startDate: DAY }) as unknown }),
    );
  });
});
