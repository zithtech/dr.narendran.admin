import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabAccountPage from '../pages/client/LabAccountPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn() });
  return { default: fn };
});

const account = {
  id: 'acc-1',
  username: 'portal_citycenterlab',
  email: 'desk@example.test',
  status: 'ACTIVE',
  must_change_password: false,
  last_login_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  created_at: '2026-10-12T06:35:00.000Z',
  lab_id: '9b91507b-c13b-427b-9814-8fa1402a0239',
  lab_name: 'city center lab',
  lab_phone: '09361050733',
};

describe('client LabAccountPage overview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: account });
  });

  it('shows the account like the top bar, with readable status and times', async () => {
    renderWithProviders(<LabAccountPage />);
    expect(await screen.findByText('PC')).toBeTruthy(); // same initials as the top bar
    expect(api.get).toHaveBeenCalledWith('lab-portal/account');
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.queryByText('ACTIVE')).toBeNull();
    expect(screen.getByText('Member since Oct 2026')).toBeTruthy();
    expect(screen.getByText('Personal password set')).toBeTruthy();
    expect(screen.getAllByText(/hours? ago/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Copy facility ID/i })).toBeTruthy();
    expect(screen.getByText('Protected')).toBeTruthy();
  });

  it('offers to change a temporary password from the overview', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { ...account, must_change_password: true } });
    renderWithProviders(<LabAccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Temporary · change now/ }));
    expect(await screen.findByText('Change Account Password')).toBeTruthy();
  });

  it('keeps the header plain at the top and gives it the card look only while scrolled', async () => {
    renderWithProviders(
      <main className="ui-main">
        <LabAccountPage />
      </main>,
    );
    const header = (
      await screen.findByRole('heading', { name: 'My Client Portal Account' })
    ).closest('header')!;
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
