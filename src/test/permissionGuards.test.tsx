import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SettingsPage from '../pages/SettingsPage';
import HistoryTab from '../pages/shifts/HistoryTab';
import ShiftManagementPage from '../pages/shifts/ShiftManagementPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const state = vi.hoisted(() => ({ can: new Set<string>() }));

vi.mock('../context/PermissionContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../context/PermissionContext')>();
  const check = (action: string) => (slug: string) => state.can.has(`${slug}:${action}`);
  return {
    ...actual,
    usePermission: () => ({
      canView: check('read'),
      canCreate: check('create'),
      canUpdate: check('update'),
      canDelete: check('delete'),
      canManage: check('manage'),
      hasPermission: (slug: string, action: string) => state.can.has(`${slug}:${action}`),
    }),
  };
});

const assignment = {
  id: 'a-1', user_id: 'doc-1', user_name: 'Dr. Priyan', user_role: 'Doctor', branch_name: null, shift_id: 'morning',
  shift_name: 'Morning', shift_code: 'M', color_code: '#2563eb', assignment_type: 'DATE_RANGE', day_of_week: null,
  specific_date: null, effective_from: '2026-12-01', effective_to: '2026-12-31', is_week_off: false, rotation_steps: [],
  rotation_pattern: null, status: 'ACTIVE', notes: null, cancel_reason: null, cancelled_at: null, cancelled_by_name: null,
  assigned_by_name: 'Admin', created_at: '2026-12-01T00:00:00Z',
};

vi.mock('../utils/api', async () => {
  const { withPaging } = await import('./paged');
  return {
  default: {
    get: vi.fn(withPaging((url: string) => {
      if (url.startsWith('shifts/assignments')) return Promise.resolve({ data: { data: [assignment] } });
      if (url.startsWith('shifts/users')) return Promise.resolve({ data: { data: { users: [] } } });
      if (url.startsWith('shifts')) return Promise.resolve({ data: { data: [] } });
      return Promise.resolve({
        data: { firstName: 'Annaamalai', lastName: 'Cancer Center', logoUrl: 'https://example.test/logo.png' },
      });
    })),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  };
});

describe('Settings: read-only users cannot change the logo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('offers no way to open the crop tool', async () => {
    state.can = new Set(['SETTINGS:read']);
    renderWithProviders(<SettingsPage />);
    fireEvent.click(await screen.findByAltText('Hospital Logo Preview'));
    expect(await screen.findByText('No cropped version')).toBeInTheDocument();
    expect(screen.queryByText(/Crop/, { selector: 'button *' })).not.toBeInTheDocument();
    expect(screen.queryByText('Edit Logo')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('still opens it for users who can update settings', async () => {
    state.can = new Set(['SETTINGS:read', 'SETTINGS:update']);
    renderWithProviders(<SettingsPage />);
    await screen.findByAltText('Hospital Logo Preview');
    expect(screen.getByText('Edit Logo')).toBeInTheDocument();
    expect(screen.getByText('No Cropped Version Yet')).toBeInTheDocument();
  });
});

describe('Shift history: edit and cancel are separate permissions', { timeout: 30000 }, () => {
  it.each([
    [true, false],
    [false, true],
    [true, true],
    [false, false],
  ])('canEdit=%s canCancel=%s', async (canEdit, canCancel) => {
    renderWithProviders(
      <HistoryTab tabs={null} canAssign={false} onAssign={vi.fn()} canEdit={canEdit} canCancel={canCancel} reloadKey={0} />
    );
    await screen.findAllByText('Dr. Priyan');
    expect(screen.queryAllByRole('button', { name: /Set end date for/ }).length > 0).toBe(canEdit);
    expect(screen.queryAllByRole('button', { name: /Cancel assignment for/ }).length > 0).toBe(canCancel);
  });

  it('the page gives a delete-only user the cancel action and not the edit one', async () => {
    state.can = new Set(['SHIFT_ASSIGNMENTS:read', 'SHIFT_ASSIGNMENTS:delete']);
    renderWithProviders(<ShiftManagementPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'History' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Cancel assignment for/ }).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /Set end date for/ })).not.toBeInTheDocument();
  });
});
