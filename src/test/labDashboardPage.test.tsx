import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabDashboardPage from '../pages/client/LabDashboardPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

const dashboard = {
  lab: {
    id: 'lab-1',
    name: 'Acme Diagnostics',
    phone: '9876543210',
    email: 'lab@example.com',
    city: 'Chennai',
    status: 'ACTIVE',
    start_time: '08:00',
    end_time: '20:00',
    contact_visibility: true,
  },
  profileCompletion: 75,
  checklist: [
    { label: 'Contact details', completed: true },
    { label: 'Address', completed: true },
    { label: 'Working hours', completed: false },
  ],
  totalServices: 12,
  recentServices: [
    {
      id: 's1',
      name: 'Complete Blood Count',
      price: 450,
      status: 'ACTIVE',
      created_at: '2026-11-01T10:00:00Z',
    },
    {
      id: 's2',
      name: 'Lipid Profile',
      price: 0,
      status: 'INACTIVE',
      created_at: '2026-11-02T10:00:00Z',
    },
  ],
};

describe('Lab dashboard page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: dashboard });
  });

  it('loads lab-portal/dashboard and shows six stat cards in the Web App StatStrip', async () => {
    renderWithProviders(<LabDashboardPage />);

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('lab-portal/dashboard'));
    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count')).toBeInTheDocument();
    });

    const strip = screen.getByRole('list', { name: 'Lab summary' });
    const cards = within(strip).getAllByRole('listitem');
    expect(cards).toHaveLength(6);

    expect(within(strip).getByText('12')).toBeInTheDocument();
    expect(within(strip).getByText('75%')).toBeInTheDocument();
    expect(within(strip).getByText('2 / 3')).toBeInTheDocument();
    expect(within(strip).getByText('12 h / day')).toBeInTheDocument();
    expect(within(strip).getByText('Public')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Welcome back, Acme Diagnostics' }),
    ).toBeInTheDocument();
  });

  it('keeps the header plain at the top and gives it the card look only while scrolled', async () => {
    renderWithProviders(
      <main className="ui-main">
        <LabDashboardPage />
      </main>,
    );
    const header = (await screen.findByRole('heading', { level: 1 })).closest('header')!;
    const area = header.closest('main')!;
    expect(header).toHaveClass('ui-page-head-sticky');
    expect(header).not.toHaveClass('is-scrolled');

    area.scrollTop = 120;
    fireEvent.scroll(area);
    expect(header).toHaveClass('is-scrolled');

    area.scrollTop = 0;
    fireEvent.scroll(area);
    expect(header).not.toHaveClass('is-scrolled');
  });
});
