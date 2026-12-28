import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CLIENT_PORTAL_LAST_LAB_KEY } from '../hooks/useClientPortalLogo';
import { clearPublicBrandingCache } from '../hooks/usePublicBranding';
import ClientLogin from '../pages/ClientLogin';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import Login from '../pages/Login';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  return {
    default: Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }),
  };
});

const SIGNED = 'https://s3.example.com/branding/logos/logo-1.png?X-Amz-Signature=abc';
const SAVED = 'https://s3.example.com/bucket/branding/logos/logo-1.png';
const LAB_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_SIGNED = `https://s3.example.com/branding/client-portal-logos/${LAB_ID}/logo-2.png?X-Amz-Signature=def`;

function serve(routes: Record<string, unknown>) {
  vi.mocked(api.get).mockImplementation((url: string) =>
    url in routes
      ? Promise.resolve({ data: routes[url] })
      : Promise.reject(new Error(`unexpected ${url}`)),
  );
}

function brandingResponse(data: Record<string, string>) {
  vi.mocked(api.get).mockImplementation((url: string) =>
    url === 'settings/public-branding'
      ? Promise.resolve({ data })
      : Promise.reject(new Error(`unexpected ${url}`)),
  );
}

const customLogo = () => screen.findByTestId('brand-logo-custom');

describe('Custom logo on the login pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    clearPublicBrandingCache();
  });

  it('Admin Login shows the uploaded logo from the settings, and keeps the saved URL', async () => {
    brandingResponse({ logoUrl: SAVED, logoDisplayUrl: SIGNED, firstName: 'Annaamalai' });
    renderWithProviders(<Login />);

    expect(await customLogo()).toHaveAttribute('src', SIGNED);
    expect(api.get).toHaveBeenCalledWith('settings/public-branding');
    // The short-lived display link is never cached; the saved URL is, as before.
    await waitFor(() => expect(localStorage.getItem('adminLogoUrl')).toBe(SAVED));
  });

  it('Admin Login shows the default logo when none is uploaded, without a broken image first', async () => {
    let answer: (value: { data: Record<string, string> }) => void = () => undefined;
    vi.mocked(api.get).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    renderWithProviders(<Login />);

    // While the branding loads, nothing is shown (no default flashing first).
    expect(screen.getByTestId('brand-logo-loading')).toBeInTheDocument();
    answer({ data: { logoUrl: '', logoDisplayUrl: '' } });

    await waitFor(() => expect(screen.queryByTestId('brand-logo-loading')).not.toBeInTheDocument());
    expect(screen.queryByTestId('brand-logo-custom')).not.toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /Logo$/ })[0]).toHaveAttribute(
      'src',
      expect.stringContaining('brand-logo'),
    );
  });

  it('falls back to the default logo when the uploaded one cannot be loaded', async () => {
    brandingResponse({ logoUrl: SAVED, logoDisplayUrl: SIGNED });
    renderWithProviders(<Login />);

    fireEvent.error(await customLogo());
    await waitFor(() => expect(screen.queryByTestId('brand-logo-custom')).not.toBeInTheDocument());
    expect(screen.getAllByRole('img', { name: /Logo$/ })[0]).toHaveAttribute(
      'src',
      expect.stringContaining('brand-logo'),
    );
  });

  it('falls back to the default logo when the settings cannot be reached', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('offline'));
    renderWithProviders(<Login />);

    await waitFor(() => expect(screen.queryByTestId('brand-logo-loading')).not.toBeInTheDocument());
    expect(screen.queryByTestId('brand-logo-custom')).not.toBeInTheDocument();
  });

  it('Client Portal login shows the logo of the lab last signed in here', async () => {
    localStorage.setItem(CLIENT_PORTAL_LAST_LAB_KEY, LAB_ID);
    serve({
      'settings/public-branding': { logoUrl: SAVED, logoDisplayUrl: SIGNED },
      [`lab-portal/branding/${LAB_ID}`]: { logoDisplayUrl: CLIENT_SIGNED },
    });
    renderWithProviders(<ClientLogin />);
    expect(await customLogo()).toHaveAttribute('src', CLIENT_SIGNED);
  });

  it('Client Portal login keeps the flask tile, never the admin logo, when no lab logo is known', async () => {
    serve({ 'settings/public-branding': { logoUrl: SAVED, logoDisplayUrl: SIGNED } });
    renderWithProviders(<ClientLogin />);
    await waitFor(() => expect(screen.queryByTestId('brand-logo-loading')).not.toBeInTheDocument());
    expect(screen.queryByTestId('brand-logo-custom')).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith(expect.stringContaining('lab-portal'));
  });

  it('the signed-out Client Portal pages never use the session, even a stale one', async () => {
    localStorage.setItem('labClientToken', 'stale-token');
    localStorage.setItem(CLIENT_PORTAL_LAST_LAB_KEY, LAB_ID);
    serve({
      'settings/public-branding': {},
      [`lab-portal/branding/${LAB_ID}`]: { logoDisplayUrl: CLIENT_SIGNED },
    });
    renderWithProviders(<ForgotPasswordPage portal="client" />);
    expect(await customLogo()).toHaveAttribute('src', CLIENT_SIGNED);
    expect(api.get).not.toHaveBeenCalledWith('lab-portal/settings/logo');
  });

  it('the Admin and Client forgot password pages each show their own logo', async () => {
    localStorage.setItem(CLIENT_PORTAL_LAST_LAB_KEY, LAB_ID);
    serve({
      'settings/public-branding': { logoUrl: SAVED, logoDisplayUrl: SIGNED },
      [`lab-portal/branding/${LAB_ID}`]: { logoDisplayUrl: CLIENT_SIGNED },
    });
    const { unmount } = renderWithProviders(<ForgotPasswordPage />);
    expect(await customLogo()).toHaveAttribute('src', SIGNED);
    expect(api.get).not.toHaveBeenCalledWith(expect.stringContaining('lab-portal'));
    unmount();

    renderWithProviders(<ForgotPasswordPage portal="client" />);
    expect(await customLogo()).toHaveAttribute('src', CLIENT_SIGNED);
  });

  it('a lab sign-in is remembered for the next visit to the login page', async () => {
    serve({ 'settings/public-branding': {} });
    vi.mocked(api.post).mockResolvedValue({
      data: {
        token: 'lab-token',
        user: { username: 'lab' },
        lab: { id: LAB_ID, name: 'City Lab' },
      },
    });
    renderWithProviders(<ClientLogin />);
    fireEvent.change(screen.getByLabelText('Enter your email address'), {
      target: { value: 'lab@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Enter your password'), {
      target: { value: 'secret-pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    await waitFor(() => expect(localStorage.getItem(CLIENT_PORTAL_LAST_LAB_KEY)).toBe(LAB_ID));
  });
});
