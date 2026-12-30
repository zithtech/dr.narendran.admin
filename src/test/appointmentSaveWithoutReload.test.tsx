import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import EditAppointmentModal from '../components/EditAppointmentModal';
import Appointments from '../pages/Appointments';
import type { Appointment } from '../types/appointment';
import api from '../utils/api';
import { pagedAnswer, withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const appointment = (id: string, patientName: string, tokenNumber: string): Appointment => ({
  id,
  patientId: `p-${id}`,
  patientName,
  patientPhone: '0770000000',
  doctorId: 'doctor-1',
  doctorName: 'Dr. Narendran',
  date: 'Fri, Nov 6, 2026',
  time: '10:00 AM',
  tokenNumber,
  purpose: 'Routine Follow-up',
  status: 'scheduled',
  scheduledStart: '2026-11-06T04:30:00.000Z',
  scheduledEnd: '2026-11-06T04:55:00.000Z',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  created_at: '2026-11-01T10:00:00.000Z',
});
const jane = appointment('appt-1', 'Jane Smith', '#01');
const rows = [jane, appointment('appt-2', 'Robert Johnson', '#02')];
const listGets = () =>
  vi.mocked(api.get).mock.calls.filter(([url]) => url === 'appointments').length;

describe('Appointments: saves without loading the list again (BUG-0291)', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('adminRole', 'ADMIN');
    localStorage.setItem('userRole', 'ADMIN');
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation(
      withPaging((url: string) => Promise.resolve({ data: url === 'appointments' ? rows : [] })),
    );
  });

  it('a cancel sends only the POST, with the view, and shows the row from its answer', async () => {
    const cancelled = { ...jane, status: 'cancelled' as const, cancellationReason: 'Away' };
    vi.mocked(api.post).mockImplementation((_url, _body, config) =>
      Promise.resolve({
        data: {
          status: 'success',
          data: cancelled,
          list: {
            row: cancelled,
            meta: pagedAnswer(
              [cancelled, rows[1]!],
              (config as { params: Record<string, unknown> }).params,
            ).meta,
          },
        },
      }),
    );
    renderWithProviders(<Appointments />);
    fireEvent.click((await screen.findAllByRole('button', { name: /Actions for Jane Smith/i }))[0]!);
    fireEvent.click(await screen.findByText('Cancel Appointment'));
    const dialog = (await screen.findByText(/Confirm Cancellation/i)).closest('.ui-modal')!;
    fireEvent.change(within(dialog as HTMLElement).getByPlaceholderText(/e\.g\. Patient rescheduled/i), {
      target: { value: 'Away' },
    });
    const before = listGets();
    fireEvent.click(screen.getByText('Confirm Cancellation'));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0]![0]).toBe('appointments/appt-1/cancel');
    expect(vi.mocked(api.post).mock.calls[0]![2]).toMatchObject({
      params: { paged: 'true', page: 1 },
    });
    await waitFor(() => expect(screen.queryByText(/Confirm Cancellation/i)).toBeNull());
    expect(listGets()).toBe(before);
  });

  it('loads the list again when the answer has no row for it', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { status: 'success', data: jane } });
    renderWithProviders(<Appointments />);
    fireEvent.click((await screen.findAllByRole('button', { name: /Actions for Jane Smith/i }))[0]!);
    fireEvent.click(await screen.findByText('Cancel Appointment'));
    await screen.findByText(/Confirm Cancellation/i);
    const before = listGets();
    fireEvent.click(screen.getByText('Confirm Cancellation'));
    await waitFor(() => expect(listGets()).toBe(before + 1));
  });

  it('the edit form loads the slots of the appointment once when it opens', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({ data: url === 'appointments/slots' ? { data: { summaries: [] } } : [] }),
    );
    const slotLoads = () =>
      vi.mocked(api.get).mock.calls.filter(([url]) => url === 'appointments/slots');
    const props = { onClose: vi.fn(), onSuccess: vi.fn() };
    const { rerender } = renderWithProviders(
      <EditAppointmentModal isOpen appointment={jane} {...props} />,
    );
    await waitFor(() => expect(slotLoads()).toHaveLength(1));
    // Closed, then opened for another appointment: only that one's slots load.
    rerender(<EditAppointmentModal isOpen={false} appointment={null} {...props} />);
    const other = { ...rows[1]!, doctorId: 'doctor-2', scheduledStart: '2026-11-09T04:30:00.000Z' };
    rerender(<EditAppointmentModal isOpen appointment={other} {...props} />);
    await waitFor(() => expect(slotLoads()).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 50));
    expect(slotLoads()).toHaveLength(2);
    expect(slotLoads()[1]![1]).toMatchObject({ params: { doctorId: 'doctor-2', startDate: '2026-11-09' } });
  });
});
