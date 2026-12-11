import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AssignShiftDrawer, { type AssignPreset } from '../pages/shifts/AssignShiftDrawer';
import type { DirectoryUser, Shift, ShiftMeta } from '../pages/shifts/shiftTypes';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  return { default: fn };
});

const meta: ShiftMeta = {
  roles: ['Doctor', 'Junior Nurse'],
  departments: [],
  branches: [],
  categories: [],
  assignmentTypes: [],
  today: '2026-12-10',
};

const shift = (id: string, name: string, start: string, end: string): Shift => ({
  id, name, code: id.toUpperCase(), shift_type: 'CUSTOM', description: null, start_time: start, end_time: end,
  break_minutes: 0, grace_period_minutes: 15, applicable_roles: null, department: null, branch_id: null,
  color_code: '#2563eb', is_active: true, status: 'ACTIVE', created_at: '2026-12-01',
});
const shifts = [shift('morning', 'Morning', '07:00:00', '15:00:00'), shift('night', 'Night', '21:00:00', '07:00:00')];

const person = (user_id: string, name: string, role: string): DirectoryUser => ({
  user_id, name, role, user_type: role === 'Doctor' ? 'DOCTOR' : 'STAFF', department: null, branch_id: null,
  branch_name: null, status: 'ACTIVE', email: null, active: true,
});
const people = [
  person('doc-1', 'Dr. Priyan', 'Doctor'),
  person('doc-2', 'Dr. Kavin', 'Doctor'),
  person('doc-3', 'Dr. Meena', 'Doctor'),
  person('nurse-1', 'Fathima', 'Junior Nurse'),
];

/** SearchableSelect keeps an accessible native <select> in sync with its menu. */
const choose = (name: string, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });

function pickOption(combobox: HTMLElement, label: RegExp) {
  fireEvent.mouseDown(combobox);
  const options = screen.getAllByText(label).filter((el) => el.closest('.ant-select-item-option'));
  fireEvent.click(options[options.length - 1]!);
}

const renderDrawer = (preset?: AssignPreset) =>
  renderWithProviders(
    <AssignShiftDrawer open onClose={vi.fn()} onSaved={vi.fn()} meta={meta} shifts={shifts} people={people} preset={preset ?? null} />
  );

// antd Selects are slow to open in jsdom.
describe('AssignShiftDrawer: a separate shift per person of a role', { timeout: 30000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.post).mockResolvedValue({ data: { data: { dryRun: false, users: 2, assignments: 2, conflicts: [] } } });
  });

  it('lists every doctor of the role and sends each one their own shift', async () => {
    renderDrawer();
    fireEvent.click(screen.getByText('By role'));
    pickOption(screen.getByRole('combobox', { name: 'Roles' }), /^Doctor$/);

    // Every active doctor is listed individually; the nurse is not.
    const roster = await screen.findByTestId('assign-roster');
    expect(within(roster).getByText('Dr. Priyan')).toBeInTheDocument();
    expect(within(roster).getByText('Dr. Kavin')).toBeInTheDocument();
    expect(within(roster).getByText('Dr. Meena')).toBeInTheDocument();
    expect(within(roster).queryByText('Fathima')).not.toBeInTheDocument();

    // Shared shift for everyone, Night for Dr. Kavin, Dr. Meena left out.
    choose('Shift for everyone', 'morning');
    choose('Shift for Dr. Kavin', 'night');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include Dr. Meena' }));

    fireEvent.click(screen.getByRole('button', { name: 'Save assignment' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, body] = vi.mocked(api.post).mock.calls[0]!;
    expect(url).toBe('shifts/assignments');
    expect(body).toMatchObject({
      type: 'DAILY',
      date: '2026-12-10',
      // Listed by name: Dr. Kavin, Dr. Priyan (Dr. Meena unticked).
      perUser: [
        { userId: 'doc-2', shiftId: 'night', weekOff: false },
        { userId: 'doc-1', shiftId: 'morning', weekOff: false },
      ],
    });
    expect(body).not.toHaveProperty('roles');
    expect(body).not.toHaveProperty('userIds');
  });

  it('asks for a shift when a ticked doctor has none', async () => {
    renderDrawer();
    fireEvent.click(screen.getByText('By role'));
    pickOption(screen.getByRole('combobox', { name: 'Roles' }), /^Doctor$/);
    await screen.findByTestId('assign-roster');
    choose('Shift for Dr. Kavin', 'night');
    fireEvent.click(screen.getByRole('button', { name: 'Save assignment' }));
    expect(await screen.findByText(/for each person in the list/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('AssignShiftDrawer: consent to replace existing assignments', { timeout: 30000 }, () => {
  const conflict = { assignment_id: 'a-1', user_id: 'doc-1', user_name: 'Dr. Priyan', existing: 'daily Night', incoming: 'daily Morning' };
  const lastBody = () => vi.mocked(api.post).mock.calls.at(-1)![1] as Record<string, unknown>;
  const consent = () => screen.findByRole('checkbox', { name: /Replace the overlapping days/ });

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(api.post).mockResolvedValue({
      data: { data: { dryRun: true, users: 1, assignments: 1, conflicts: [conflict] } },
    });
    renderDrawer({ userIds: ['doc-1'], date: '2026-12-15', shiftId: 'morning' });
    fireEvent.click(screen.getByRole('button', { name: 'Check for conflicts' }));
    fireEvent.click(await consent());
    expect(screen.getByRole('button', { name: 'Save and replace' })).toBeInTheDocument();
  });

  it('is sent for the assignment that was reviewed; editing the notes keeps it', async () => {
    fireEvent.change(document.querySelector('textarea')!, { target: { value: 'agreed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and replace' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(lastBody()).toMatchObject({ replaceExisting: true, dryRun: false, notes: 'agreed' });
  });

  it.each([
    ['the type', () => choose('Assignment type', 'DATE_RANGE')],
    ['the shift', () => choose('Shift for everyone', 'night')],
    ['the date', () => fireEvent.change(document.querySelector('input[type="date"]')!, { target: { value: '2026-12-16' } })],
  ])('is dropped when %s changes, and must be given again', async (_what, change) => {
    change();
    expect(screen.queryByRole('checkbox', { name: /Replace the overlapping days/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save assignment' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(lastBody()).toMatchObject({ replaceExisting: false });
  });

  it('does not come back when the change is undone', async () => {
    choose('Shift for everyone', 'night');
    choose('Shift for everyone', 'morning');
    fireEvent.click(screen.getByRole('button', { name: 'Check for conflicts' }));
    expect(await consent()).not.toBeChecked();
  });
});
