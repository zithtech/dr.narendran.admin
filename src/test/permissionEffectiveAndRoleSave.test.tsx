import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import RoleModal from '../components/RoleModal';
import { PermissionProvider, usePermission } from '../context/PermissionContext';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { put: ReturnType<typeof vi.fn> }).put = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

function Probe() {
  const { canView, canCreate, isLoading } = usePermission();
  if (isLoading) return <div>loading</div>;
  return (
    <div>
      <span data-testid="rx-create">{String(canCreate('PRESCRIPTIONS'))}</span>
      <span data-testid="labs-view">{String(canView('LABS'))}</span>
      <span data-testid="reviews-view">{String(canView('REVIEWS'))}</span>
    </div>
  );
}

function mockPermissionEndpoints(roleBody: unknown, meBody: unknown) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url.startsWith('rbac/roles/')) return Promise.resolve({ data: roleBody });
    if (url.includes('rbac/portal-modules/me')) return Promise.resolve({ data: { data: meBody } });
    return Promise.resolve({ data: [] });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockReset();
  vi.mocked(api.put).mockReset();
  vi.mocked(api).mockReset();
  localStorage.clear();
});

describe('PermissionContext uses the backend effective permissions', () => {
  it('allows prescription creation granted by enabled portal defaults, even if the raw role lacks it', async () => {
    localStorage.setItem('adminRole', 'Doctor');
    mockPermissionEndpoints(
      { name: 'Doctor', is_system_role: false, permissions: [{ module_slug: 'PATIENTS', can_read: true }] },
      {
        fullAccess: false,
        modules: [{ module_slug: 'PRESCRIPTIONS', is_mandatory: false, is_enabled: true }],
        permissions: [
          { module_slug: 'PATIENTS', can_read: true },
          { module_slug: 'PRESCRIPTIONS', can_read: true, can_create: true, can_update: true },
        ],
      },
    );

    render(
      <PermissionProvider>
        <Probe />
      </PermissionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('rx-create')).toHaveTextContent('true'));
  });

  it('keeps an explicitly granted module visible when its default is disabled', async () => {
    localStorage.setItem('adminRole', 'Doctor');
    mockPermissionEndpoints(
      { name: 'Doctor', is_system_role: false, permissions: [{ module_slug: 'LABS', can_read: true }] },
      {
        fullAccess: false,
        modules: [
          { module_slug: 'LABS', is_mandatory: false, is_enabled: false },
          { module_slug: 'REVIEWS', is_mandatory: false, is_enabled: false },
        ],
        // Backend: disabled default removes only the default grant; the explicit LABS grant stays.
        permissions: [{ module_slug: 'LABS', can_read: true }],
      },
    );

    render(
      <PermissionProvider>
        <Probe />
      </PermissionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('labs-view')).toHaveTextContent('true'));
    // A disabled default with no explicit grant stays hidden (no local doctor fallback).
    expect(screen.getByTestId('reviews-view')).toHaveTextContent('false');
  });

  it('keeps administrators unrestricted by disabled defaults', async () => {
    localStorage.setItem('adminRole', 'Super Admin');
    mockPermissionEndpoints(
      { name: 'Super Admin', is_system_role: true, permissions: [] },
      {
        fullAccess: true,
        modules: [{ module_slug: 'LABS', is_mandatory: false, is_enabled: false }],
        permissions: [],
      },
    );

    render(
      <PermissionProvider>
        <Probe />
      </PermissionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('labs-view')).toHaveTextContent('true'));
  });
});

describe('RoleModal surfaces a failed Default Modules save', () => {
  it('keeps the drawer open with an error, then retries successfully', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'rbac/portal-modules') {
        return Promise.resolve({
          data: {
            data: {
              portals: {
                PATIENT: [],
                DOCTOR: [{ module_slug: 'PRESCRIPTIONS', is_mandatory: false, is_enabled: true }],
                ADMIN: [],
              },
            },
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
    vi.mocked(api).mockResolvedValue({ data: {} } as never);
    vi.mocked(api.put).mockRejectedValueOnce({ response: { data: { error: 'DB down' } } });

    const onSave = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <RoleModal
        isOpen={true}
        onClose={onClose}
        onSave={onSave}
        role={{ name: 'DOCTOR', description: '', permissions: [] } as never}
      />,
    );

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('rbac/portal-modules'));
    // Only a Default Package changed here is sent: switch Prescriptions off in it.
    const slugCell = await screen.findByText('PRESCRIPTIONS');
    // The slug sits under the module's name; the row holds its Mandatory and Enabled switches.
    const pkgRow = slugCell.parentElement!.parentElement!;
    fireEvent.click(within(pkgRow).getAllByRole('switch').at(-1)!);
    const submit = await screen.findByRole('button', { name: /Save Configuration/i });

    fireEvent.click(submit);
    expect(await screen.findByText(/Default Modules could not be saved/i)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // Retry: the portal request now succeeds and the drawer completes normally.
    vi.mocked(api.put).mockResolvedValueOnce({ data: {} } as never);
    fireEvent.click(screen.getByRole('button', { name: /Save Configuration/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const roleCalls = vi.mocked(api).mock.calls.map(([cfg]) => cfg as unknown as { method: string; url: string });
    expect(roleCalls.every((c) => c.method === 'PUT' && c.url === 'rbac/roles/DOCTOR')).toBe(true);
  }, 20000); // the full role drawer is slow to render in jsdom
});
