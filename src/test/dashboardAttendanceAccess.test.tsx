import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardAttendanceSection } from '../components/attendance/DashboardAttendanceSection';
import { HomeRoute, ModuleRouteGuard, PermissionProvider } from '../context/PermissionContext';
import StaffAttendancePage from '../pages/attendance/StaffAttendancePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const grant = (module_slug: string, more = {}) => ({ module_slug, can_read: true, ...more });
const get = vi.mocked(api.get);
const requested = () => get.mock.calls.map(([url]) => url);

function open(permissions: object[], path = '/') {
  get.mockImplementation((url: string) =>
    Promise.resolve({
      data: url.includes('rbac/')
        ? { name: 'Front Desk', is_system_role: false, permissions }
        : { data: {} },
    }),
  );
  const dashboard = (
    <div>
      dashboard page
      <DashboardAttendanceSection />
    </div>
  );
  renderWithProviders(
    <PermissionProvider>
      <Routes>
        <Route path="/" element={<HomeRoute>{dashboard}</HomeRoute>} />
        <Route
          path="/dashboard"
          element={
            <ModuleRouteGuard module="DASHBOARD" title="Dashboard">
              {dashboard}
            </ModuleRouteGuard>
          }
        />
        <Route path="/patients" element={<div>patients page</div>} />
        <Route path="/my-attendance" element={<StaffAttendancePage />} />
      </Routes>
    </PermissionProvider>,
    { initialEntries: [path] },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem('adminRole', 'Front Desk');
});

describe('Dashboard and Daily Attendance follow RBAC', () => {
  it.each(['/', '/dashboard'])('%s is restricted for a role with no permissions', async (path) => {
    open([], path);
    expect(await screen.findByText('Access Restricted')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return to Login' })).toBeInTheDocument();
    expect(screen.queryByText('dashboard page')).not.toBeInTheDocument();
    expect(requested()).not.toContain('attendance/today-status');
  });

  it('opens the first permitted page when the role has no Dashboard', async () => {
    open([grant('PATIENTS')]);
    expect(await screen.findByText('patients page')).toBeInTheDocument();
  });

  it('trusts the server over stale cached permissions', async () => {
    localStorage.setItem('adminCachedPermissions', JSON.stringify({ PATIENTS: grant('PATIENTS') }));
    open([grant('DASHBOARD'), grant('PATIENTS')]);
    expect(await screen.findByText('dashboard page')).toBeInTheDocument();
  });

  it('leaves Daily Attendance off the Dashboard without attendance permission', async () => {
    open([grant('DASHBOARD')]);
    expect(await screen.findByText('dashboard page')).toBeInTheDocument();
    expect(screen.queryByText('Daily Attendance')).not.toBeInTheDocument();
    expect(requested()).not.toContain('attendance/today-status');
  });

  it('shows Daily Attendance without punch buttons to a read-only role', async () => {
    open([grant('DASHBOARD'), grant('ATTENDANCE')]);
    expect(await screen.findByText('Daily Attendance')).toBeInTheDocument();
    await waitFor(() => expect(requested()).toContain('attendance/today-status'));
    expect(screen.queryByRole('button', { name: 'Start Working Day' })).not.toBeInTheDocument();
  });

  it.each(['DOCTOR_ATTENDANCE', 'ATTENDANCE'])('lets a role with Create on %s punch', async (slug) => {
    open([grant('DASHBOARD'), grant(slug, { can_create: true })]);
    expect(await screen.findByRole('button', { name: 'Start Working Day' })).toBeInTheDocument();
  });

  it('hides the punch buttons of the attendance page from a read-only role', async () => {
    open([grant('ATTENDANCE')], '/my-attendance');
    await waitFor(() => expect(requested()).toContain('/rbac/portal-modules/me'));
    expect((await screen.findAllByText('CURRENT DUTY SHIFT')).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Start Working Day' })).not.toBeInTheDocument(),
    );
  });
});
