import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ClientPortalLogoPanel,
  type LabLogo,
  NO_LAB_LOGO,
} from '../components/client/ClientPortalLogoPanel';
import LabClientLayout from '../components/LabClientLayout';
import { LAB_CLIENT_NAV_CATEGORIES } from '../components/navigation/navigationConfig';
import { CLIENT_PORTAL_LOGO_CHANGED } from '../hooks/useClientPortalLogo';
import { clearPublicBrandingCache } from '../hooks/usePublicBranding';
import LabSettingsPage from '../pages/client/LabSettingsPage';
import SettingsPage from '../pages/SettingsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({ canUpdate: () => true, canDelete: () => true, canManage: () => true }),
}));

const ADMIN_SAVED = 'https://s3.example.com/bucket/branding/logos/admin.png';
const ADMIN_SIGNED = 'https://s3.example.com/branding/logos/admin.png?X-Amz-Signature=a';
const LAB_SAVED = 'https://s3.example.com/bucket/branding/client-portal-logos/lab-1/logo.png';
const LAB_SIGNED =
  'https://s3.example.com/branding/client-portal-logos/lab-1/logo.png?X-Amz-Signature=c';

const LAB_CROPPED =
  'https://s3.example.com/bucket/branding/client-portal-logos/lab-1/cropped-logo.png';
const LAB_CROPPED_SIGNED =
  'https://s3.example.com/branding/client-portal-logos/lab-1/cropped-logo.png?X-Amz-Signature=d';

/** The server's answer for a lab with an original (and maybe a cropped) logo. */
function labLogo(active: 'original' | 'cropped' = 'original', withCropped = false): LabLogo {
  const cropped = withCropped
    ? { url: LAB_CROPPED, displayUrl: LAB_CROPPED_SIGNED }
    : { url: '', displayUrl: '' };
  const isCropped = active === 'cropped' && withCropped;
  return {
    logoUrl: isCropped ? LAB_CROPPED : LAB_SAVED,
    logoDisplayUrl: isCropped ? LAB_CROPPED_SIGNED : LAB_SIGNED,
    activeVersion: isCropped ? 'cropped' : 'original',
    original: { url: LAB_SAVED, displayUrl: LAB_SIGNED },
    cropped,
  };
}

function serve(routes: Record<string, unknown>) {
  vi.mocked(api.get).mockImplementation((url: string) =>
    url in routes
      ? Promise.resolve({ data: routes[url] })
      : Promise.reject(new Error(`unexpected ${url}`)),
  );
}

function renderLabPortal(path = '/client/dashboard') {
  return renderWithProviders(
    <Routes>
      <Route path="/client" element={<LabClientLayout />}>
        <Route path="dashboard" element={<p>Dashboard page</p>} />
        <Route path="settings" element={<LabSettingsPage />} />
      </Route>
    </Routes>,
    { initialEntries: [path] },
  );
}

const sidebarLogo = async () =>
  within(await screen.findByRole('complementary', { name: 'Main sidebar navigation' })).getByRole(
    'img',
    { name: 'Hospital Logo' },
  );

describe('Client Portal logo: its own, set inside the Client Portal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPublicBrandingCache();
    localStorage.setItem('labClientToken', 'lab-token');
    // The Admin App logo, as the admin pages leave it in this browser.
    localStorage.setItem('adminLogoUrl', ADMIN_SAVED);
  });
  afterEach(() => localStorage.clear());

  it('Administration in the Client Portal has a Settings page', () => {
    const administration = LAB_CLIENT_NAV_CATEGORIES.find((c) => c.key === 'administration');
    expect(administration?.modules.map((m) => [m.name, m.path])).toContainEqual([
      'Settings',
      '/client/settings',
    ]);
  });

  it('the lab portal sidebar shows the lab’s logo, not the Admin App logo', async () => {
    serve({
      'settings/public-branding': { logoUrl: ADMIN_SAVED, logoDisplayUrl: ADMIN_SIGNED },
      'lab-portal/settings/logo': labLogo(),
    });
    renderLabPortal();
    await waitFor(async () => expect(await sidebarLogo()).toHaveAttribute('src', LAB_SIGNED));
  });

  it('without a lab logo, the sidebar shows the default logo, not the Admin App one', async () => {
    serve({
      'settings/public-branding': { logoUrl: ADMIN_SAVED, logoDisplayUrl: ADMIN_SIGNED },
      'lab-portal/settings/logo': NO_LAB_LOGO,
    });
    renderLabPortal();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('lab-portal/settings/logo'));
    const logo = await sidebarLogo();
    expect(logo.getAttribute('src')).toContain('brand-logo');
    expect(logo.getAttribute('src')).not.toContain('admin.png');
  });

  it('a logo uploaded on the Settings page shows in the sidebar straight away', async () => {
    serve({
      'settings/public-branding': {},
      'lab-portal/settings/logo': NO_LAB_LOGO,
    });
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(api.post).mockImplementation(() => {
      serve({
        'settings/public-branding': {},
        'lab-portal/settings/logo': labLogo(),
      });
      return Promise.resolve({ data: labLogo() });
    });
    renderLabPortal('/client/settings');

    fireEvent.change(await screen.findByTestId('client-portal-logo-input'), {
      target: { files: [new File([new Uint8Array([137, 80])], 'lab.png', { type: 'image/png' })] },
    });
    await waitFor(async () => expect(await sidebarLogo()).toHaveAttribute('src', LAB_SIGNED));
    expect(vi.mocked(api.post).mock.calls[0]?.[0]).toBe('lab-portal/settings/logo');
  });

  it('the Admin App Settings page has no Client Portal logo', async () => {
    serve({ settings: { firstName: 'City', lastName: 'Hospital', logoUrl: '' } });
    renderWithProviders(<SettingsPage />);
    expect(await screen.findByText('Brand logo')).toBeInTheDocument();
    expect(screen.queryByText(/Client Portal logo/i)).not.toBeInTheDocument();
  });
});

describe('Client Portal Settings page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: null });
  });

  it('keeps its header at the top while the page scrolls', () => {
    renderWithProviders(
      <main className="ui-main">
        <LabSettingsPage />
      </main>,
    );
    const header = screen.getByRole('heading', { level: 1, name: 'Settings' }).closest('header')!;
    const area = header.closest('main')!;
    expect(header).toHaveClass('ui-page-head-sticky');
    expect(header).not.toHaveClass('is-scrolled');

    area.scrollTop = 120;
    fireEvent.scroll(area);
    return waitFor(() => expect(header).toHaveClass('is-scrolled'));
  });
});

describe('Client Portal Settings: logo upload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
  });

  const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'lab.png', { type: 'image/png' });

  it('uploads to the lab’s own endpoint and tells the open portal', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: labLogo(),
    });
    const onLogoChange = vi.fn();
    const changed = vi.fn();
    window.addEventListener(CLIENT_PORTAL_LOGO_CHANGED, changed);
    renderWithProviders(<ClientPortalLogoPanel logo={NO_LAB_LOGO} onLogoChange={onLogoChange} />);

    fireEvent.change(screen.getByTestId('client-portal-logo-input'), {
      target: { files: [png()] },
    });

    await waitFor(() => expect(onLogoChange).toHaveBeenCalledWith(labLogo()));
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.post).mock.calls[0]?.[0]).toBe('lab-portal/settings/logo');
    expect(changed).toHaveBeenCalled();
    window.removeEventListener(CLIENT_PORTAL_LOGO_CHANGED, changed);
  });

  it('Revert resets only the lab’s logo', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: NO_LAB_LOGO });
    const onLogoChange = vi.fn();
    renderWithProviders(<ClientPortalLogoPanel logo={labLogo()} onLogoChange={onLogoChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Revert' }));
    await waitFor(() => expect(onLogoChange).toHaveBeenCalledWith(NO_LAB_LOGO));
    expect(api.delete).toHaveBeenCalledWith('lab-portal/settings/logo');
  });

  it('crops a local copy of the saved logo, read through the session', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: new Blob(['png']) });
    renderWithProviders(<ClientPortalLogoPanel logo={labLogo()} onLogoChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Crop & Adjust Logo/ }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('lab-portal/settings/logo/file', {
        params: { version: 'original' },
        responseType: 'blob',
      }),
    );
  });

  it('shows the default logo when none is set', () => {
    renderWithProviders(<ClientPortalLogoPanel logo={NO_LAB_LOGO} onLogoChange={vi.fn()} />);
    expect(screen.getAllByText('Default Brand Logo').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Revert' })).not.toBeInTheDocument();
    // No versions to choose between yet.
    expect(screen.queryByText('Logo versions & crop options')).not.toBeInTheDocument();
  });

  it('rejects a file that is not an image', async () => {
    renderWithProviders(<ClientPortalLogoPanel logo={NO_LAB_LOGO} onLogoChange={vi.fn()} />);
    fireEvent.change(screen.getByTestId('client-portal-logo-input'), {
      target: { files: [new File(['x'], 'logo.svg', { type: 'image/svg+xml' })] },
    });
    expect(await screen.findByText(/valid image file/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('Client Portal Settings: Active / Inactive logo versions, as in the Admin App', () => {
  beforeEach(() => vi.clearAllMocks());

  const card = (version: 'original' | 'cropped') =>
    within(screen.getByTestId(`logo-version-${version}`));

  it('shows which version is active, and switches to the other one', async () => {
    vi.mocked(api.put).mockResolvedValue({ data: labLogo('original', true) });
    const onLogoChange = vi.fn();
    renderWithProviders(
      <ClientPortalLogoPanel logo={labLogo('cropped', true)} onLogoChange={onLogoChange} />,
    );

    expect(card('cropped').getByText('Active')).toBeInTheDocument();
    expect(card('original').getByText('Inactive')).toBeInTheDocument();

    fireEvent.click(card('original').getByRole('button', { name: /Set as Active/ }));
    await waitFor(() => expect(onLogoChange).toHaveBeenCalledWith(labLogo('original', true)));
    expect(api.put).toHaveBeenCalledWith('lab-portal/settings/logo/active', {
      version: 'original',
    });
  });

  it('activates the cropped version', async () => {
    vi.mocked(api.put).mockResolvedValue({ data: labLogo('cropped', true) });
    renderWithProviders(
      <ClientPortalLogoPanel logo={labLogo('original', true)} onLogoChange={vi.fn()} />,
    );
    expect(card('original').getByText('Active')).toBeInTheDocument();
    expect(card('cropped').getByText('Inactive')).toBeInTheDocument();
    fireEvent.click(card('cropped').getByRole('button', { name: /Set as Active/ }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('lab-portal/settings/logo/active', {
        version: 'cropped',
      }),
    );
  });

  it('deleting the cropped version goes back to the original', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: labLogo() });
    const onLogoChange = vi.fn();
    renderWithProviders(
      <ClientPortalLogoPanel logo={labLogo('cropped', true)} onLogoChange={onLogoChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete cropped version' }));
    await waitFor(() => expect(onLogoChange).toHaveBeenCalledWith(labLogo()));
    expect(api.delete).toHaveBeenCalledWith('lab-portal/settings/logo/cropped');
  });

  it('without a cropped version, offers to make one', () => {
    renderWithProviders(<ClientPortalLogoPanel logo={labLogo()} onLogoChange={vi.fn()} />);
    expect(screen.getByText('No Cropped Version Yet')).toBeInTheDocument();
    expect(card('original').getByText('Active')).toBeInTheDocument();
  });
});
