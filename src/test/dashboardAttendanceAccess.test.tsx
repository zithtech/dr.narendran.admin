import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardAttendanceSection } from '../components/attendance/DashboardAttendanceSection';
import {
  HomeRoute,
  ModuleRouteGuard,
  OWN_ATTENDANCE_FALLBACK,
  PermissionProvider,
  usePermission,
} from '../context/PermissionContext';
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
        <Route
          path="/staff/my-attendance"
          element={
            <ModuleRouteGuard
              module="ATTENDANCE"
              title="My Attendance"
              fallbackSlugs={OWN_ATTENDANCE_FALLBACK}
            >
              <div>my attendance page</div>
            </ModuleRouteGuard>
          }
        />
        <Route
          path="/attendance"
          element={
            <ModuleRouteGuard module="ATTENDANCE" title="Attendance & Shifts">
              <div>admin attendance page</div>
            </ModuleRouteGuard>
          }
        />
        <Route path="/chat-probe" element={<ChatProbe />} />
      </Routes>
    </PermissionProvider>,
    { initialEntries: [path] },
  );
}

/** What the chat page derives from the shared rule (ChatPage.tsx). */
function ChatProbe() {
  const { canWithFallback, isLoading } = usePermission();
  if (isLoading) return null;
  const canSend = canWithFallback(
    'CHAT',
    'can_create',
    ['SUPPORT', 'PATIENT_SUPPORT', 'DOCTOR_SUPPORT'],
    {
      respectDenial: true,
    },
  );
  return <div>{canSend ? 'chat: can send' : 'chat: cannot send'}</div>;
}

const off = (module_slug: string) => ({ module_slug, can_read: false, can_create: false });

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

  it('lets a role with Create on Attendance & Shifts punch', async () => {
    open([grant('DASHBOARD'), grant('ATTENDANCE', { can_create: true })]);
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

/*
 * The rule shared with the API (attendance.routes.ts): a user's own attendance
 * follows Attendance & Shifts, for any role. Doctor Attendance is no longer in the
 * role editor, but roles saved with it keep their own attendance.
 */
describe('own attendance follows Attendance & Shifts, as the API does', () => {
  const punch = () => screen.queryByRole('button', { name: 'Start Working Day' });

  it('opens the card and the page to an Attendance role with Create', async () => {
    open([grant('DASHBOARD'), grant('ATTENDANCE', { can_create: true })]);
    expect(await screen.findByRole('button', { name: 'Start Working Day' })).toBeInTheDocument();
  });

  it('opens the page through the route guard for an Attendance role', async () => {
    open([grant('ATTENDANCE')], '/staff/my-attendance');
    expect(await screen.findByText('my attendance page')).toBeInTheDocument();
  });

  it('stays open to a role saved with Doctor Attendance', async () => {
    open([grant('DASHBOARD'), grant('DOCTOR_ATTENDANCE', { can_create: true })]);
    expect(await screen.findByRole('button', { name: 'Start Working Day' })).toBeInTheDocument();
  });

  it('Doctor Attendance opens the own attendance page, not the admin one', async () => {
    open([grant('DOCTOR_ATTENDANCE')], '/staff/my-attendance');
    expect(await screen.findByText('my attendance page')).toBeInTheDocument();
  });

  it('Doctor Attendance does not open Attendance & Shifts', async () => {
    open([grant('DOCTOR_ATTENDANCE')], '/attendance');
    expect(await screen.findByText('Access Restricted')).toBeInTheDocument();
  });

  it('is not closed by an all-off Doctor Attendance row', async () => {
    open([grant('DASHBOARD'), off('DOCTOR_ATTENDANCE'), grant('ATTENDANCE', { can_create: true })]);
    expect(await screen.findByRole('button', { name: 'Start Working Day' })).toBeInTheDocument();
  });

  it('ignores a read-only Doctor Attendance row: Attendance with Create can punch', async () => {
    open([
      grant('DASHBOARD'),
      grant('DOCTOR_ATTENDANCE'),
      grant('ATTENDANCE', { can_create: true }),
    ]);
    expect(await screen.findByRole('button', { name: 'Start Working Day' })).toBeInTheDocument();
  });

  it('shows the card without punching to an Attendance role with Read only', async () => {
    open([grant('DASHBOARD'), grant('ATTENDANCE')]);
    expect(await screen.findByText('Daily Attendance')).toBeInTheDocument();
    await waitFor(() => expect(requested()).toContain('attendance/today-status'));
    expect(punch()).not.toBeInTheDocument();
  });

  it('keeps them closed to a role with no grant', async () => {
    open([], '/staff/my-attendance');
    expect(await screen.findByText('Access Restricted')).toBeInTheDocument();
  });
});

describe('chat: an explicit denial is not reopened by a support permission', () => {
  it.each([
    ['support only', [grant('SUPPORT', { can_create: true })], 'chat: can send'],
    [
      'chat cleared, with support',
      [off('CHAT'), grant('SUPPORT', { can_create: true })],
      'chat: cannot send',
    ],
    [
      'chat read only, with support',
      [grant('CHAT'), grant('SUPPORT', { can_create: true })],
      'chat: cannot send',
    ],
    ['no grant', [], 'chat: cannot send'],
  ])('%s', async (_name, permissions, expected) => {
    open(permissions, '/chat-probe');
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });
});
