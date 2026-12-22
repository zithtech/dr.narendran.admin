import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Roles from '../pages/Roles';
import api from '../utils/api';
import { pagedAnswer } from './paged';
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

  /** Answers with the roles that exist now, as pages of `limit` rows. */
  const serve = (roles: () => object[], limit?: number) =>
    vi.mocked(api.get).mockImplementation((_url, config) => {
      const params = (config?.params ?? {}) as Record<string, unknown>;
      return Promise.resolve({
        data: pagedAnswer(roles(), limit && !params.search ? { ...params, limit } : params),
      });
    });

  it('reloads the list, shows the new role, and says it was created', async () => {
    let roles: object[] = [admin];
    serve(() => roles);
    renderWithProviders(<Roles />);

    await screen.findAllByText('ADMIN');
    roles = [admin, patient];
    await openCreateAndSave();

    expect(await screen.findByText('Role created')).toBeInTheDocument();
    expect((await screen.findAllByText('Patient')).length).toBeGreaterThan(0);
  });

  it('finds the new role when it is on another page of the list', async () => {
    let roles: object[] = [admin];
    serve(() => roles, 1);
    renderWithProviders(<Roles />);

    await screen.findAllByText('ADMIN');
    roles = [admin, patient];
    await openCreateAndSave();

    expect(await screen.findByText('Role created')).toBeInTheDocument();
    expect(screen.queryByText(/is not in the roles list/)).toBeNull();
  });

  it('does not claim success when the reloaded list does not contain the role', async () => {
    serve(() => [admin]);
    renderWithProviders(<Roles />);

    await openCreateAndSave();

    expect(await screen.findByText(/was saved but is not in the roles list/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Role created')).toBeNull());
  });

  it('warns instead of claiming success when the table could not reload', async () => {
    let tableFails = false;
    vi.mocked(api.get).mockImplementation((_url, config) => {
      const params = (config?.params ?? {}) as Record<string, unknown>;
      // The check for the role searches by name; the table's own reload does not.
      if (tableFails && !params.search) return Promise.reject(new Error('network down'));
      return Promise.resolve({ data: pagedAnswer([admin, patient], params) });
    });
    renderWithProviders(<Roles />);

    await screen.findAllByText('ADMIN');
    tableFails = true;
    await openCreateAndSave();

    expect(await screen.findByText(/roles list could not be refreshed/)).toBeInTheDocument();
    expect(screen.queryByText('Role created')).toBeNull();
  });
});
