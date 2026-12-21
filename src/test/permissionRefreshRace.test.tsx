import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionProvider, usePermission } from '../context/PermissionContext';
import api from '../utils/api';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  return { default: fn };
});

function Probe() {
  const { canView, canDelete } = usePermission();
  return (
    <div>
      <span data-testid="labs-view">{String(canView('LABS'))}</span>
      <span data-testid="labs-delete">{String(canDelete('LABS'))}</span>
    </div>
  );
}

/** A reply the test sends when it chooses, to put responses out of order. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const reply = (permissions: Record<string, unknown>[]) => ({
  data: { data: { fullAccess: false, permissions } },
});
const OLD = [{ module_slug: 'LABS', can_read: true, can_delete: true }];
const NEW = [{ module_slug: 'LABS', can_read: true, can_delete: false }];

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  localStorage.clear();
});

describe('permission refresh ordering', () => {
  it('never lets a slow, older reply overwrite newer permissions or the cache', async () => {
    localStorage.setItem('adminRole', 'Lab Manager');
    const first = deferred<ReturnType<typeof reply>>();
    let meCalls = 0;
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.startsWith('rbac/roles/'))
        return Promise.resolve({ data: { name: 'Lab Manager', permissions: [] } });
      if (url.includes('rbac/portal-modules/me')) {
        meCalls += 1;
        // The first check is slow; the re-check after the role change answers at once.
        return meCalls === 1 ? first.promise : Promise.resolve(reply(NEW));
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <PermissionProvider>
        <Probe />
      </PermissionProvider>,
    );

    // An admin removes Delete from the role while the first check is still running.
    act(() => {
      window.dispatchEvent(new Event('rbac-roles-changed'));
    });
    await waitFor(() => expect(screen.getByTestId('labs-delete')).toHaveTextContent('false'));

    // The older reply, granting Delete, arrives last: it must change nothing.
    await act(async () => {
      first.resolve(reply(OLD));
      await first.promise;
    });
    expect(screen.getByTestId('labs-view')).toHaveTextContent('true');
    expect(screen.getByTestId('labs-delete')).toHaveTextContent('false');
    expect(JSON.parse(localStorage.getItem('adminCachedPermissions') ?? '{}')).toMatchObject({
      LABS: { can_delete: false },
    });
  });

  it('drops a reply for an account that has since signed out', async () => {
    localStorage.setItem('adminRole', 'Lab Manager');
    const slow = deferred<ReturnType<typeof reply>>();
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.startsWith('rbac/roles/'))
        return Promise.resolve({ data: { name: 'Lab Manager', permissions: [] } });
      if (url.includes('rbac/portal-modules/me')) return slow.promise;
      return Promise.resolve({ data: [] });
    });

    render(
      <PermissionProvider>
        <Probe />
      </PermissionProvider>,
    );

    act(() => {
      localStorage.removeItem('adminRole');
      window.dispatchEvent(new Event('admin-auth-changed'));
    });
    await act(async () => {
      slow.resolve(reply(OLD));
      await slow.promise;
    });
    expect(screen.getByTestId('labs-view')).toHaveTextContent('false');
    expect(localStorage.getItem('adminCachedPermissions')).toBeNull();
  });
});
