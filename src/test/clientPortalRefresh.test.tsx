import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabDashboardPage from '../pages/client/LabDashboardPage';
import ClientDashboard from '../pages/ClientDashboard';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    useOutletContext: () => ({
      allowedSlugs: ['LABS', 'LAB_SERVICES'],
      isSystemRole: false,
      currentEmail: 'partner@example.com',
      currentRole: 'Client',
      refreshPermissions: vi.fn(),
    }),
  };
});

/** An answer that waits until the test lets it go, to see the page while it reloads. */
function held<T>(data: T) {
  let release: () => void = () => undefined;
  const promise = new Promise<{ data: T }>((resolve) => {
    release = () => resolve({ data });
  });
  return { promise, release: () => release() };
}

/** Clicks Refresh and checks the Web App's refresh: heartbeat, skeleton, header kept. */
async function expectWebAppRefresh(container: HTMLElement, url: string, data: unknown) {
  const refresh = await screen.findByRole('button', { name: 'Refresh' });
  await waitFor(() => expect(refresh).not.toBeDisabled());
  const page = container.querySelector('.ui-busy-host');
  expect(page).not.toBeNull();
  expect(page).not.toHaveClass('is-busy');

  const answer = held(data);
  vi.mocked(api.get).mockImplementation((u: string) =>
    u === url ? answer.promise : Promise.resolve({ data: [] }),
  );
  fireEvent.click(refresh);

  // While it reloads: the heartbeat loader, the page as its skeleton, the title readable.
  expect(
    await screen.findByRole('progressbar', { name: /Refreshing dashboard/ }),
  ).toBeInTheDocument();
  expect(page).toHaveClass('is-busy');
  expect(page).toHaveAttribute('aria-busy', 'true');
  expect(container.querySelector('.ui-busy-keep')).not.toBeNull();
  expect(api.get).toHaveBeenCalledWith(url);

  answer.release();
  await waitFor(() => expect(page).not.toHaveClass('is-busy'), { timeout: 3000 });
  expect(
    screen.queryByRole('progressbar', { name: /Refreshing dashboard/ }),
  ).not.toBeInTheDocument();
}

describe('Client Portal refresh, as in the Admin Web App', () => {
  beforeEach(() => vi.clearAllMocks());

  it('the lab dashboard refreshes under the heartbeat loader', async () => {
    const dashboard = { lab: { id: 'lab-1', name: 'Acme Diagnostics', status: 'ACTIVE' } };
    vi.mocked(api.get).mockResolvedValue({ data: dashboard });
    const { container } = renderWithProviders(<LabDashboardPage />);
    expect(await screen.findByText(/Welcome back, Acme Diagnostics/)).toBeInTheDocument();
    await expectWebAppRefresh(container, 'lab-portal/dashboard', dashboard);
  });

  it('the partner portal dashboard refreshes under the heartbeat loader', async () => {
    localStorage.setItem('clientPortalUser', 'partner@example.com');
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    const { container } = renderWithProviders(<ClientDashboard />);
    expect(await screen.findByText('partner@example.com')).toBeInTheDocument();
    await expectWebAppRefresh(container, 'labs', []);
  });
});
