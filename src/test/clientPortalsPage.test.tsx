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
    expect(document.querySelector('.sd-drawer')).toHaveTextContent('City Diagnostics');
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
    expect(drawer).toHaveClass('sd-drawer');
    expect(within(drawer).getAllByText('City Diagnostics').length).toBeGreaterThan(0);
  });

  it('shows the portal in the section drawer, with its gaps and its actions', async () => {
    mockRole({ create: true, update: true, delete: true });
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    renderPage();
    const table = await screen.findByRole('table');
    fireEvent.click(within(table).getByText('City Diagnostics'));
    const drawer = within(await screen.findByRole('dialog', { name: 'City Diagnostics' }));

    expect(drawer.getByText('city_lab', { selector: '.sd-fact' })).toBeInTheDocument();
    const menu = within(drawer.getByRole('navigation', { name: 'Client portal sections' }));
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Login',
      'Record',
    ]);
    expect(drawer.getAllByText('https://app.example.com/client/login').length).toBeGreaterThan(0);
    const attention = within(drawer.getByRole('region', { name: 'Needs attention' }));
    expect(attention.getByText('1 item needs attention')).toBeInTheDocument();
    expect(attention.getByText('Never logged in')).toBeInTheDocument();
    for (const name of ['Edit portal', 'Copy login link', 'Open login page']) {
      expect(drawer.getByRole('button', { name })).toBeInTheDocument();
    }

    fireEvent.click(drawer.getByRole('button', { name: 'Delete' }));
    const confirm = within(await screen.findByRole('dialog', { name: 'Delete portal access?' }));
    fireEvent.click(confirm.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Portal access deleted')).toBeInTheDocument();
    expect(api.delete).toHaveBeenCalledWith('client-portals/portal-1', expect.anything());
  });

  it('leaves the edit, resend and delete buttons out of the drawer for view-only users', async () => {
    mockRole({ create: false, update: false, delete: false });
    renderPage();
    const table = await screen.findByRole('table');
    fireEvent.click(within(table).getByText('City Diagnostics'));
    const drawer = within(await screen.findByRole('dialog', { name: 'City Diagnostics' }));
    expect(drawer.getByRole('button', { name: 'Copy login link' })).toBeInTheDocument();
    for (const name of ['Edit portal', 'Resend invitation', 'Delete']) {
      expect(drawer.queryByRole('button', { name })).toBeNull();
    }
  });
});
