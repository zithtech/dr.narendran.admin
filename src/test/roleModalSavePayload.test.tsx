import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import RoleModal, { type Role } from '../components/RoleModal';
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
              DOCTOR: [
                { module_slug: 'APPOINTMENTS', is_enabled: true, is_mandatory: true },
                { module_slug: 'PRESCRIPTIONS', is_enabled: true, is_mandatory: false },
              ],
            },
            configurable: { PATIENT: [], ADMIN: [], DOCTOR: ['APPOINTMENTS', 'PRESCRIPTIONS'] },
          },
        },
      });
    }
    return Promise.resolve({ data: [] });
  });
  vi.mocked(api.put).mockResolvedValue({ data: {} } as never);
  vi.mocked(api).mockResolvedValue({ data: {} } as never);
}

type Row = { module_slug: string; can_read: boolean; can_create: boolean };

async function saveAndReadRows(): Promise<Row[]> {
  fireEvent.click(await screen.findByRole('button', { name: /Save Configuration/i }));
  await waitFor(() =>
    expect(
      vi
        .mocked(api)
        .mock.calls.some(([cfg]) => (cfg as { url?: string }).url === 'rbac/roles/DOCTOR'),
    ).toBe(true),
  );
  const call = vi
    .mocked(api)
    .mock.calls.find(([cfg]) => (cfg as { url?: string }).url === 'rbac/roles/DOCTOR');
  return (call![0] as unknown as { data: { permissions: Row[] } }).data.permissions;
}

const doctor = (permissions: Array<Partial<Row> & { module_slug: string }>) =>
  ({ name: 'DOCTOR', description: '', permissions }) as unknown as Role;

describe('RoleModal saves only the rows the role has or the admin changed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
    mockApi();
  });

  it('does not write an all-off row for an untouched module, so it keeps its package default', async () => {
    renderWithProviders(
      <RoleModal
        isOpen
        onClose={vi.fn()}
        onSave={vi.fn()}
        role={doctor([{ module_slug: 'INVENTORY', can_read: true }])}
      />,
    );
    await screen.findByText('Appointments');

    const rows = await saveAndReadRows();
    expect(rows.map((r) => r.module_slug)).toEqual(['INVENTORY']);
  }, 20000); // the full role drawer is slow to render in jsdom

  it('writes an all-off row when the admin switches a module off, and keeps a stored denial', async () => {
    renderWithProviders(
      <RoleModal
        isOpen
        onClose={vi.fn()}
        onSave={vi.fn()}
        role={doctor([
          { module_slug: 'APPOINTMENTS', can_read: true },
          { module_slug: 'PRESCRIPTIONS', can_read: false, can_create: false },
        ])}
      />,
    );
    // Read-only -> everything -> nothing.
    const toggleAll = await screen.findByLabelText('Toggle all permissions for Appointments');
    fireEvent.click(toggleAll);
    fireEvent.click(toggleAll);

    const rows = await saveAndReadRows();
    const bySlug = Object.fromEntries(rows.map((r) => [r.module_slug, r]));
    expect(Object.keys(bySlug).sort()).toEqual(['APPOINTMENTS', 'PRESCRIPTIONS']);
    expect(bySlug.APPOINTMENTS).toMatchObject({ can_read: false, can_create: false });
    expect(bySlug.PRESCRIPTIONS).toMatchObject({ can_read: false, can_create: false });
  }, 20000);
});
