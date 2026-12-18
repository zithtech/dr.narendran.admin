import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import RoleModal, { type Role, rolePackageOf } from '../components/RoleModal';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

const modules = [
  { slug: 'APPOINTMENTS', name: 'Appointments' },
  { slug: 'PRESCRIPTIONS', name: 'Prescriptions' },
  { slug: 'INVENTORY', name: 'Medicine Inventory' },
];

const row = (module_slug: string, is_enabled: boolean, is_mandatory = false) => ({
  module_slug,
  is_enabled,
  is_mandatory,
});

function mockApi() {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === 'rbac/modules') return Promise.resolve({ data: modules });
    if (url === 'rbac/portal-modules') {
      return Promise.resolve({
        data: {
          data: {
            portals: {
              PATIENT: [],
              ADMIN: [],
              // Doctor package: Appointments on, Prescriptions off.
              DOCTOR: [row('APPOINTMENTS', true), row('PRESCRIPTIONS', false)],
            },
            configurable: { PATIENT: [], ADMIN: [], DOCTOR: ['APPOINTMENTS', 'PRESCRIPTIONS'] },
          },
        },
      });
    }
    return Promise.resolve({ data: [] });
  });
}

const card = (name: RegExp) =>
  screen.queryByLabelText(new RegExp(`Toggle all permissions for ${name.source}`, 'i'))?.closest('.rounded-xl') ?? null;
const isTagged = (name: RegExp) => {
  const c = card(name);
  return c ? within(c as HTMLElement).queryByText('Default Package') !== null : false;
};
const cardOrder = () =>
  screen.getAllByLabelText(/Toggle all permissions for /).map((b) => b.getAttribute('aria-label'));

function renderFor(role: Role | null) {
  return renderWithProviders(<RoleModal isOpen={true} onClose={vi.fn()} role={role} onSave={vi.fn()} />);
}

describe('RoleModal: All Modules combines the Default Package with extra modules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
    mockApi();
  });

  it('maps role names to Default Packages as the backend does', () => {
    expect(rolePackageOf('Doctor')).toBe('DOCTOR');
    expect(rolePackageOf('Senior Doctor')).toBe('DOCTOR');
    expect(rolePackageOf('Patient')).toBe('PATIENT');
    expect(rolePackageOf('ADMIN')).toBe('ADMIN');
    expect(rolePackageOf('Storekeeper')).toBeNull();
    expect(rolePackageOf('Super Admin')).toBeNull();
  });

  it('includes the Default Package modules automatically, first and tagged, and keeps every other module addable', async () => {
    renderFor({ name: 'DOCTOR', description: '', permissions: [] } as unknown as Role);

    await waitFor(() => expect(isTagged(/Appointments/)).toBe(true));
    // Off in the package: still listed so it can be granted here, but not tagged.
    expect(card(/Prescription/)).not.toBeNull();
    expect(isTagged(/Prescription/)).toBe(false);
    expect(card(/Medicine Inventory/)).not.toBeNull();
    expect(isTagged(/Medicine Inventory/)).toBe(false);
    // One card per module, package modules first.
    const order = cardOrder();
    expect(new Set(order).size).toBe(order.length);
    expect(order[0]).toMatch(/Appointments/);
    expect(screen.getByTestId('role-package-note')).toHaveTextContent('Doctor Default Package');
  });

  it('switching a module on in the Default Package tags it in All Modules straight away', async () => {
    renderFor({ name: 'DOCTOR', description: '', permissions: [] } as unknown as Role);
    await waitFor(() => expect(isTagged(/Appointments/)).toBe(true));
    expect(isTagged(/Prescription/)).toBe(false);

    const slugCell = await screen.findByText('PRESCRIPTIONS');
    const pkgRow = slugCell.closest<HTMLElement>('.flex.items-center.justify-between')!;
    const [, enabledSwitch] = within(pkgRow).getAllByRole('switch');
    fireEvent.click(enabledSwitch!);

    await waitFor(() => expect(isTagged(/Prescription/)).toBe(true));
  });

  it('a custom role has no Default Package: every module listed, none tagged', async () => {
    renderFor(null);
    fireEvent.change(screen.getByPlaceholderText(/Lab Technician/), { target: { value: 'Storekeeper' } });

    await waitFor(() => expect(card(/Prescription/)).not.toBeNull());
    expect(card(/Appointments/)).not.toBeNull();
    expect(isTagged(/Appointments/)).toBe(false);
    expect(screen.queryByTestId('role-package-note')).toBeNull();
  });

  it('ticking Create, Update or Delete ticks Read; clearing Read clears them', async () => {
    renderFor({ name: 'Storekeeper', description: '', permissions: [] } as unknown as Role);
    fireEvent.click(await screen.findByLabelText(/Expand Medicine Inventory/));

    const box = (action: string) =>
      screen.getByLabelText<HTMLInputElement>(new RegExp(`^${action} permission for Medicine Inventory`));
    fireEvent.click(box('Create'));
    await waitFor(() => expect(box('Read').checked).toBe(true));
    expect(box('Create').checked).toBe(true);

    fireEvent.click(box('Read'));
    await waitFor(() => expect(box('Create').checked).toBe(false));
    expect(box('Read').checked).toBe(false);
  });
});
