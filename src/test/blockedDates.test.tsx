import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionProvider } from '../context/PermissionContext';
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

describe('DoctorAvailabilityPage Blocked Dates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('displays newly created blocked date immediately in the Blocked Dates table and badge', async () => {
    localStorage.setItem('adminRole', 'SUPER_ADMIN');

    const storedBlocks: Array<{
      id: string;
      doctor_id: string;
      blocked_date: string;
      start_time: string;
      end_time: string;
      reason: string | null;
      is_all_day: boolean;
      status: 'UPCOMING' | 'TODAY' | 'PAST';
    }> = [];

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
        return Promise.resolve({
          data: [{ id: 'br-1', name: 'Chennai', hospital_id: 'h-1' }],
        });
      }
      if (url === 'doctor-availability/doctor/doc-1') {
        return Promise.resolve({ data: [] });
      }
      if (url === 'doctor-availability/doctor/doc-1/blocked-dates') {
        return Promise.resolve({ data: [...storedBlocks] });
      }
      return Promise.resolve({ data: [] });
    });

    vi.mocked(api.post).mockImplementation((url: string, body: unknown) => {
      if (url === 'doctor-availability/doctor/doc-1/blocked-dates') {
        const payload = body as {
          blocked_date: string;
          start_time?: string;
          end_time?: string;
          reason?: string;
          is_all_day?: boolean;
        };
        const created = {
          id: 'block-1',
          doctor_id: 'doc-1',
          blocked_date: payload.blocked_date,
          start_time: (payload.start_time || '00:00:00').slice(0, 5),
          end_time: (payload.end_time || '23:59:59').slice(0, 5),
          reason: payload.reason || null,
          is_all_day: Boolean(payload.is_all_day),
          status: 'UPCOMING' as const,
        };
        storedBlocks.push(created);
        return Promise.resolve({ data: created });
      }
      return Promise.resolve({ data: {} });
    });

    renderWithProviders(
      <PermissionProvider>
        <DoctorAvailabilityPage />
      </PermissionProvider>,
    );

    const blockTabBtn = await screen.findByRole('button', {
      name: /Blocked Dates & Time Slots/i,
    });
    expect(blockTabBtn).toHaveTextContent(/0$/);

    // Open Block Date drawer
    const openBlockBtn = screen.getByRole('button', { name: /Block Date \/ Time/i });
    fireEvent.click(openBlockBtn);

    const reasonInput = await screen.findByPlaceholderText(
      /Annual Leave, Surgery \/ Operation/i,
    );
    fireEvent.change(reasonInput, { target: { value: 'Medical Conference' } });

    const submitBtn = screen.getByRole('button', { name: /Confirm & Block Date/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        'doctor-availability/doctor/doc-1/blocked-dates',
        expect.objectContaining({
          doctor_id: 'doc-1',
          reason: 'Medical Conference',
          is_all_day: true,
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('Medical Conference')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Blocked Dates & Time Slots/i })).toHaveTextContent(
        /1$/,
      );
    });
  });

  // BUG-0286: a save sends only its own request; the page shows its answer.
  describe('saves without loading again', () => {
    const block = {
      id: 'block-1',
      doctor_id: 'doc-1',
      blocked_date: '2099-01-15',
      start_time: '00:00',
      end_time: '23:59',
      reason: 'Annual leave',
      is_all_day: true,
      status: 'UPCOMING' as const,
    };
    const gets = (url: string) => vi.mocked(api.get).mock.calls.filter(([u]) => u === url).length;
    const serve = (blocks: (typeof block)[]) =>
      vi.mocked(api.get).mockImplementation((url: string) =>
        Promise.resolve({
          data:
            url === 'doctors'
              ? [{ id: 'doc-1', name: 'Dr. Bharathi', hospital_id: 'h-1' }]
              : url === 'branches'
                ? [{ id: 'br-1', name: 'Chennai', hospital_id: 'h-1' }]
                : url === 'doctor-availability/doctor/doc-1/blocked-dates'
                  ? blocks
                  : [],
        }),
      );
    const open = async () => {
      localStorage.setItem('adminRole', 'SUPER_ADMIN');
      renderWithProviders(
        <PermissionProvider>
          <DoctorAvailabilityPage />
        </PermissionProvider>,
      );
      await screen.findByRole('button', { name: /Blocked Dates & Time Slots/i });
      await waitFor(() => expect(gets('doctor-availability/doctor/doc-1/blocked-dates')).toBe(1));
    };

    it('loads the doctors and branches once, also after picking the first doctor', async () => {
      serve([]);
      await open();
      await new Promise((r) => setTimeout(r, 50));
      expect(gets('doctors')).toBe(1);
      expect(gets('branches')).toBe(1);
    });

    it('blocks a date with only the POST', async () => {
      serve([]);
      vi.mocked(api.post).mockResolvedValue({ data: block });
      await open();
      fireEvent.click(screen.getByRole('button', { name: /Block Date \/ Time/i }));
      fireEvent.change(await screen.findByPlaceholderText(/Annual Leave, Surgery \/ Operation/i), {
        target: { value: 'Annual leave' },
      });
      const before = vi.mocked(api.get).mock.calls.length;
      fireEvent.click(screen.getByRole('button', { name: /Confirm & Block Date/i }));
      expect(await screen.findByText('Annual leave')).toBeInTheDocument();
      expect(vi.mocked(api.get).mock.calls.length).toBe(before);
    });

    it('unblocks a date with only the DELETE', async () => {
      serve([block]);
      vi.mocked(api.delete).mockResolvedValue({ data: null });
      await open();
      fireEvent.click(screen.getByRole('button', { name: /Blocked Dates & Time Slots/i }));
      fireEvent.click((await screen.findAllByRole('button', { name: /^Delete / }))[0]!);
      const dialog = await screen.findByRole('dialog', { name: /Delete/ });
      const before = vi.mocked(api.get).mock.calls.length;
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(screen.queryByText('Annual leave')).toBeNull());
      expect(api.delete).toHaveBeenCalledWith('doctor-availability/doctor/doc-1/blocked-dates/block-1');
      expect(vi.mocked(api.get).mock.calls.length).toBe(before);
    });
  });
});
