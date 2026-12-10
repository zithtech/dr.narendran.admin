import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DoctorAvailabilityModal from '../components/DoctorAvailabilityModal';
import { type Doctor } from '../components/DoctorModal';
import { PermissionProvider } from '../context/PermissionContext';
import DoctorAvailabilityPage from '../pages/DoctorAvailabilityPage';
import api from '../utils/api';
import { findAvailabilityConflict } from '../utils/availabilityConflict';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: Object.assign(vi.fn(), { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

const stored = {
  id: 'a',
  doctor_id: 'doc-1',
  branch_id: 'br-1',
  branch_name: 'Chennai',
  day_of_week: 'MONDAY',
  start_time: '09:00:00',
  end_time: '17:00:00',
  slot_length: 30,
  status: 'ACTIVE',
};
const entry = { branch_id: 'br-1', day_of_week: 'MONDAY', start_time: '09:00', end_time: '17:00', status: 'ACTIVE' };

describe('findAvailabilityConflict', () => {
  it.each([
    ['ACTIVE', 'ACTIVE'],
    ['INACTIVE', 'INACTIVE'],
    ['ACTIVE', 'INACTIVE'],
    ['INACTIVE', 'ACTIVE'],
  ])('finds an identical entry (stored %s, new %s)', (was, now) => {
    expect(findAvailabilityConflict([{ ...stored, status: was }], { ...entry, status: now })).toContain(
      'already exists at this branch',
    );
  });

  it('finds active overlaps at any branch, and allows back-to-back hours or another day', () => {
    const at = (extra: object) => findAvailabilityConflict([stored], { ...entry, ...extra });
    expect(at({ branch_id: 'br-2', start_time: '16:00', end_time: '18:00' })).toContain('overlaps');
    expect(at({ start_time: '17:00', end_time: '18:00' })).toBeNull();
    expect(at({ day_of_week: 'TUESDAY' })).toBeNull();
    expect(at({ status: 'INACTIVE', start_time: '10:00' })).toBeNull();
  });

  it('lets an entry keep its schedule while it is edited', () => {
    const overlapping = { ...stored, id: 'b', start_time: '10:00:00' };
    expect(findAvailabilityConflict([stored, overlapping], entry, 'a')).toBeNull();
    expect(findAvailabilityConflict([stored, overlapping], entry, 'b')).toContain('already exists');
  });
});

describe('saving a schedule', () => {
  let slots: (typeof stored)[];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    slots = [stored];
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'doctors')
        return Promise.resolve({ data: [{ id: 'doc-1', name: 'Dr. One', hospital_id: 'h-1', branch_id: 'br-1' }] });
      if (url === 'branches')
        return Promise.resolve({ data: [{ id: 'br-1', name: 'Chennai', hospital_id: 'h-1' }] });
      if (url === 'doctor-availability/doctor/doc-1') return Promise.resolve({ data: [...slots] });
      return Promise.resolve({ data: [] });
    });
  });

  const openEditor = async () => {
    renderWithProviders(
      <PermissionProvider>
        <DoctorAvailabilityPage />
      </PermissionProvider>,
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('doctor-availability/doctor/doc-1'));
    if (slots.length > 0) await screen.findAllByText(/Monday/i);
    const open = await screen.findAllByRole('button', { name: /Add (Weekly )?(Schedule|Slot|Availability|Hours)|Configure/i });
    fireEvent.click(open[0]!);
    const save = await waitFor(() => {
      const button = document.querySelector('form.ui-modal-form button[type="submit"]');
      if (!button) throw new Error('editor not open');
      return button;
    });
    return save.closest('form')!;
  };

  it('does not send a duplicate from the availability page', async () => {
    const form = await openEditor();
    fireEvent.submit(form);
    expect(await screen.findByText(/already exists at this branch/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('keeps only the unsaved days in the form when one day fails', async () => {
    slots = [];
    vi.mocked(api.post).mockImplementation((_url: string, body: unknown) =>
      (body as { day_of_week: string }).day_of_week === 'MONDAY'
        ? Promise.resolve({ data: {} })
        : Promise.reject(new Error('Tuesday is taken')),
    );
    const form = await openEditor();
    fireEvent.click(Array.from(form.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Tue')!);
    fireEvent.submit(form);
    expect(await screen.findByText(/Saved Monday only\. Tuesday is taken/)).toBeInTheDocument();

    await waitFor(() => expect(form.querySelector('button[type="submit"]')).toBeEnabled());
    vi.mocked(api.post).mockClear();
    fireEvent.submit(form);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0]?.[1]).toMatchObject({ day_of_week: 'TUESDAY' });
  });

  it('does not send a duplicate from the doctor modal', async () => {
    const doctor = { id: 'doc-1', name: 'Dr. One', hospital_id: 'h-1', branch_id: 'br-1' } as Doctor;
    renderWithProviders(
      <PermissionProvider>
        <DoctorAvailabilityModal isOpen onClose={() => undefined} doctor={doctor} />
      </PermissionProvider>,
    );
    await screen.findAllByText(/09:00|9:00/);
    const form = document.querySelector('form')!;
    fireEvent.submit(form);
    expect(await screen.findByText(/already exists at this branch/)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });
});
