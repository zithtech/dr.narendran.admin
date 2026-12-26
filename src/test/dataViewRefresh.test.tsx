import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Dashboard from '../pages/Dashboard';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

const hospital = (id: string, name: string) => ({
  id,
  name,
  hospital_code: `H-${id}`,
  phone: '9876543210',
  email: `${id}@example.com`,
  city: 'Chennai',
  status: 'ACTIVE',
  created_at: '2026-11-01T10:00:00.000Z',
  updated_at: '2026-11-01T10:00:00.000Z',
});

const page = (rows: ReturnType<typeof hospital>[]) => ({
  data: {
    data: rows,
    meta: {
      total: rows.length,
      overall: rows.length,
      facets: { status: { ACTIVE: rows.length }, contact: {}, added: {} },
    },
  },
});

/** The next list request, held until the test answers it. */
function holdNextRequest() {
  let answer!: (value: unknown) => void;
  vi.mocked(api.get).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );
  return (value: unknown) => answer(value);
}

// Every list page shares DataView, so the Hospitals list stands for all of them.
describe('List pages: Refresh shows the page skeleton and the heartbeat until the data is back', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(url === 'hospitals' ? page([hospital('1', 'Apollo Care')]) : { data: [] }),
    );
  });

  it('keeps the page loading until the new rows are shown', async () => {
    const { container } = renderWithProviders(<Dashboard />);
    expect((await screen.findAllByText('Apollo Care')).length).toBeGreaterThan(0);
    const host = container.querySelector('.ui-busy-host')!;
    expect(host).not.toHaveClass('is-busy');
    expect(container.querySelector('.ui-heartbeat')).not.toHaveClass('is-active');
    const calls = vi.mocked(api.get).mock.calls.length;

    const answer = holdNextRequest();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => expect(host).toHaveClass('is-busy'));
    expect(host).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('progressbar', { name: 'Refreshing hospitals…' })).toBeInTheDocument();
    expect(container.querySelector('.ui-heartbeat')).toHaveClass('is-active');
    // The page header (title and Refresh) stays readable; the button can't be pressed twice.
    const busy = screen.getByRole('button', { name: 'Refreshing hospitals' });
    expect(busy).toBeDisabled();
    expect(busy.closest('header')).not.toBeNull();
    fireEvent.click(busy);
    // The same single request as before.
    expect(vi.mocked(api.get).mock.calls.length).toBe(calls + 1);
    expect(vi.mocked(api.get).mock.calls.at(-1)?.[0]).toBe('hospitals');

    act(() => answer(page([hospital('1', 'Apollo Care'), hospital('2', 'Kauvery Hospital')])));

    expect((await screen.findAllByText('Kauvery Hospital')).length).toBeGreaterThan(0);
    await waitFor(() => expect(host).not.toHaveClass('is-busy'), { timeout: 3000 });
    expect(container.querySelector('.ui-heartbeat')).not.toHaveClass('is-active');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh' })).not.toBeDisabled();
  });
});
