import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionProvider, usePermission } from '../context/PermissionContext';
import { ACCESS_CHANGED_EVENT, PERMISSION_DENIED_EVENT } from '../lib/permissionEvents';
import api from '../utils/api';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  return { default: fn };
});

// The socket stand-in keeps the handlers so a test can fire server events.
const socketHandlers = vi.hoisted(() => new Map<string, Set<(...args: unknown[]) => void>>());
vi.mock('../features/chat/services/chatSocket', () => ({
  chatSocket: {
    isConnected: () => false,
    on: (event: string, handler: (...args: unknown[]) => void) => {
      if (!socketHandlers.has(event)) socketHandlers.set(event, new Set());
      socketHandlers.get(event)!.add(handler);
    },
    off: (event: string, handler: (...args: unknown[]) => void) => {
      socketHandlers.get(event)?.delete(handler);
    },
  },
}));

function fire(event: string, ...args: unknown[]) {
  act(() => {
    for (const handler of socketHandlers.get(event) ?? []) handler(...args);
  });
}

function Probe() {
  const { canDelete, isLoading } = usePermission();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="labs-delete">{String(canDelete('LABS'))}</span>
    </div>
  );
}

const reply = (canDelete: boolean) => ({
  data: {
    data: {
      fullAccess: false,
      permissions: [{ module_slug: 'LABS', can_read: true, can_delete: canDelete }],
      explicitModules: ['LABS'],
      deniedModules: [],
      disabledModules: [],
    },
  },
});

const urls = () => vi.mocked(api.get).mock.calls.map(([url]) => String(url));
const meCalls = () => urls().filter((u) => u.includes('rbac/portal-modules/me')).length;

async function renderLoaded() {
  render(
    <PermissionProvider>
      <Probe />
    </PermissionProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
}

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  socketHandlers.clear();
  localStorage.clear();
  localStorage.setItem('adminRole', 'Lab Manager');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('permission checks', () => {
  it('asks once, for the effective access only, when that answer comes back', async () => {
    vi.mocked(api.get).mockResolvedValue(reply(true));
    await renderLoaded();

    expect(urls()).toEqual(['/rbac/portal-modules/me']);
    expect(screen.getByTestId('labs-delete')).toHaveTextContent('true');
  });

  it('also asks for the role when the effective answer has no per-module lists', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('rbac/portal-modules/me')
          ? { data: { data: { fullAccess: false, permissions: [] } } }
          : { data: { name: 'Lab Manager', permissions: [] } },
      ),
    );
    await renderLoaded();

    expect(urls()).toEqual(['/rbac/portal-modules/me', 'rbac/roles/Lab%20Manager']);
  });

  it('does not ask for the role when the account has full access', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { data: { fullAccess: true } } });
    await renderLoaded();

    expect(urls()).toEqual(['/rbac/portal-modules/me']);
  });

  it("falls back to the role's own permissions when the effective access fails", async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.includes('rbac/portal-modules/me')) return Promise.reject(new Error('down'));
      return Promise.resolve({
        data: { name: 'Lab Manager', permissions: [{ module_slug: 'LABS', can_delete: true }] },
      });
    });
    await renderLoaded();

    expect(urls()).toEqual(['/rbac/portal-modules/me', 'rbac/roles/Lab%20Manager']);
    expect(screen.getByTestId('labs-delete')).toHaveTextContent('true');
  });

  it('does not ask again on a timer, on focus or when the tab becomes visible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.get).mockResolvedValue(reply(true));
    await renderLoaded();

    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(10 * 60_000);
    });
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
    });

    expect(urls()).toEqual(['/rbac/portal-modules/me']);
  });

  it("loads again when the server says access changed, and shows the new answer", async () => {
    vi.mocked(api.get).mockResolvedValue(reply(true));
    await renderLoaded();

    vi.mocked(api.get).mockResolvedValue(reply(false));
    fire(ACCESS_CHANGED_EVENT, { scope: 'roles' });

    await waitFor(() => expect(screen.getByTestId('labs-delete')).toHaveTextContent('false'));
    expect(meCalls()).toBe(2);
    // A background re-check: the page stays on screen.
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it("checks once for a role saved in this tab: the server's notice right after adds nothing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.get).mockResolvedValue(reply(true));
    await renderLoaded();
    act(() => {
      window.dispatchEvent(new Event('rbac-roles-changed'));
    });
    await waitFor(() => expect(meCalls()).toBe(2));
    vi.advanceTimersByTime(300);
    fire(ACCESS_CHANGED_EVENT, { scope: 'roles' });
    expect(meCalls()).toBe(2);
    // A later notice is another change, made elsewhere: it is checked.
    vi.advanceTimersByTime(2_000);
    fire(ACCESS_CHANGED_EVENT, { scope: 'roles' });
    await waitFor(() => expect(meCalls()).toBe(3));
  });

  it('loads again after the socket reconnects, but not on its first connect', async () => {
    vi.mocked(api.get).mockResolvedValue(reply(true));
    await renderLoaded();

    fire('connect');
    expect(meCalls()).toBe(1);

    fire('connect');
    await waitFor(() => expect(meCalls()).toBe(2));
  });

  it('loads again after a 403, once for several refusals together', async () => {
    vi.mocked(api.get).mockResolvedValue(reply(true));
    await renderLoaded();

    vi.mocked(api.get).mockResolvedValue(reply(false));
    act(() => {
      window.dispatchEvent(new Event(PERMISSION_DENIED_EVENT));
      window.dispatchEvent(new Event(PERMISSION_DENIED_EVENT));
      window.dispatchEvent(new Event(PERMISSION_DENIED_EVENT));
    });

    await waitFor(() => expect(screen.getByTestId('labs-delete')).toHaveTextContent('false'));
    expect(meCalls()).toBe(2);
  });

  it('stops listening once unmounted', () => {
    vi.mocked(api.get).mockResolvedValue(reply(true));
    render(
      <PermissionProvider>
        <Probe />
      </PermissionProvider>,
    ).unmount();
    expect(socketHandlers.get(ACCESS_CHANGED_EVENT)?.size ?? 0).toBe(0);
    expect(socketHandlers.get('connect')?.size ?? 0).toBe(0);
  });
});
