import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { type InternalAxiosRequestConfig } from 'axios';

import api from '../utils/api';

describe('Client Portal API token isolation & session retention', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  function setPathname(pathname: string) {
    Object.defineProperty(window, 'location', {
      value: {
        ...window.location,
        pathname,
        origin: 'http://localhost:5173',
        hostname: 'localhost',
        assign: vi.fn(),
      },
      writable: true,
      configurable: true,
    });
  }

  it('sends strictly labClientToken on /client/* and lab-portal/* requests even when adminToken exists', async () => {
    localStorage.setItem('adminToken', 'admin-jwt-token');
    localStorage.setItem('clientPortalToken', 'partner-jwt-token');
    localStorage.setItem('labClientToken', 'lab-jwt-token');
    setPathname('/client/change-password');

    const adapterSpy = vi.fn(async (config) => ({
      data: { ok: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    api.defaults.adapter = adapterSpy;

    await api.post('lab-portal/auth/change-password', { newPassword: 'Password123' });

    expect(adapterSpy).toHaveBeenCalledTimes(1);
    const sentConfig = adapterSpy.mock.calls[0]?.[0];
    const authHeader = sentConfig?.headers?.get?.('Authorization') ?? sentConfig?.headers?.Authorization;
    expect(authHeader).toBe('Bearer lab-jwt-token');
  });

  it('sends strictly adminToken on /client-portals and /labs admin routes', async () => {
    localStorage.setItem('adminToken', 'admin-jwt-token');
    localStorage.setItem('clientPortalToken', 'partner-jwt-token');
    localStorage.setItem('labClientToken', 'lab-jwt-token');
    setPathname('/client-portals');

    const adapterSpy = vi.fn(async (config) => ({
      data: [],
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    api.defaults.adapter = adapterSpy;

    await api.get('client-portals');

    expect(adapterSpy).toHaveBeenCalledTimes(1);
    const sentConfig = adapterSpy.mock.calls[0]?.[0];
    const authHeader = sentConfig?.headers?.get?.('Authorization') ?? sentConfig?.headers?.Authorization;
    expect(authHeader).toBe('Bearer admin-jwt-token');
  });

  it.each([
    ['admin', 'adminToken', '/dashboard', 'patients', '/login'],
    ['partner', 'clientPortalToken', '/portal', 'labs', '/client/login'],
    ['lab', 'labClientToken', '/client/dashboard', 'lab-portal/me', '/client/login'],
  ])('a late 401 of an earlier %s login does not sign out the current one', async (_who, key, path, url, login) => {
    setPathname(path);
    const assignMock = window.location.assign as ReturnType<typeof vi.fn>;
    const refuse = (config: InternalAxiosRequestConfig) =>
      new axios.AxiosError('Unauthorized', '401', config, {}, {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: { error: 'Your session has expired.' },
      });

    localStorage.setItem(key, 'old-login');
    api.defaults.adapter = async (config) => {
      // The user signs in as somebody else before the answer comes.
      localStorage.setItem(key, 'new-login');
      throw refuse(config);
    };
    await expect(api.get(url)).rejects.toThrow();
    expect(localStorage.getItem(key)).toBe('new-login');
    expect(assignMock).not.toHaveBeenCalled();

    // A 401 of the current login still ends it.
    api.defaults.adapter = async (config) => {
      throw refuse(config);
    };
    await expect(api.get(url)).rejects.toThrow();
    expect(localStorage.getItem(key)).toBeNull();
    expect(assignMock).toHaveBeenCalledWith(login);
  });

  it('does not clear labClientToken or log out on wrong current password or non-lab-portal 401', async () => {
    localStorage.setItem('labClientToken', 'lab-jwt-token');
    setPathname('/client/change-password');
    const assignMock = window.location.assign as ReturnType<typeof vi.fn>;

    api.defaults.adapter = vi.fn(async (config) => {
      throw new axios.AxiosError(
        'Unauthorized',
        '401',
        config,
        {},
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
          data: { error: 'Current password is incorrect.' },
        },
      );
    });

    await expect(
      api.post('lab-portal/auth/change-password', { currentPassword: 'wrong', newPassword: 'New1234' }),
    ).rejects.toThrow();

    expect(localStorage.getItem('labClientToken')).toBe('lab-jwt-token');
    expect(assignMock).not.toHaveBeenCalled();

    api.defaults.adapter = vi.fn(async (config) => {
      throw new axios.AxiosError(
        'Unauthorized',
        '401',
        config,
        {},
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
          data: { error: 'Unauthorized' },
        },
      );
    });

    await expect(api.get('rbac/roles/SUPER_ADMIN')).rejects.toThrow();
    expect(localStorage.getItem('labClientToken')).toBe('lab-jwt-token');
    expect(assignMock).not.toHaveBeenCalled();
  });
});

