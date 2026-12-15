import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SettingsPage from '../pages/SettingsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const state = vi.hoisted(() => ({ serverLogo: '' }));

vi.mock('../utils/api', () => ({
  default: {
    get: vi.fn().mockImplementation((url: string) => {
      if (url.includes('rbac/roles')) {
        return Promise.resolve({
          data: {
            name: 'SUPER_ADMIN',
            is_system_role: true,
            permissions: [
              { module_slug: 'SETTINGS', can_read: true, can_write: true, can_delete: true, can_manage: true },
            ],
          },
        });
      }
      return Promise.resolve({
        data: { firstName: 'Annaamalai', lastName: 'Cancer Center', logoUrl: state.serverLogo },
      });
    }),
    put: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockImplementation(() => {
      state.serverLogo = 'https://bucket.s3.ap-south-2.amazonaws.com/branding/logos/logo-1-new.png';
      return Promise.resolve({ data: { logoUrl: state.serverLogo } });
    }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

describe('SettingsPage logo persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('adminToken', 'test-token');
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    state.serverLogo = '';
    vi.mocked(api.post).mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('uploads the logo as soon as it is chosen and keeps the server URL', async () => {
    const { container } = renderWithProviders(<SettingsPage />);
    await screen.findByText(/Logo Upload/i);

    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    const file = new File(['png'], 'hospital.png', { type: 'image/png' });
    fireEvent.change(input!, { target: { files: [file] } });

    await waitFor(() => {
      expect(localStorage.getItem('adminLogoUrl')).toBe(state.serverLogo);
    });
    expect(api.post).toHaveBeenCalledWith('settings/logo', expect.any(FormData), expect.anything());
    expect(localStorage.getItem('adminOriginalLogoUrl')).toBe(state.serverLogo);
    await screen.findByText('Custom Logo Active');
  });

  it('shows the saved logo after a reload instead of the default', async () => {
    state.serverLogo = 'https://bucket.s3.ap-south-2.amazonaws.com/branding/logos/logo-2-crop.png';
    localStorage.setItem('adminOriginalLogoUrl', 'https://bucket.s3.ap-south-2.amazonaws.com/branding/logos/logo-1.png');
    localStorage.setItem('adminCroppedLogoUrl', state.serverLogo);

    renderWithProviders(<SettingsPage />);

    await screen.findByText('Custom Logo Active');
    expect(localStorage.getItem('adminLogoUrl')).toBe(state.serverLogo);
    expect(localStorage.getItem('adminLogoActiveVersion')).toBe('cropped');
  });

  it('drops unsaved browser-only logos that the server never stored', async () => {
    localStorage.setItem('adminLogoUrl', 'data:image/png;base64,AAAA');
    localStorage.setItem('adminOriginalLogoUrl', 'data:image/png;base64,AAAA');

    renderWithProviders(<SettingsPage />);

    expect((await screen.findAllByText('Default Brand Logo')).length).toBeGreaterThan(0);
    expect(localStorage.getItem('adminLogoUrl')).toBeNull();
    expect(localStorage.getItem('adminOriginalLogoUrl')).toBeNull();
  });
});
