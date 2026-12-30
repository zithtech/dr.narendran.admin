import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ShiftManagementPage from '../pages/shifts/ShiftManagementPage';
import { historyStats, shiftStats } from '../pages/shifts/shiftStats';
import type { Shift } from '../pages/shifts/shiftTypes';
import api from '../utils/api';
import { openViewFromCard } from './cardView';
import { figures, withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
  }),
}));

const shift = (id: string, over: Partial<Shift> = {}) =>
  ({
    id,
    name: `Shift ${id}`,
    code: id,
    shift_type: 'CUSTOM',
    start_time: '09:00:00',
    end_time: '17:00:00',
    break_minutes: 0,
    grace_period_minutes: 15,
    color_code: '#0f766e',
    is_active: true,
    status: 'ACTIVE',
    created_at: '2026-12-01',
    working_minutes: 480,
    ...over,
  }) as Shift;

const person = (id: string, name: string, status: string, over = {}) => ({
  user_id: id,
  name,
  role: 'Nurse',
  user_type: 'STAFF',
  department: null,
  branch_id: null,
  branch_name: null,
  status: 'ACTIVE',
  email: null,
  active: true,
  today: { status, source: null, conflict: false, assignment_id: null, shift: null },
  ...over,
});
const PEOPLE = [
  person('1', 'Asha', 'UNASSIGNED'),
  person('2', 'Bala', 'WEEK_OFF'),
  person('3', 'Chitra', 'UNASSIGNED', { active: false }),
];

const ASSIGNMENT = {
  id: 'as-1',
  user_id: '9',
  user_name: 'Dina',
  user_role: 'Nurse',
  branch_name: null,
  shift_id: 'A',
  shift_name: 'Shift A',
  shift_code: 'A',
  color_code: '#0f766e',
  assignment_type: 'DAILY',
  day_of_week: null,
  specific_date: '2026-12-15',
  effective_from: '2026-12-15',
  effective_to: null,
  is_week_off: false,
  rotation_steps: [],
  status: 'ACTIVE',
  approval_status: 'APPROVED',
  notes: null,
  batch_id: null,
  assigned_by_name: 'Admin',
  cancelled_by_name: null,
  cancelled_at: null,
  cancel_reason: null,
  created_at: '2026-12-14T10:00:00.000Z',
};

const PAGED = {
  shifts: { stats: { averageMinutes: 480 } },
  'shifts/users': {
    tabs: {
      ACTIVE: (p: { active: boolean }) => p.active,
      UNASSIGNED: (p: { active: boolean; today: { status: string } }) =>
        p.active && p.today.status === 'UNASSIGNED',
      INACTIVE: (p: { active: boolean }) => !p.active,
    },
  },
};

describe('Shift Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.get).mockImplementation(
      withPaging((url: string) => {
        if (url === 'shifts/meta') {
          const meta = { roles: [], departments: [], branches: [], today: '2026-12-15' };
          return Promise.resolve({ data: { data: meta } });
        }
        if (url === 'shifts/users') return Promise.resolve({ data: { data: { users: PEOPLE } } });
        if (url.startsWith('shifts/assignments')) {
          return Promise.resolve({ data: { data: [ASSIGNMENT] } });
        }
        return Promise.resolve({ data: { data: url === 'shifts' ? [shift('A')] : [] } });
      }, PAGED),
    );
  });

  it('shows the figures above the shifts', async () => {
    renderWithProviders(<ShiftManagementPage />);
    await screen.findByRole('button', { name: 'Shift A' });
    const summary = screen.getByRole('list', { name: 'Shift summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    expect(summary).toHaveTextContent('Average working time8h');
  });

  it.each([
    ['Shifts', null, 'shift-card-', 'Shift A'],
    ['Assignments', 'Assignments', 'shift-person-card-', 'Asha'],
    ['History', 'History', 'shift-assignment-card-', 'Dina'],
  ])(
    '%s: has Cards and Table views, and the View button of a card',
    async (_tab, tabName, prefix, name) => {
      renderWithProviders(<ShiftManagementPage />);
      await screen.findByRole('button', { name: 'Shift A' });
      if (tabName) fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(await screen.findByRole('button', { name: 'Table' })).toBeInTheDocument();
      const drawer = await openViewFromCard(prefix, name);
      expect(drawer.getByText(name, { selector: '.sd-name' })).toBeInTheDocument();
    },
  );

  it('opens the details, not the editor, from a shift or a person', async () => {
    renderWithProviders(<ShiftManagementPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Shift A' }));
    let drawer = within(await screen.findByRole('dialog'));
    expect(drawer.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: 'Close details' }));

    fireEvent.click(screen.getByRole('tab', { name: 'Assignments' }));
    const cell = await waitFor(() => {
      const found = screen.queryAllByText('Asha').find((el) => el.closest('tr'));
      expect(found).toBeDefined();
      return found!;
    });
    fireEvent.click(cell);
    drawer = within(await screen.findByRole('dialog'));
    expect(drawer.getByRole('button', { name: 'Close details' })).toBeInTheDocument();
  });

  const rowCell = async (name: string) =>
    waitFor(() => {
      const found = screen.queryAllByText(name).find((el) => el.closest('tr'));
      expect(found).toBeDefined();
      return found!;
    });
  const menuOf = (drawer: HTMLElement, label: string) =>
    within(within(drawer).getByRole('navigation', { name: `${label} sections` }))
      .getAllByRole('button')
      .map((b) => b.textContent);

  it('lays a shift out in the section drawer, deactivates and deletes it', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { status: 'success' } });
    vi.mocked(api.delete).mockResolvedValue({ data: { status: 'success' } });
    renderWithProviders(<ShiftManagementPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Shift A' }));
    const drawer = await screen.findByRole('dialog', { name: 'Shift A' });
    expect(drawer).toHaveClass('sd-drawer');
    expect(menuOf(drawer, 'Shift')).toEqual(['Overview', 'Timing', 'Who & where0', 'Record']);
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('2 items need attention');
    expect(bar).toHaveTextContent('Nobody works this shift yet');
    expect(bar).toHaveTextContent('No description');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith(
        'shifts/A/status',
        { isActive: false },
        expect.anything(),
      ),
    );

    fireEvent.click(within(drawer).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete shift?' });
    fireEvent.click(within(confirm).getByRole('button', { name: /delete/i }));
    await waitFor(() => expect(api.delete).toHaveBeenCalled());
    expect(vi.mocked(api.delete).mock.calls[0]?.[0]).toBe('shifts/A');
    expect(await screen.findByText('Shift deleted')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shift A' })).toBeNull());
  });

  it('shows a person without a shift in the section drawer and assigns one from it', async () => {
    renderWithProviders(<ShiftManagementPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Assignments' }));
    fireEvent.click(await rowCell('Asha'));
    const drawer = await screen.findByRole('dialog', { name: 'Asha' });
    expect(drawer).toHaveClass('sd-drawer');
    expect(menuOf(drawer, 'Person')).toEqual(['Shift', 'Person']);
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent(/No shift on/);
    expect(bar).toHaveTextContent('No email');
    fireEvent.click(within(bar).getByRole('button', { name: 'Assign shift' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Asha' })).toBeNull());
  });

  it('shows an assignment in the section drawer and cancels it from there', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    renderWithProviders(<ShiftManagementPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'History' }));
    fireEvent.click(await rowCell('Dina'));
    const drawer = await screen.findByRole('dialog', { name: 'Dina' });
    expect(drawer).toHaveClass('sd-drawer');
    expect(menuOf(drawer, 'Shift assignment')).toEqual(['Overview', 'Person', 'Record']);
    // A single day has no end date to set.
    expect(within(drawer).queryByRole('button', { name: 'Set end date' })).toBeNull();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Cancel assignment' }));
    const modal = await screen.findByRole('dialog', { name: 'Cancel assignment' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel assignment' }));
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith('shifts/assignments/as-1', {
        data: { reason: null },
      }),
    );
  });

  it('reports a failed load once', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('Server is down'));
    renderWithProviders(<ShiftManagementPage />);
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(1));
    expect(screen.queryByRole('list', { name: 'Shift summary' })).not.toBeInTheDocument();
  });

  it('lists active people, filters them by card and assigns the ticked ones', async () => {
    renderWithProviders(<ShiftManagementPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Assignments' }));
    const row = (name: string) => screen.queryAllByText(name).find((el) => el.closest('tr'));
    await waitFor(() => expect(row('Asha')).toBeDefined());
    expect(row('Bala')).toBeDefined();
    expect(row('Chitra')).toBeUndefined();
    expect(api.get).toHaveBeenCalledWith('shifts/users', {
      params: expect.objectContaining({ date: '2026-12-15', tab: 'ACTIVE' }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Show inactive people' }));
    await waitFor(() => expect(row('Chitra')).toBeDefined());
    expect(row('Asha')).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Show unassigned' }));
    await waitFor(() => expect(row('Asha')).toBeDefined());
    expect(row('Bala')).toBeUndefined();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all on this page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign to selected' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('1 selected');
  });

  it('shows what an assignment still needs, one field at a time, then saves it', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: { data: { conflicts: [], assignments: 1, users: 1, replaced: 0 } },
    });
    renderWithProviders(<ShiftManagementPage />);
    await screen.findByRole('button', { name: 'Shift A' });
    fireEvent.click(screen.getByRole('button', { name: 'Assign shift' }));
    const drawer = within(await screen.findByRole('dialog'));
    const save = drawer.getByRole('button', { name: 'Save assignment' });
    expect(drawer.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(save);
    expect(drawer.getByRole('alert')).toHaveTextContent('Choose at least one person.');
    const people = drawer.getByRole('combobox', { name: 'People' });
    fireEvent.mouseDown(people);
    fireEvent.click(await screen.findByTitle(/^Asha/));
    expect(drawer.getByRole('alert')).toHaveTextContent('Choose a shift or weekly off.');

    fireEvent.change(drawer.getByRole('combobox', { name: 'Shift' }), {
      target: { value: '__OFF__' },
    });
    expect(drawer.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'shifts/assignments',
        expect.objectContaining({
          type: 'DAILY',
          date: '2026-12-15',
          perUser: [{ userId: '1', weekOff: true, shiftId: null }],
          dryRun: false,
        }),
      ),
    );
  });

  it('checks a new shift field by field before saving it', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    renderWithProviders(<ShiftManagementPage />);
    await screen.findByRole('button', { name: 'Shift A' });
    fireEvent.click(screen.getAllByRole('button', { name: 'New shift' })[0]!);
    const drawer = within(await screen.findByRole('dialog'));
    const save = drawer.getByRole('button', { name: 'Create shift' });

    fireEvent.click(save);
    expect(drawer.getAllByRole('alert')).toHaveLength(4);
    expect(drawer.getByLabelText(/^Shift name/)).toHaveFocus();
    expect(drawer.getByLabelText(/^Shift name/)).toHaveAccessibleDescription(
      'Shift name is required.',
    );
    expect(api.post).not.toHaveBeenCalled();

    const type = (label: RegExp, value: string) =>
      fireEvent.change(drawer.getByLabelText(label), { target: { value } });
    type(/^Shift name/, 'Night Duty');
    type(/^Code/, 'night-a');
    type(/^Start time/, '21:00');
    type(/^End time/, '06:00');
    expect(drawer.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: /^Inactive/ }));
    fireEvent.click(save);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'shifts',
        expect.objectContaining({
          name: 'Night Duty',
          code: 'NIGHT-A',
          startTime: '21:00',
          endTime: '06:00',
          isActive: false,
        }),
        // With paged=true the answer brings the roles and departments too.
        { params: { paged: 'true' } },
      ),
    );
  });
});

describe('shift figures', () => {
  const values = (stats: ReturnType<typeof shiftStats>) =>
    Object.fromEntries(stats.map((s) => [s.id, s.value]));

  it('counts shifts', () => {
    const list = figures(
      3,
      { status: { ACTIVE: 2, INACTIVE: 1 }, category: { CUSTOM: 2, NIGHT: 1 } },
      { overnight: 1, averageMinutes: 510, assignments: 3, inUse: 1, unused: 1 },
    );
    const stats = shiftStats(list);
    expect(values(stats)).toEqual({
      total: 3,
      active: 2,
      overnight: 1,
      working: 510,
      assignments: 3,
      unused: 1,
    });
    expect(stats[0]?.note).toBe('2 categories');
  });

  it('has no average without an active shift', () => {
    expect(values(shiftStats(figures(0))).working).toBeNull();
  });

  it('counts assignments', () => {
    const list = figures(
      3,
      { status: { ACTIVE: 2, CANCELLED: 1 } },
      { people: 1, ongoing: 1, weekOff: 1, thisMonth: 2 },
    );
    expect(values(historyStats(list))).toEqual({
      total: 3,
      active: 2,
      ongoing: 1,
      'week-off': 1,
      new: 2,
      cancelled: 1,
    });
  });
});
