import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabAccountPage from '../pages/client/LabAccountPage';
import PatientDashboardPage from '../pages/patient/PatientDashboardPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

/** Holds every request until the test answers them, each with `reply(url)`. */
function holdRequests() {
  const pending: { url: string; resolve: (v: unknown) => void }[] = [];
  vi.mocked(api.get).mockImplementation(
    (url: string) => new Promise((resolve) => pending.push({ url, resolve })),
  );
  return {
    pending,
    answer: (reply: (url: string) => unknown) =>
      pending.splice(0).forEach((p) => p.resolve(reply(p.url))),
  };
}

const busyHost = (button: HTMLElement) => button.closest<HTMLElement>('.ui-busy-host')!;

describe('Lab portal account: Refresh shows the page skeleton until the account is back', () => {
  beforeEach(() => vi.clearAllMocks());

  const account = (username: string) => ({
    data: {
      id: 'acc-1',
      username,
      email: 'desk@example.test',
      status: 'ACTIVE',
      must_change_password: false,
      created_at: '2026-10-12T06:35:00.000Z',
      lab_id: 'lab-1',
      lab_name: 'city center lab',
    },
  });

  it('keeps the page and its header while loading, then shows the new account', async () => {
    vi.mocked(api.get).mockResolvedValue(account('portal_citycenterlab'));
    renderWithProviders(<LabAccountPage />);
    expect(await screen.findByText('PC')).toBeInTheDocument();

    const requests = holdRequests();
    const button = screen.getByRole('button', { name: 'Refresh' });
    const host = busyHost(button);
    expect(host).not.toHaveClass('is-busy');

    fireEvent.click(button);
    await waitFor(() => expect(host).toHaveClass('is-busy'));
    expect(host).toHaveAttribute('aria-busy', 'true');
    expect(
      screen.getByRole('progressbar', { name: 'Refreshing account details…' }),
    ).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(button.closest('header')).not.toBeNull();
    // The page stays on screen (as its skeleton), not the first-load spinner.
    expect(screen.queryByText('Loading account details…')).toBeNull();
    expect(screen.getByText('PC')).toBeInTheDocument();
    expect(requests.pending.map((p) => p.url)).toEqual(['lab-portal/account']);

    requests.answer(() => account('new_user'));
    await waitFor(() => expect(host).not.toHaveClass('is-busy'), { timeout: 3000 });
    expect(screen.getByText('NU')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(button).not.toBeDisabled();
  });
});

describe('Patient dashboard: Refresh shows the page skeleton until every source is back', () => {
  beforeEach(() => vi.clearAllMocks());

  const reply = (name: string) => (url: string) =>
    url === 'patient-portal/me'
      ? { data: { status: 'success', data: { name, patientCode: 'PAT000031' } } }
      : { data: { status: 'success', data: [] } };

  it('keeps the header while loading, then shows the new data', async () => {
    const first = holdRequests();
    renderWithProviders(<PatientDashboardPage />);
    await waitFor(() => expect(first.pending.length).toBeGreaterThan(0));
    first.answer(reply('Asha Kumar'));
    expect(await screen.findByText('Asha Kumar')).toBeInTheDocument();

    const requests = holdRequests();
    const button = screen.getByRole('button', { name: 'Refresh Dashboard' });
    const host = busyHost(button);
    expect(host).not.toHaveClass('is-busy');

    fireEvent.click(button);
    await waitFor(() => expect(host).toHaveClass('is-busy'));
    expect(host).toHaveAttribute('aria-busy', 'true');
    expect(
      screen.getByRole('progressbar', { name: 'Refreshing your dashboard…' }),
    ).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(button.closest('header')).not.toBeNull();
    await waitFor(() => expect(requests.pending.length).toBe(6));

    requests.answer(reply('Asha Devi'));
    await waitFor(() => expect(host).not.toHaveClass('is-busy'), { timeout: 3000 });
    expect(screen.getByText('Asha Devi')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(button).not.toBeDisabled();
  });
});
