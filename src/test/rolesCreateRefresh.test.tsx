import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Roles from '../pages/Roles';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

// The drawer itself is covered elsewhere; here it only reports a save.
vi.mock('../components/RoleModal', () => ({
  default: ({ isOpen, onSave }: { isOpen: boolean; onSave: (name: string) => void }) =>
    isOpen ? (
      <button type="button" onClick={() => onSave('Patient')}>
        stub-save
      </button>
    ) : null,
}));

vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
    isLoading: false,
  }),
}));

const admin = { name: 'ADMIN', description: 'Admins', is_system_role: true, permissions: [] };
const patient = { name: 'Patient', description: 'Patients', is_system_role: false, permissions: [] };

async function openCreateAndSave() {
  await screen.findAllByText('ADMIN');
  fireEvent.click(screen.getAllByRole('button', { name: /(add|create|new) role/i })[0]!);
  fireEvent.click(await screen.findByRole('button', { name: 'stub-save' }));
}

describe('Roles page after creating a role', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
  });

  it('reloads the list, shows the new role, and only then says it was created', async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: { data: [admin] } })
      .mockResolvedValueOnce({ data: { data: [admin, patient] } });
    renderWithProviders(<Roles />);

    await openCreateAndSave();

    expect(await screen.findByText('Role created')).toBeInTheDocument();
    expect(screen.getAllByText('Patient').length).toBeGreaterThan(0);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('does not claim success when the reloaded list does not contain the role', async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: { data: [admin] } })
      .mockResolvedValueOnce({ data: { data: [admin] } });
    renderWithProviders(<Roles />);

    await openCreateAndSave();

    expect(await screen.findByText(/was saved but is not in the roles list/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Role created')).toBeNull());
  });
});
