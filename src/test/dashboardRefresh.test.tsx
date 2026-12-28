import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DashboardOverviewPage from '../pages/DashboardOverviewPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

const ADMIN_REQUESTS = [
  'hospitals',
  'branches',
  'doctors',
  'patients',
  'appointments',
  'orders',
  'medicines',
  'staff',
];
/** And the attendance card, which reloads with the page. */
const PAGE_REQUESTS = [...ADMIN_REQUESTS, 'attendance/today-status'];

/** Every list holds `count` rows, so each figure on the page reads `count`. */
const serveCounts = (count: number) =>
  vi.mocked(api.get).mockImplementation(() =>
    Promise.resolve({
      data: Array.from({ length: count }, (_, i) => ({ id: `r${i}`, name: `Row ${i}` })),
    }),
  );

/** Holds every dashboard request until the test answers them all at once. */
function holdRequests() {
  const pending: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
  vi.mocked(api.get).mockImplementation(
    () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  );
  return {
    pending,
    answer: (count: number) =>
      pending
        .splice(0)
        .forEach((p) =>
          p.resolve({ data: Array.from({ length: count }, (_, i) => ({ id: `n${i}` })) }),
        ),
    fail: () => pending.splice(0).forEach((p) => p.reject(new Error('Network Error'))),
  };
}

const busyCard = () => screen.queryByText(/(Refreshing|Loading) dashboard…/);
const doctorsFigure = () =>
  within(screen.getByText('Doctors').closest<HTMLElement>('.ui-dash-stat-card')!);

describe('Dashboard: the whole page shows its skeleton while loading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    serveCounts(3);
  });
  afterEach(() => localStorage.clear());

  const openDashboard = async () => {
    const view = renderWithProviders(<DashboardOverviewPage />);
    await waitFor(() => expect(busyCard()).toBeNull());
    expect(doctorsFigure().getByText('3')).toBeInTheDocument();
    return view;
  };

  it('shows the page loading state on the first load', async () => {
    const held = holdRequests();
    const { container } = renderWithProviders(<DashboardOverviewPage />);
    expect(await screen.findByText('Loading dashboard…')).toBeInTheDocument();
    expect(container.querySelector('.ui-busy-host')).toHaveAttribute('aria-busy', 'true');
    act(() => held.answer(2));
    await waitFor(() => expect(busyCard()).toBeNull());
  });

  it('keeps the whole page loading until every request is back, then shows the new data', async () => {
    const { container } = await openDashboard();
    const host = container.querySelector('.ui-busy-host')!;
    expect(host).toHaveAttribute('aria-busy', 'false');

    const held = holdRequests();
    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));

    // Page level: the whole dashboard turns into its skeleton (is-busy), with a
    // heartbeat line along the top; no message box, the words are for screen readers only.
    await waitFor(() => expect(host).toHaveClass('is-busy'));
    expect(host).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('progressbar', { name: 'Refreshing dashboard…' })).toBeInTheDocument();
    const heartbeat = container.querySelector('.ui-heartbeat')!;
    expect(heartbeat).toHaveClass('is-active');
    expect(heartbeat.querySelector('.ui-heartbeat-trace')).not.toBeNull();
    expect(screen.getByText('Refreshing dashboard…')).toHaveClass('sr-only');
    expect(container.querySelector('.ui-dash-busy-card')).toBeNull();
    // The layout stays: the same cards are on the page, only in skeleton form.
    expect(screen.getByText('Doctors').closest('.ui-dash-stat-card')).not.toBeNull();
    // The welcome header with Refresh stays readable.
    expect(screen.getByRole('button', { name: /Refreshing…/ }).closest('header')).not.toBeNull();
    const button = screen.getByRole('button', { name: /Refreshing…/ });
    expect(button).toBeDisabled();
    // The same eight API calls as before, and the attendance card reloads too.
    await waitFor(() => expect(held.pending).toHaveLength(PAGE_REQUESTS.length));
    const urls = vi
      .mocked(api.get)
      .mock.calls.slice(-PAGE_REQUESTS.length)
      .map(([u]) => u);
    expect([...urls].sort()).toEqual([...PAGE_REQUESTS].sort());
    // No "refreshed" message before the data is back.
    expect(screen.queryByText(/Dashboard updated/)).toBeNull();

    act(() => held.answer(7));

    await waitFor(() => expect(busyCard()).toBeNull(), { timeout: 3000 });
    expect(host).toHaveAttribute('aria-busy', 'false');
    expect(host).not.toHaveClass('is-busy');
    // The heartbeat folds away.
    expect(container.querySelector('.ui-heartbeat')).not.toHaveClass('is-active');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(doctorsFigure().getByText('7')).toBeInTheDocument();
    expect(await screen.findByText('Dashboard updated with the latest data')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Refresh$/ })).not.toBeDisabled();
  });

  it('says so when the refresh fails, and lets the user try again', async () => {
    await openDashboard();
    const held = holdRequests();
    fireEvent.click(screen.getByRole('button', { name: /^Refresh$/ }));
    await screen.findByText('Refreshing dashboard…');
    await waitFor(() => expect(held.pending).toHaveLength(PAGE_REQUESTS.length));

    act(() => held.fail());

    expect(
      await screen.findByText('Could not refresh the dashboard. Please try again.', undefined, {
        timeout: 3000,
      }),
    ).toBeInTheDocument();
    expect(busyCard()).toBeNull();
    expect(screen.getByRole('button', { name: /^Refresh$/ })).not.toBeDisabled();
  });
});

describe('Dashboard: the welcome header stays at the top while the page scrolls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    serveCounts(3);
  });
  afterEach(() => localStorage.clear());

  it('is sticky, and lifts with a deeper shadow only while scrolled', async () => {
    renderWithProviders(
      <main className="ui-main">
        <DashboardOverviewPage />
      </main>,
    );
    const header = (await screen.findByRole('heading', { level: 1 })).closest('header')!;
    const area = header.closest('main')!;
    expect(header).toHaveClass('ui-card-head-sticky');
    expect(header).not.toHaveClass('is-scrolled');

    area.scrollTop = 150;
    fireEvent.scroll(area);
    expect(header).toHaveClass('is-scrolled');

    area.scrollTop = 0;
    fireEvent.scroll(area);
    expect(header).not.toHaveClass('is-scrolled');
  });
});
