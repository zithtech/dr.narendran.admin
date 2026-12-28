import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ClientLogin from '../pages/ClientLogin';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import ResetPasswordPage from '../pages/ResetPasswordPage';
import api from '../utils/api';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  return {
    default: Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }),
  };
});

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname + location.search}</span>;
}

/** The public auth routes as App.tsx declares them. */
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>Admin login page</p>} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/client/login" element={<ClientLogin />} />
        <Route path="/client/forgot-password" element={<ForgotPasswordPage portal="client" />} />
        <Route path="/client/reset-password" element={<ResetPasswordPage portal="client" />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );
}

const STRONG = 'NewPass#2026';

async function fillAndSubmitNewPassword() {
  fireEvent.change(await screen.findByLabelText(/^New Password/i), { target: { value: STRONG } });
  fireEvent.change(screen.getByLabelText(/Confirm New Password/i), { target: { value: STRONG } });
  fireEvent.click(screen.getByRole('button', { name: /^Reset Password$/i }));
}

describe('Client Portal forgot / reset password', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('Forgot password on the Client Portal login opens the Client forgot page, not the Admin one', () => {
    renderAt('/client/login');
    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/client/forgot-password');
    expect(screen.getByText('Client Portal')).toBeInTheDocument();
  });

  it('requests the reset link from the Client Portal endpoint and goes back to the Client login', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: { message: 'If a Client Portal account exists…' },
    });
    renderAt('/client/forgot-password');

    fireEvent.change(screen.getByPlaceholderText('you@lab.com'), {
      target: { value: 'Lab@Example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('client-portals/auth/forgot-password', {
        email: 'lab@example.com',
      });
    });
    expect(api.post).not.toHaveBeenCalledWith('tenant/auth/forgot-password', expect.anything());
    fireEvent.click(await screen.findByRole('button', { name: /Back to Login/i }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/client\/login$/);
  });

  it('a Client reset link is checked and redeemed on the Client endpoints, then leads to the Client login', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { valid: true, email: 'lab@example.com' } });
    vi.mocked(api.post).mockResolvedValue({
      data: { message: 'Password has been reset successfully.' },
    });
    renderAt('/client/reset-password?token=client-token');

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('client-portals/auth/verify-reset-token', {
        params: { token: 'client-token' },
      });
    });
    await fillAndSubmitNewPassword();

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('client-portals/auth/reset-password', {
        token: 'client-token',
        password: STRONG,
      });
    });
    expect(await screen.findByText(/Password Reset Successful/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back to Login/i }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/client\/login$/);
  });

  it('an invalid Client link offers a new Client link, not an Admin one', async () => {
    vi.mocked(api.get).mockRejectedValue({
      response: {
        data: {
          valid: false,
          error: 'This password reset link is invalid, expired, or has already been used.',
        },
      },
    });
    renderAt('/client/reset-password?token=admin-token');

    expect(await screen.findByText(/Invalid or Expired Link/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Request New Reset Link/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/client/forgot-password');
  });

  it('the Admin reset page keeps using the Admin endpoints and Admin login', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { valid: true } });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    renderAt('/reset-password?token=admin-token');

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('tenant/auth/verify-reset-token', {
        params: { token: 'admin-token' },
      });
    });
    await fillAndSubmitNewPassword();
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('tenant/auth/reset-password', {
        token: 'admin-token',
        password: STRONG,
      });
    });
    fireEvent.click(await screen.findByRole('button', { name: /Back to Login/i }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/login$/);
  });
});
