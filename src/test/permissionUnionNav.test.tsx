import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { filterNavigationByPermissions, NAVIGATION_CATEGORIES } from '../components/navigation/navigationConfig';
import { PermissionProvider, usePermission } from '../context/PermissionContext';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

const perm = (module_slug: string, grant: Record<string, boolean>) => ({
  module_slug,
  can_read: false,
  can_write: false,
  can_create: false,
  can_update: false,
  can_delete: false,
  can_manage: false,
  ...grant,
});

/** Renders the nav slugs the logged-in role can see, as the top navigation does. */
function NavProbe() {
  const { canView, canCreate, canUpdate, isLoading } = usePermission();
  if (isLoading) return <div>loading</div>;
  const slugs = filterNavigationByPermissions(NAVIGATION_CATEGORIES, [], false, [], canView)
    .flatMap((c) => c.modules.map((m) => m.slug))
    .filter((s, i, all) => all.indexOf(s) === i);
  return (
    <div>
      <span data-testid="nav">{slugs.sort().join(',')}</span>
      <span data-testid="inv-create">{String(canCreate('INVENTORY'))}</span>
      <span data-testid="inv-update">{String(canUpdate('INVENTORY'))}</span>
      <span data-testid="hosp-read">{String(canView('HOSPITALS'))}</span>
    </div>
  );
}

describe('after login the app shows Default Package + All Modules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
    localStorage.clear();
    localStorage.setItem('adminRole', 'QA Doctor Check');
  });

  it('shows the combined modules from /rbac/portal-modules/me with their own actions', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.startsWith('rbac/roles/')) {
        return Promise.resolve({ data: { name: 'QA Doctor Check', is_system_role: false, permissions: [] } });
      }
      if (url === '/rbac/portal-modules/me') {
        return Promise.resolve({
          data: {
            data: {
              fullAccess: false,
              permissions: [
                // From the Doctor Default Package
                perm('APPOINTMENTS', { can_read: true, can_create: true, can_update: true }),
                perm('PATIENTS', { can_read: true }),
                // Added in All Modules
                perm('INVENTORY', { can_read: true, can_create: true }),
                // Create + Delete granted without Read: still shown (write implies read)
                perm('HOSPITALS', { can_create: true, can_delete: true }),
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    renderWithProviders(
      <PermissionProvider>
        <NavProbe />
      </PermissionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('nav').textContent).toContain('INVENTORY'));
    const nav = screen.getByTestId('nav').textContent.split(',');
    for (const slug of ['APPOINTMENTS', 'PATIENTS', 'INVENTORY', 'HOSPITALS']) expect(nav).toContain(slug);
    // Not granted anywhere: not shown.
    for (const slug of ['PHARMACY', 'ROLES', 'LABS']) expect(nav).not.toContain(slug);
    expect(screen.getByTestId('inv-create')).toHaveTextContent('true');
    expect(screen.getByTestId('inv-update')).toHaveTextContent('false');
    expect(screen.getByTestId('hosp-read')).toHaveTextContent('true');
  });
});
