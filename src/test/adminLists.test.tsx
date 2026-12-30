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
import { figures, withPaging } from './paged';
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
    .mockImplementation(withPaging((url: string) => Promise.resolve({ data: data[url] ?? [] })));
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
    const list = figures(
      3,
      {
        status: { ACTIVE: 2, INACTIVE: 1 },
        added: { '2026-12': 3 },
        login: { used: 1, never: 1, unknown: 1 },
      },
      { labs: 2, withoutLab: 1 },
    );
    expect(values(portalStats(list, now))).toEqual({
      total: 3,
      active: 2,
      new: 3,
      labs: 2,
      'logged-in': 1,
      never: 1,
    });
  });

  it('counts accounts by role and email status', () => {
    const list = figures(
      3,
      { status: { ACTIVE: 3 }, added: { '2026-12': 3 } },
      { roles: 3, doctors: 1, patients: 1 },
    );
    const stats = userStats(list, { SENT: 1, FAILED: 2 }, now);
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

  it('counts staff by workplace, documents and status without the right to see shifts', () => {
    const list = figures(
      2,
      { status: { ACTIVE: 1, INACTIVE: 1 } },
      { hospitals: 1, branches: 0, withoutDocuments: 2 },
    );
    const stats = staffStats(list, now, false);
    expect(values(stats)).toMatchObject({ hospitals: 1, inactive: 1, 'no-documents': 2 });
    expect(stats.find((s) => s.id === 'inactive')?.note).toBe('1 active');
    expect(stats.some((s) => s.id === 'no-shift')).toBe(false);
  });

  it('counts staff without a shift today', () => {
    const stats = staffStats(figures(4, {}, { onShift: 1, weekOff: 1 }), now, true);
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
    const list = figures(
      4,
      {
        type: { System: 1, Custom: 3 },
        access: { edit: 2, view: 1, none: 1 },
        added: { '2026-12': 4 },
      },
      { modules: 2 },
    );
    expect(values(roleStats(list, now))).toEqual({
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
    expect(drawer.getByText('demo_1', { selector: '.sd-name' })).toBeInTheDocument();
  });

  it('User Accounts: the section drawer flags gaps and sends the email and deletes from them', async () => {
    const failed = {
      entityId: '1',
      status: 'FAILED',
      detail: null,
      failureReason: 'Mailbox not found',
      recipientEmail: 'demo@example.com',
      attempts: 2,
      lastAttemptAt: created_at,
      sentAt: null,
      nextRetryAt: null,
      canSend: true,
    };
    serve({
      'user-accounts': [{ ...account('1', 'PATIENT'), status: 'INACTIVE' }],
      'onboarding-emails/user-accounts': [failed],
    });
    vi.mocked(api.post).mockResolvedValue({ data: { ...failed, status: 'SENT' } });
    renderWithProviders(<Users />);
    fireEvent.click(await screen.findByRole('button', { name: 'demo_1' }));
    const drawer = within(await screen.findByRole('dialog', { name: 'demo_1' }));

    expect(drawer.getByText('Patient login', { selector: '.sd-fact' })).toBeInTheDocument();
    const menu = within(drawer.getByRole('navigation', { name: 'User account sections' }));
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Onboarding email',
      'Access',
      'Record',
    ]);
    const attention = within(drawer.getByRole('region', { name: 'Needs attention' }));
    expect(attention.getByText('2 items need attention')).toBeInTheDocument();
    expect(attention.getByText('Account is inactive')).toBeInTheDocument();
    expect(drawer.getByText('Mailbox not found')).toBeInTheDocument();

    fireEvent.click(attention.getByRole('button', { name: 'Retry' }));
    const confirmSend = within(
      await screen.findByRole('dialog', { name: 'Retry onboarding email?' }),
    );
    fireEvent.click(confirmSend.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('onboarding-emails/user-accounts/1/send'),
    );

    fireEvent.click(drawer.getByRole('button', { name: 'Delete' }));
    const confirmDelete = within(
      await screen.findByRole('dialog', { name: 'Delete user account?' }),
    );
    fireEvent.click(confirmDelete.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith('user-accounts/1', expect.anything()),
    );
    expect(await screen.findByText('User account deleted')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'demo_1' })).toBeNull());
  });

  it('Roles: the View button of a card opens the view drawer', async () => {
    serve({ 'rbac/roles': ROLES });
    renderWithProviders(<Roles />);
    const drawer = await openViewFromCard('role-card-', 'RECEPTION');
    expect(drawer.getByText('RECEPTION', { selector: '.sd-name' })).toBeInTheDocument();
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

  it('Client Portals: opens the details from the row and the name, not from its buttons', async () => {
    serve({ 'client-portals': [portal] });
    renderWithProviders(<ClientPortals />);
    const name = await screen.findByRole('button', { name: 'Demo Lab' });
    const row = name.closest('tr');
    if (!row) throw new Error('row not found');
    fireEvent.click(within(row).getByRole('button', { name: /Resend/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    for (const target of [within(row).getByText('Active'), name]) {
      fireEvent.click(target);
      const drawer = await screen.findByRole('dialog');
      fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  });

  it('Client Portals: hides "Resend email" without update permission', async () => {
    allowed.update = false;
    serve({ 'client-portals': [portal] });
    renderWithProviders(<ClientPortals />);
    expect(await screen.findByRole('button', { name: /Copy login link/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resend/ })).not.toBeInTheDocument();
  });

  it('Client Portals: the row and its View button open the view drawer, a row button does not', async () => {
    serve({ 'client-portals': [portal, unusedPortal] });
    renderWithProviders(<ClientPortals />);
    const table = within(screen.getByRole('table'));
    fireEvent.click(await screen.findByRole('button', { name: /Copy login link for Demo Lab/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    for (const target of [
      table.getByText('Second Lab'),
      table.getByRole('button', { name: 'View Second Lab' }),
    ]) {
      fireEvent.click(target);
      const drawer = await screen.findByRole('dialog');
      expect(within(drawer).getAllByText('Second Lab').length).toBeGreaterThan(0);
      expect(within(drawer).getAllByText('second@example.com').length).toBeGreaterThan(0);
      fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  });

  it('User Accounts: shows six figures and opens the edit form from the edit button', async () => {
    serve({ 'user-accounts': [account('1', 'ADMIN')] });
    renderWithProviders(<Users />);
    const edit = await screen.findByRole('button', { name: 'Edit demo_1' });
    expect(
      within(screen.getByRole('list', { name: 'User account summary' })).getAllByRole('listitem'),
    ).toHaveLength(6);
    fireEvent.click(edit);
    expect(await screen.findByDisplayValue('demo_1')).toBeInTheDocument();
  });

  it.each([
    ['User Accounts', <Users key="p" />, 'demo_1', 'sd-drawer'],
    ['Roles', <Roles key="p" />, 'RECEPTION', 'sd-drawer'],
  ])(
    '%s: opens the details, not the form, from the row and the name',
    async (_page, page, text, look) => {
      serve({ 'user-accounts': [account('1', 'ADMIN')], 'rbac/roles': ROLES });
      renderWithProviders(page);
      const name = await screen.findByRole('button', { name: text });
      const cell = name.closest('tr')?.querySelectorAll('td')[2];
      if (!cell) throw new Error('row not found');
      for (const target of [cell, name]) {
        fireEvent.click(target);
        const drawer = await screen.findByRole('dialog');
        expect(drawer).toHaveClass(look);
        expect(within(drawer).queryByRole('textbox')).not.toBeInTheDocument();
        fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' })[0]!);
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      }
    },
  );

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

  it('Roles: the section drawer lists the modules and deletes the role', async () => {
    serve({ 'rbac/roles': ROLES });
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    renderWithProviders(<Roles />);
    fireEvent.click(await screen.findByRole('button', { name: 'RECEPTION' }));
    const drawer = within(await screen.findByRole('dialog', { name: 'RECEPTION' }));

    expect(drawer.getByText('Custom role', { selector: '.sd-status' })).toBeInTheDocument();
    expect(drawer.getByText('2 modules', { selector: '.sd-fact' })).toBeInTheDocument();
    const menu = within(drawer.getByRole('navigation', { name: 'Role sections' }));
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Access',
      'Permissions2',
      'Record',
    ]);
    const patients = drawer.getByText('Patients', { selector: 'dt' }).closest('.sd-row');
    expect(patients).toHaveTextContent('ViewEdit');
    expect(drawer.queryByRole('region', { name: 'Needs attention' })).toBeNull();

    fireEvent.click(drawer.getByRole('button', { name: 'Delete' }));
    const confirm = within(await screen.findByRole('dialog', { name: 'Delete role?' }));
    fireEvent.click(confirm.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Role deleted')).toBeInTheDocument();
    expect(api.delete).toHaveBeenCalledWith('rbac/roles/RECEPTION', expect.anything());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'RECEPTION' })).toBeNull());
  });

  it('Roles: the section drawer flags a role without access or description', async () => {
    serve({ 'rbac/roles': [{ ...role('EMPTY', []), description: '' }] });
    renderWithProviders(<Roles />);
    fireEvent.click(await screen.findByRole('button', { name: 'EMPTY' }));
    const drawer = within(await screen.findByRole('dialog', { name: 'EMPTY' }));
    const attention = within(drawer.getByRole('region', { name: 'Needs attention' }));
    expect(attention.getByText('No module access')).toBeInTheDocument();
    expect(attention.getByText('No description')).toBeInTheDocument();
    fireEvent.click(attention.getByRole('button', { name: 'Give access' }));
    expect(await screen.findByDisplayValue('EMPTY')).toBeInTheDocument();
  });

  it('Roles: describes the access and asks once before deleting', async () => {
    serve({ 'rbac/roles': ROLES });
    renderWithProviders(<Roles />);
    const row = (await screen.findByText('RECEPTION')).closest('tr');
    expect(row).toHaveTextContent('2 modules');
    expect(row).toHaveTextContent('Can change 1');
    expect(screen.getByText('Full system access')).toBeInTheDocument();

    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    const askToDelete = async () => {
      fireEvent.click(within(row!).getByRole('button', { name: /Delete/ }));
      return within(await screen.findByRole('dialog', { name: 'Delete role?' }));
    };
    fireEvent.click((await askToDelete()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click((await askToDelete()).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Role deleted')).toBeInTheDocument();
    // With the table's view: the answer brings the page, so the table need not reload.
    expect(api.delete).toHaveBeenCalledExactlyOnceWith('rbac/roles/RECEPTION', {
      params: expect.objectContaining({ paged: 'true', page: 1 }),
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
