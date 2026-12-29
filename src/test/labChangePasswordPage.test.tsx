import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LabChangePasswordPage from '../pages/client/LabChangePasswordPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  return { default: fn };
});

describe('client LabChangePasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem(
      'labClientUser',
      JSON.stringify({ username: 'Asha Lab', email: 'desk@example.test' }),
    );
    localStorage.setItem('labClientLab', JSON.stringify({ name: 'City Diagnostics' }));
    localStorage.setItem('labClientToken', 'old-session');
    vi.mocked(api.post).mockResolvedValue({ data: { token: 'new-session' } });
  });
  afterEach(() => localStorage.clear());

  it('shows the account summary card like My Account', () => {
    renderWithProviders(<LabChangePasswordPage />);
    expect(screen.getByRole('heading', { name: 'Asha Lab' })).toBeTruthy();
    expect(screen.getByText('desk@example.test')).toBeTruthy();
    expect(screen.getByText('City Diagnostics')).toBeTruthy();
    expect(screen.getByText('After You Save')).toBeTruthy();
  });

  // BUG-0322: the header stays at the top while the page scrolls.
  it('keeps its header at the top while the page scrolls', async () => {
    renderWithProviders(
      <main className="ui-main">
        <LabChangePasswordPage />
      </main>,
    );
    const header = screen.getByRole('heading', { name: 'Change Password' }).closest('header')!;
    const area = header.closest('main')!;
    expect(header).toHaveClass('ui-page-head-sticky');
    expect(header).not.toHaveClass('is-scrolled');

    area.scrollTop = 120;
    fireEvent.scroll(area);
    await waitFor(() => expect(header).toHaveClass('is-scrolled'));
  });

  it('blocks a mismatched confirmation and saves a valid change', async () => {
    renderWithProviders(<LabChangePasswordPage />);
    fireEvent.change(screen.getByLabelText(/Current Password/), { target: { value: 'old123' } });
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'abc12345' } });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/), {
      target: { value: 'abc1234x' },
    });
    expect(screen.getByText('Passwords do not match')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Save New Password/ }));
    expect(await screen.findAllByText('New password and confirmation do not match.')).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Confirm New Password/), {
      target: { value: 'abc12345' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save New Password/ }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('lab-portal/auth/change-password', {
        currentPassword: 'old123',
        newPassword: 'abc12345',
      }),
    );
    // The old session ends with the old password: this one goes on with the new token.
    await waitFor(() => expect(localStorage.getItem('labClientToken')).toBe('new-session'));
  });
});
