import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ClientPortalUser } from '../components/ClientPortalModal';
import type { Permission, Role } from '../components/RoleModal';
import type { UserAccount } from '../components/UserModal';
import { accessOf, portalStats, roleStats, staffStats, userStats } from '../pages/adminStats';
import ClientPortals from '../pages/ClientPortals';
import Roles from '../pages/Roles';
import StaffManagement from '../pages/StaffManagement';
import Users from '../pages/Users';
import type { StaffMember } from '../types/staff';
import api from '../utils/api';
import { openViewFromCard } from './cardView';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
const allowed = vi.hoisted(() => ({ update: true }));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => allowed.update,
    canDelete: () => allowed.update,
    canManage: () => true,
  }),
}));

const now = new Date('2026-12-11T00:00:00Z');
const created_at = '2026-12-03T00:00:00.000Z';

const portal: ClientPortalUser = {
  id: 'c1',
  lab_id: 'lab1',
  lab_name: 'Demo Lab',
  username: 'demo_lab',
  email: 'lab@example.com',
  role: 'Lab Admin',
  status: 'ACTIVE',
  login_url: 'https://portal.example.com/login',
  last_login_at: created_at,
  created_at,
};
const unusedPortal: ClientPortalUser = {
  ...portal,
  id: 'c2',
  lab_id: 'lab2',
  lab_name: 'Second Lab',
  email: 'second@example.com',
  last_login_at: null,
};
const legacyPortal: ClientPortalUser = {
  id: 'c3',
  email: 'old@example.com',
  role: 'Client',
  status: 'INACTIVE',
  last_login_at: null,
  legacy: true,
  created_at,
};

const account = (id: string, role: string): UserAccount => ({
  id,
  username: `demo_${id}`,
  role,
  status: 'ACTIVE',
  created_at,
  updated_at: created_at,
});

const staff: StaffMember = {
  id: 's1',
  staffCode: 'STF-001',
  name: 'Demo Nurse',
  phone: '9000010001',
  role: 'Senior Nurse',
  joiningDate: '2026-01-15',
  status: 'ACTIVE',
  documents: [],
  createdAt: created_at,
  created_at,
  updatedAt: created_at,
};

const permission = (module_slug: string, more: Partial<Permission> = {}): Permission => ({
  module_slug,
  can_read: true,
  can_delete: false,
  ...more,
});
const role = (name: string, permissions: Permission[], is_system_role = false): Role => ({
  name,
  description: `${name} description`,
  is_system_role,
  permissions,
  created_at,
});
const ROLES = [
  role('ADMIN', [], true),
  role('RECEPTION', [permission('PATIENTS', { can_update: true }), permission('DOCTORS')]),
  role('VIEWER', [permission('PATIENTS')]),
  role('EMPTY', [permission('PATIENTS', { can_read: false })]),
];

const serve = (data: Record<string, unknown>) =>
  vi
    .mocked(api.get)
    .mockImplementation((url: string) => Promise.resolve({ data: data[url] ?? [] }));
const values = (items: { id: string; value: number | null }[]) =>
  Object.fromEntries(items.map((i) => [i.id, i.value]));

beforeEach(() => {
  localStorage.clear();
  allowed.update = true;
  vi.mocked(api.post).mockResolvedValue({ data: {} });
  vi.mocked(api.delete).mockResolvedValue({ data: {} });
});

describe('figures above the lists', () => {
  it('counts portals, without calling old accounts unused', () => {
    expect(values(portalStats([portal, unusedPortal, legacyPortal], now))).toEqual({
      total: 3,
      active: 2,
      new: 3,
      labs: 2,
      'logged-in': 1,
      never: 1,
    });
  });

  it('counts accounts by role and email status', () => {
    const users = [account('1', 'ADMIN'), account('2', 'Doctor'), account('3', 'PATIENT')];
    const stats = userStats(users, (id) => (id === '1' ? 'SENT' : 'FAILED'), now);
    expect(values(stats)).toEqual({
      total: 3,
      active: 3,
      new: 3,
      'emails-sent': 1,
      'emails-pending': 2,
      admin: 1,
    });
    expect(stats[0]?.note).toBe('3 roles in use');
  });

  it('counts staff by workplace, documents and status when shifts are not known', () => {
    const other = {
      ...staff,
      id: 's2',
      status: 'INACTIVE' as const,
      hospitalName: 'Demo Hospital',
    };
    const stats = staffStats([staff, other], now);
    expect(values(stats)).toMatchObject({ hospitals: 1, inactive: 1, 'no-documents': 2 });
    expect(stats.find((s) => s.id === 'inactive')?.note).toBe('1 active');
    expect(stats.some((s) => s.id === 'no-shift')).toBe(false);
  });

  it("counts staff without a shift today from Shift Management's answer", () => {
    const shift = {
      id: 'sh1',
      name: 'Morning',
      code: 'M',
      start_time: '08:00',
      end_time: '16:00',
      color_code: '#0f766e',
    };
    const resolution = (status: 'ASSIGNED' | 'WEEK_OFF' | 'UNASSIGNED') => ({
      status,
      source: null,
      conflict: false,
      assignment_id: null,
      shift: status === 'ASSIGNED' ? shift : null,
    });
    const team = ['s1', 's2', 's3', 's4'].map((id) => ({ ...staff, id }));
    const today = new Map([
      ['s1', resolution('ASSIGNED')],
      ['s2', resolution('WEEK_OFF')],
      ['s3', resolution('UNASSIGNED')],
    ]) as Parameters<typeof staffStats>[2];
    const stats = staffStats(team, now, today);
    expect(values(stats)).toMatchObject({ 'no-shift': 2 });
    expect(stats.find((s) => s.id === 'no-shift')?.note).toBe('1 on shift, 1 weekly off');
  });

  it('tells full, editing, view-only and no access apart', () => {
    expect(ROLES.map(accessOf)).toEqual([
      { isFull: true, modules: 0, editable: 0 },
      { isFull: false, modules: 2, editable: 1 },
      { isFull: false, modules: 1, editable: 0 },
      { isFull: false, modules: 0, editable: 0 },
    ]);
    expect(values(roleStats(ROLES, now))).toEqual({
      total: 4,
      system: 1,
      new: 4,
      editors: 2,
      modules: 2,
      'no-access': 1,
    });
  });
});

describe('Administration lists', () => {
  it('User Accounts: the View button of a card opens the view drawer', async () => {
    serve({ 'user-accounts': [account('1', 'ADMIN')] });
    renderWithProviders(<Users />);
    const drawer = await openViewFromCard('user-card-', 'demo_1');
    expect(drawer.getByText('demo_1', { selector: '.profile-name' })).toBeInTheDocument();
  });

  it('Roles: the View button of a card opens the view drawer', async () => {
    serve({ 'rbac/roles': ROLES });
    renderWithProviders(<Roles />);
    const drawer = await openViewFromCard('role-card-', 'RECEPTION');
    expect(drawer.getByText('RECEPTION', { selector: '.profile-name' })).toBeInTheDocument();
  });

  it('Client Portals: shows logins, resends the invitation and includes Edit and Delete buttons', async () => {
    serve({ 'client-portals': [portal, unusedPortal, legacyPortal] });
    renderWithProviders(<ClientPortals />);
    expect(await screen.findByText('Demo Lab')).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: 'Client portal summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    expect(within(screen.getByRole('table')).getByText('Never logged in')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Not recorded')).toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).getByRole('button', { name: 'Edit Demo Lab' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).getByRole('button', { name: 'Delete Demo Lab' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Resend invitation email to Demo Lab' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('client-portals/c1/resend-invite', expect.anything()),
    );
  });

  it('Client Portals: hides "Resend email" without update permission', async () => {
    allowed.update = false;
    serve({ 'client-portals': [portal] });
    renderWithProviders(<ClientPortals />);
    expect(await screen.findByRole('button', { name: /Copy login link/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resend/ })).not.toBeInTheDocument();
  });

  it('Client Portals: clicking the View button opens its view drawer without row click', async () => {
    serve({ 'client-portals': [portal, unusedPortal] });
    renderWithProviders(<ClientPortals />);
    const table = within(screen.getByRole('table'));
    // A row button or row cell click keeps Edit/View closed until explicit View button click.
    fireEvent.click(await screen.findByRole('button', { name: /Copy login link for Demo Lab/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(table.getByText('Second Lab'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(table.getByRole('button', { name: 'View Second Lab' }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getAllByText('Second Lab').length).toBeGreaterThan(0);
    expect(within(drawer).getAllByText('second@example.com').length).toBeGreaterThan(0);
  });

  it('User Accounts: shows six figures and opens the edit form from the name', async () => {
    serve({ 'user-accounts': [account('1', 'ADMIN')] });
    renderWithProviders(<Users />);
    const name = await screen.findByRole('button', { name: 'demo_1' });
    expect(
      within(screen.getByRole('list', { name: 'User account summary' })).getAllByRole('listitem'),
    ).toHaveLength(6);
    fireEvent.click(name);
    expect(await screen.findByDisplayValue('demo_1')).toBeInTheDocument();
  });

  it('Staff Management: says when no hospital is set and limits the menu to the rights', async () => {
    allowed.update = false;
    serve({ staff: [staff] });
    renderWithProviders(<StaffManagement />);
    expect(await screen.findByText('Demo Nurse')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('No hospital')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Demo Nurse' }));
    expect(await screen.findByText('View Details & Documents')).toBeInTheDocument();
    expect(screen.queryByText('Edit Staff Profile')).not.toBeInTheDocument();
    expect(screen.queryByText('Delete Staff Member')).not.toBeInTheDocument();
  });

  it('Roles: describes the access and does not report a cancelled delete as done', async () => {
    serve({ 'rbac/roles': ROLES });
    renderWithProviders(<Roles />);
    const row = (await screen.findByText('RECEPTION')).closest('tr');
    expect(row).toHaveTextContent('2 modules');
    expect(row).toHaveTextContent('Can change 1');
    expect(screen.getByText('Full system access')).toBeInTheDocument();

    fireEvent.click(within(row!).getByRole('button', { name: /Delete/ }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /Delete/ }),
    );
    const second = await screen.findByText('Are you sure you want to delete this role?');
    const popup = second.closest<HTMLElement>('.ant-modal-container, .ant-modal-content');
    fireEvent.click(within(popup!).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText(/Deleting/)).not.toBeInTheDocument());
    expect(api.delete).not.toHaveBeenCalled();
    expect(screen.queryByText('Role deleted')).not.toBeInTheDocument();
  });
});
