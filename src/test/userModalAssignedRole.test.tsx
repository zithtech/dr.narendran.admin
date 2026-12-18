import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import UserModal, {
  matchRoleName,
  parseRbacRolesResponse,
  type UserAccount,
} from '../components/UserModal';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

const rolesFromRbac = [
  { name: 'Super admin', description: 'Everything', is_system_role: true, permissions: [] },
  { name: 'ADMIN', description: 'Upper admin', permissions: [] },
  { name: 'admin', description: 'Lower admin', permissions: [] },
  { name: 'Patient', description: 'Portal patient', permissions: [] },
  {
    name: 'Billing Clerk',
    description: 'Handles invoices',
    permissions: [{ module_slug: 'BILLING', can_read: true }],
  },
];

const fillCredentials = () => {
  fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'new_user' } });
  fireEvent.change(screen.getByPlaceholderText(/Enter a strong secret passphrase/i), {
    target: { value: 'SafePass123' },
  });
};

const editAccount = (role: string): UserAccount => ({
  id: 'usr-1',
  username: 'existing_user',
  role,
  status: 'ACTIVE',
  created_at: '2026-11-01T10:00:00.000Z',
  updated_at: '2026-11-01T10:00:00.000Z',
});

describe('UserModal Assigned Role dropdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: rolesFromRbac });
    vi.mocked(api).mockResolvedValue({ data: { success: true } });
  });

  it('parses the roles payload without inventing or merging roles', () => {
    expect(parseRbacRolesResponse(rolesFromRbac).map((r) => r.name)).toEqual([
      'Super admin',
      'ADMIN',
      'admin',
      'Patient',
      'Billing Clerk',
    ]);
    expect(parseRbacRolesResponse({ data: [{ name: ' X ' }] }).map((r) => r.name)).toEqual(['X']);
    expect(parseRbacRolesResponse([{ slug: 'USERS', name: 'Users' }, { name: '' }, null])).toEqual(
      [],
    );
    expect(parseRbacRolesResponse(undefined)).toEqual([]);
  });

  it('matches stored roles exactly first, then case-insensitively', () => {
    const names = ['ADMIN', 'admin', 'Patient'];
    expect(matchRoleName('admin', names)).toBe('admin');
    expect(matchRoleName('ADMIN', names)).toBe('ADMIN');
    expect(matchRoleName('PATIENT', names)).toBe('Patient');
    expect(matchRoleName('Ghost', names)).toBeUndefined();
  });

  it('lists every role from Roles & Permissions and nothing hardcoded', async () => {
    renderWithProviders(
      <UserModal isOpen={true} onClose={vi.fn()} userAccount={null} onSave={vi.fn()} />,
    );

    expect(await screen.findByText('Handles invoices')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('rbac/roles');
    for (const r of rolesFromRbac) {
      expect(screen.getByText(r.description)).toBeInTheDocument();
    }
    // Roles that do not exist in Roles & Permissions are not offered.
    expect(screen.queryByText('DOCTOR')).not.toBeInTheDocument();
    expect(screen.queryByText('PATIENT')).not.toBeInTheDocument();
    expect(screen.getByText('Assigned Role')).toBeInTheDocument();
  });

  it('requires a role on create instead of defaulting to one', async () => {
    renderWithProviders(
      <UserModal isOpen={true} onClose={vi.fn()} userAccount={null} onSave={vi.fn()} />,
    );
    await screen.findByText('Handles invoices');
    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: /Create User Account/i }));

    expect(await screen.findByText('Role is required.')).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it('saves the exact role picked, even when another differs only by case', async () => {
    const onSave = vi.fn();
    renderWithProviders(
      <UserModal isOpen={true} onClose={vi.fn()} userAccount={null} onSave={onSave} />,
    );
    await screen.findByText('Lower admin');
    fillCredentials();
    fireEvent.click(screen.getByText('Lower admin'));
    fireEvent.click(screen.getByRole('button', { name: /Create User Account/i }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          url: 'user-accounts',
          data: expect.objectContaining({ role: 'admin' }),
        }),
      );
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('shows a role created after the drawer opened without reopening it', async () => {
    renderWithProviders(
      <UserModal isOpen={true} onClose={vi.fn()} userAccount={null} onSave={vi.fn()} />,
    );
    await screen.findByText('Handles invoices');

    vi.mocked(api.get).mockResolvedValue({
      data: [...rolesFromRbac, { name: 'Night Nurse', description: 'Ward cover', permissions: [] }],
    });
    act(() => {
      window.dispatchEvent(new Event('rbac-roles-changed'));
    });

    expect(await screen.findByText('Ward cover')).toBeInTheDocument();
  });

  it('maps a legacy stored role to its Roles & Permissions entry when editing', async () => {
    renderWithProviders(
      <UserModal
        isOpen={true}
        onClose={vi.fn()}
        userAccount={editAccount('PATIENT')}
        onSave={vi.fn()}
      />,
    );
    await screen.findByText('Portal patient');
    expect(screen.getByText('Portal patient').closest('button')).toHaveClass('is-active');

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          data: expect.objectContaining({ role: 'Patient' }),
        }),
      );
    });
  });

  it('flags a role that no longer exists and asks for a valid one', async () => {
    renderWithProviders(
      <UserModal
        isOpen={true}
        onClose={vi.fn()}
        userAccount={editAccount('Deleted Role')}
        onSave={vi.fn()}
      />,
    );
    expect(
      (await screen.findAllByText(/Not found in Roles & Permissions/i)).length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(await screen.findByText('Invalid user role selected.')).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it('surfaces a failed roles fetch instead of silently showing defaults', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Forbidden'));
    renderWithProviders(
      <UserModal isOpen={true} onClose={vi.fn()} userAccount={null} onSave={vi.fn()} />,
    );
    expect(await screen.findByTestId('user-roles-error')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByText('Handles invoices')).toBeInTheDocument();
    expect(screen.queryByTestId('user-roles-error')).not.toBeInTheDocument();
  });
});
