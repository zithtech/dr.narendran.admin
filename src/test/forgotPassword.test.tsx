import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Login from '../pages/Login';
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

describe('Login & Forgot Password Feature', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renders Login page with username, password, sign in button, and Forgot password option', () => {
    renderWithProviders(<Login />);

    expect(screen.getByText('Hospital Management System')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/name@example\.com|you@hospital\.com/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/atleast 8 characters|Enter your password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Log in$/i })).toBeInTheDocument();

    // Check Forgot password option is clearly present on Login page
    const forgotBtn = screen.getByRole('button', { name: /Forgot password\?/i });
    expect(forgotBtn).toBeInTheDocument();
  });

  it('clicking Forgot password switches to the Reset Password view with an identifier field only', async () => {
    renderWithProviders(<Login />);

    const usernameInput = screen.getByPlaceholderText(/name@example\.com|you@hospital\.com/i);
    fireEvent.change(usernameInput, { target: { value: 'admin' } });

    const forgotBtn = screen.getByRole('button', { name: /Forgot password\?/i });
    fireEvent.click(forgotBtn);

    expect(screen.getByRole('heading', { name: /Reset Password/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Reset Link/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Back to Sign in/i })).toBeInTheDocument();

    // A password is only ever set from the emailed link (ResetPasswordPage),
    // so this view must not offer new-password fields.
    expect(screen.queryByPlaceholderText('At least 6 characters')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Re-enter your new password')).not.toBeInTheDocument();

    // Pre-fills identifier from login form
    const identifierInput = screen.getByPlaceholderText(/e\.g\. admin or you@hospital\.com/i);
    expect(identifierInput).toHaveValue('admin');
  });

  it('sends a reset link via forgot-password and never resets by identifier', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: { message: 'If an account exists, a password reset link has been sent.' },
    });

    renderWithProviders(<Login defaultForgot={true} />);

    const identifierInput = screen.getByPlaceholderText(/e\.g\. admin or you@hospital\.com/i);
    fireEvent.change(identifierInput, { target: { value: 'admin@hospital.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('tenant/auth/forgot-password', {
        identifier: 'admin@hospital.com',
      });
      expect(screen.getByText(/password reset link has been sent/i)).toBeInTheDocument();
    });
    expect(api.post).not.toHaveBeenCalledWith('tenant/auth/reset-password', expect.anything());

    // After the link is requested, the view offers a way back to sign in.
    fireEvent.click(screen.getByRole('button', { name: /Back to Sign in/i }));
    expect(screen.getByRole('heading', { name: /^Log in\.$/i })).toBeInTheDocument();
  });

  it('asks for an identifier before requesting a link', async () => {
    renderWithProviders(<Login defaultForgot={true} />);

    const form = screen.getByRole('button', { name: /Send Reset Link/i }).closest('form');
    if (form) fireEvent.submit(form);

    expect(await screen.findByText(/Please enter your username, email, or mobile number/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('clicking Back to Sign in returns back to the standard login form', async () => {
    renderWithProviders(<Login defaultForgot={true} />);

    expect(screen.getByRole('heading', { name: /Reset Password/i })).toBeInTheDocument();

    const backBtn = screen.getByRole('button', { name: /Back to Sign in/i });
    fireEvent.click(backBtn);

    expect(screen.getByRole('heading', { name: /^Log in\.$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Forgot password\?/i })).toBeInTheDocument();
  });
});
