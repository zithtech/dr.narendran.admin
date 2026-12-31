import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RoleModal from '../components/RoleModal';
import Roles from '../pages/Roles';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../context/PermissionContext', async (actual) => ({
  ...(await actual<object>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canRead: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
    isLoading: false,
    roleName: 'SUPER_ADMIN',
  }),
}));

// On the page the drawer only sends an edit the way the real one does (through saveUpdate).
const realRoleModal = vi.hoisted(() => ({ use: false }));
vi.mock('../components/RoleModal', async (actual) => {
  const Real = (await actual<{ default: typeof RoleModal }>()).default;
  return {
    default: (props: Parameters<typeof RoleModal>[0]) => {
      if (realRoleModal.use) return <Real {...props} />;
      const { isOpen, role, saveUpdate, onSave } = props;
      return isOpen && role ? (
        <button
          type="button"
          onClick={() => {
            saveUpdate!(role.name, { name: 'Doctors', description: 'Renamed', permissions: [] }).then(
              () => onSave('Doctors'),
              () => undefined,
            );
          }}
        >
          stub-save
        </button>
      ) : null;
    },
  };
});

const role = (name: string, description = '') => ({
  id: name,
  name,
  description,
  is_system_role: false,
  created_at: '2026-12-01T10:00:00.000Z',
  permissions: [],
});
const meta = (total: number) => ({ total, overall: total, facets: {}, stats: {} });

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
let deleteAnswer: () => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  realRoleModal.use = false;
  putAnswer = () => ({ ...role('Doctors', 'Renamed'), list: { row: role('Doctors', 'Renamed'), meta: meta(2) } });
  deleteAnswer = () => ({ list: { data: [role('ADMIN'), role('STAFF')], meta: meta(2) } });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT' && url.startsWith('rbac/roles/')
        ? putAnswer(config)
        : method === 'DELETE'
          ? deleteAnswer()
          : url === 'rbac/roles'
            ? { data: [role('DOCTOR', 'Doctors'), role('ADMIN')], meta: meta(3) }
            : url === 'rbac/portal-modules'
              ? {
                  data: {
                    portals: {
                      PATIENT: [],
                      DOCTOR: [{ module_slug: 'PRESCRIPTIONS', is_mandatory: false, is_enabled: true }],
                      ADMIN: [],
                    },
                  },
                }
              : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const settle = () => new Promise((r) => setTimeout(r, 150));
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;

async function openPage() {
  renderWithProviders(<Roles />);
  await waitFor(() => expect(screen.getAllByText('DOCTOR').length).toBeGreaterThan(0));
  await settle();
}

async function whileDoing(run: () => void) {
  const before = sent.length;
  await act(async () => {
    run();
    await settle();
  });
  return sent.slice(before);
}

describe('Roles & Permissions: edits and deletes are single requests', () => {
  it('an edit sends only the PUT, with the view, and shows the renamed row from its answer', async () => {
    await openPage();
    fireEvent.click(within(rowOf('DOCTOR')).getByRole('button', { name: 'Edit DOCTOR' }));
    const after = await whileDoing(() => fireEvent.click(screen.getByRole('button', { name: 'stub-save' })));
    expect(after.map((s) => s.line)).toEqual(['PUT rbac/roles/DOCTOR']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1 });
    await waitFor(() => expect(screen.getAllByText('Doctors').length).toBeGreaterThan(0));
    expect(screen.queryAllByText('DOCTOR')).toHaveLength(0);
    expect(await screen.findByText('Role updated')).toBeInTheDocument();
  });

  it('an edit loads the page again when the server sends no list (an older backend)', async () => {
    putAnswer = () => role('Doctors', 'Renamed');
    await openPage();
    fireEvent.click(within(rowOf('DOCTOR')).getByRole('button', { name: 'Edit DOCTOR' }));
    const after = await whileDoing(() => fireEvent.click(screen.getByRole('button', { name: 'stub-save' })));
    expect(after.map((s) => s.line)).toEqual(['PUT rbac/roles/DOCTOR', 'GET rbac/roles']);
  });

  it('a delete sends only the DELETE, and shows the page from its answer', async () => {
    await openPage();
    fireEvent.click(within(rowOf('DOCTOR')).getByRole('button', { name: 'Delete DOCTOR' }));
    const dialog = await screen.findByRole('dialog', { name: /Delete/ });
    const after = await whileDoing(() => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' })));
    expect(after.map((s) => s.line)).toEqual(['DELETE rbac/roles/DOCTOR']);
    await waitFor(() => expect(screen.queryAllByText('DOCTOR')).toHaveLength(0));
    expect(screen.getAllByText('STAFF').length).toBeGreaterThan(0);
  });
});

describe('Role drawer: a save sends only what changed', () => {
  async function saveDoctor(change?: () => void) {
    realRoleModal.use = true;
    const events: string[] = [];
    const listen = (name: string) => window.addEventListener(name, () => events.push(name));
    listen('admin-auth-changed');
    listen('rbac-roles-changed');
    renderWithProviders(
      <RoleModal isOpen onClose={() => undefined} onSave={() => undefined} role={role('DOCTOR')} />,
    );
    await screen.findByText('PRESCRIPTIONS', {}, { timeout: 5000 });
    change?.();
    const after = await whileDoing(() =>
      fireEvent.click(screen.getByRole('button', { name: /Save Configuration/i })),
    );
    return { lines: after.map((s) => s.line), events };
  }

  it('leaves an unchanged Default Package alone, and reloads permissions in the background only', async () => {
    const { lines, events } = await saveDoctor();
    expect(lines).toEqual(['PUT rbac/roles/DOCTOR']);
    // "admin-auth-changed" (sign-in / sign-out) would show the loading guard and remount the page.
    expect(events).toEqual(['rbac-roles-changed']);
  }, 20000);

  it('sends the Default Package when it was changed', async () => {
    const { lines } = await saveDoctor(() => {
      const row = screen.getByText('PRESCRIPTIONS').parentElement!.parentElement!;
      fireEvent.click(within(row).getAllByRole('switch').at(-1)!);
    });
    expect(lines).toEqual(['PUT rbac/roles/DOCTOR', 'PUT rbac/portal-modules/DOCTOR']);
  }, 20000);
});
