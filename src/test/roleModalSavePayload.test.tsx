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
  vi.mocked(api.put).mockResolvedValue({ data: {} });
  vi.mocked(api).mockResolvedValue({ data: {} });
}

interface Row {
  module_slug: string;
  can_read: boolean;
  can_create: boolean;
}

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

const doctor = (permissions: (Partial<Row> & { module_slug: string })[]) =>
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

/** Saves, then reopens the drawer with what was saved and saves again untouched. */
async function saveReopenSave(view: ReturnType<typeof renderWithProviders>) {
  const first = await saveAndReadRows();
  vi.mocked(api).mockClear();
  view.unmount();
  renderWithProviders(<RoleModal isOpen onClose={vi.fn()} onSave={vi.fn()} role={doctor(first)} />);
  await screen.findByText('Appointments');
  const second = await saveAndReadRows();
  return { first, second };
}

const allOff = { can_read: false, can_create: false };

describe('RoleModal Clear saves explicit denials; Reset to default removes rows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockReset();
    mockApi();
  });

  it('Clear all denies every listed module, mandatory ones included, and stays denied after reopening', async () => {
    const view = renderWithProviders(
      <RoleModal
        isOpen
        onClose={vi.fn()}
        onSave={vi.fn()}
        // Lower-case slug, as older rows store it.
        role={doctor([
          { module_slug: 'appointments', can_read: true },
          { module_slug: 'INVENTORY', can_read: true },
        ])}
      />,
    );
    await screen.findByText('Appointments');
    fireEvent.click(screen.getByRole('button', { name: /^Clear all$/ }));

    const { first, second } = await saveReopenSave(view);
    expect(second).toEqual(first);
    const slugs = first.map((r) => r.module_slug);
    // APPOINTMENTS is mandatory in the Doctor package: left out, it would come back.
    expect(slugs).toEqual(expect.arrayContaining(['APPOINTMENTS', 'INVENTORY', 'PRESCRIPTIONS']));
    expect(new Set(slugs).size).toBe(slugs.length); // one row per module, upper-case
    for (const row of first) {
      expect(row.module_slug).toBe(row.module_slug.toUpperCase());
      expect(row).toMatchObject(allOff);
    }
  }, 40000);

  it('category Clear denies that category only, and an old lower-case copy never comes back', async () => {
    const view = renderWithProviders(
      <RoleModal
        isOpen
        onClose={vi.fn()}
        onSave={vi.fn()}
        role={doctor([
          { module_slug: 'prescriptions', can_read: true, can_create: true },
          { module_slug: 'APPOINTMENTS', can_read: true },
        ])}
      />,
    );
    await screen.findByText('Appointments');
    fireEvent.click(screen.getByRole('button', { name: /^Operations/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Clear all$/ }));

    const { first, second } = await saveReopenSave(view);
    expect(second).toEqual(first);
    const bySlug = Object.fromEntries(first.map((r) => [r.module_slug, r]));
    expect(first).toHaveLength(Object.keys(bySlug).length); // no second casing of a module
    expect(bySlug.PRESCRIPTIONS).toMatchObject(allOff);
    expect(bySlug.INVENTORY).toMatchObject(allOff);
    // Outside Operations nothing changed: Appointments keeps its grant.
    expect(bySlug.APPOINTMENTS).toMatchObject({ can_read: true });
    for (const row of first.filter((r) => r.module_slug !== 'APPOINTMENTS')) {
      expect(row).toMatchObject(allOff);
    }
  }, 40000);

  it('Reset to default removes the rows, so each module follows its package again after reopening', async () => {
    const view = renderWithProviders(
      <RoleModal
        isOpen
        onClose={vi.fn()}
        onSave={vi.fn()}
        role={doctor([
          { module_slug: 'APPOINTMENTS', can_read: false, can_create: false },
          { module_slug: 'INVENTORY', can_read: true },
        ])}
      />,
    );
    await screen.findByText('Appointments');
    fireEvent.click(screen.getByRole('button', { name: /Reset to default/ }));

    const { first, second } = await saveReopenSave(view);
    expect(first).toEqual([]);
    expect(second).toEqual([]);
  }, 40000);
});
