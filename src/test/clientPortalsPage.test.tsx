import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionProvider } from '../context/PermissionContext';
import ClientPortals from '../pages/ClientPortals';
import api from '../utils/api';
import { pagedAnswer } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { put: ReturnType<typeof vi.fn> }).put = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

const portal = {
  id: 'portal-1',
  lab_id: 'lab-1',
  lab_name: 'City Diagnostics',
  username: 'city_lab',
  email: 'city@lab.com',
  role: 'Lab Admin',
  status: 'ACTIVE',
  login_url: 'https://app.example.com/client/login',
  created_at: new Date().toISOString(),
};

function mockRole(perm: { create: boolean; update: boolean; delete: boolean }) {
  localStorage.setItem('adminRole', 'LabCoordinator');
  vi.mocked(api.get).mockImplementation((url, config) => {
    if (url.includes('rbac/portal-modules/me')) {
      return Promise.resolve({
        data: {
          name: 'LabCoordinator',
          is_system_role: false,
          permissions: [
            {
              module_slug: 'CLIENT_PORTALS',
              can_read: true,
              can_create: perm.create,
              can_update: perm.update,
              can_delete: perm.delete,
              can_manage: false,
            },
          ],
        },
      });
    }
    if (url === 'client-portals') {
      return Promise.resolve({ data: pagedAnswer([portal], (config?.params ?? {}) as Record<string, unknown>) });
    }
    return Promise.resolve({ data: [] });
  });
}

function renderPage() {
  renderWithProviders(
    <PermissionProvider>
      <ClientPortals />
    </PermissionProvider>,
  );
}

describe('Client Portals page RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
    localStorage.clear();
  });

  it('shows Create, Edit and Delete when the role has those permissions', async () => {
    mockRole({ create: true, update: true, delete: true });
    renderPage();

    expect((await screen.findAllByText('City Diagnostics')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Create Client Portal/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /edit/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /delete/i }).length).toBeGreaterThan(0);
  });

  it('hides every mutation action for a read-only role', async () => {
    mockRole({ create: false, update: false, delete: false });
    renderPage();

    expect((await screen.findAllByText('City Diagnostics')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Create Client Portal/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resend email/i })).not.toBeInTheDocument();
  });

  it('shows only the actions the role is granted', async () => {
    mockRole({ create: false, update: true, delete: false });
    renderPage();

    expect((await screen.findAllByText('City Diagnostics')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Create Client Portal/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /edit/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('opens Edit drawer only from the Edit icon (not row click) and shows delete confirmation on Delete icon click', async () => {
    mockRole({ create: true, update: true, delete: true });
    renderPage();

    const table = await screen.findByRole('table');
    const labCellText = within(table).getByText('City Diagnostics');
    fireEvent.click(labCellText);

    // A row click opens the view drawer, never the form.
    expect(document.querySelector('.ui-drawer')).toHaveTextContent('City Diagnostics');
    expect(screen.queryByText('Edit Client Portal')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }));

    // Delete icon triggers confirmation dialog cleanly.
    const deleteBtn = within(table).getByRole('button', { name: 'Delete City Diagnostics' });
    fireEvent.click(deleteBtn);
    expect(
      await screen.findByText(/will no longer be able to sign in to its Client Portal/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Edit icon opens the Edit drawer directly.
    const editBtn = within(table).getByRole('button', { name: 'Edit City Diagnostics' });
    fireEvent.click(editBtn);
    expect(await screen.findByText('Edit Client Portal')).toBeInTheDocument();
  });

  it('shows a View icon on each card in Cards view and opens the view drawer', async () => {
    mockRole({ create: true, update: true, delete: true });
    renderPage();

    expect((await screen.findAllByText('City Diagnostics')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));

    const card = await screen.findByTestId('client-portal-card-portal-1');
    fireEvent.click(within(card).getByRole('button', { name: 'View City Diagnostics' }));

    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveClass('profile-drawer');
    expect(within(drawer).getAllByText('City Diagnostics').length).toBeGreaterThan(0);
  });
});
