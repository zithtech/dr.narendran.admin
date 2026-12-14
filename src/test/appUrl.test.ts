import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadAppUrlModule(params: {
  href: string;
  env?: Record<string, string | boolean | undefined>;
}) {
  vi.resetModules();
  const parsed = new URL(params.href);
  vi.stubGlobal('window', {
    location: {
      href: parsed.href,
      origin: parsed.origin,
      hostname: parsed.hostname,
      protocol: parsed.protocol,
    },
  });
  if (params.env) {
    for (const [key, value] of Object.entries(params.env)) {
      vi.stubEnv(key, value === undefined ? '' : String(value));
    }
  }
  return await import('../utils/appUrl');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('Frontend environment-based URL handling', () => {
  it('uses localhost origin and relative dev API proxy when opened locally', async () => {
    const mod = await loadAppUrlModule({
      href: 'http://localhost:5173/client-portals',
      env: {
        VITE_API_BASE_URL: '/api',
        VITE_PROD_API_BASE_URL: 'https://api.drnarendran.com/api',
      },
    });

    expect(mod.isRunningLocally()).toBe(true);
    expect(mod.getAppOrigin()).toBe('http://localhost:5173');
    expect(mod.getClientPortalLoginUrl('tok123')).toBe(
      'http://localhost:5173/client/login?portal_token=tok123',
    );
    expect(mod.getApiBaseUrl()).toBe('/api');
    expect(mod.getSocketUrl()).toBe('http://localhost:5173');
  });

  it('uses live production URL and production API URL when opened on a live domain', async () => {
    const mod = await loadAppUrlModule({
      href: 'https://app.drnarendran.com/client-portals',
      env: {
        VITE_API_BASE_URL: 'https://api.drnarendran.com/api',
      },
    });

    expect(mod.isRunningLocally()).toBe(false);
    expect(mod.getAppOrigin()).toBe('https://app.drnarendran.com');
    expect(mod.getClientPortalLoginUrl('tok456')).toBe(
      'https://app.drnarendran.com/client/login?portal_token=tok456',
    );
    expect(mod.getApiBaseUrl()).toBe('https://api.drnarendran.com/api');
    expect(mod.getSocketUrl()).toBe('https://api.drnarendran.com');
  });

  it('never leaks localhost or example.com placeholders when running on a live domain', async () => {
    const mod = await loadAppUrlModule({
      href: 'https://hms.clinic.in/dashboard',
      env: {
        VITE_API_BASE_URL: 'https://api.example.com/api',
      },
    });

    expect(mod.isRunningLocally()).toBe(false);
    expect(mod.getApiBaseUrl()).toBe('/api');
    expect(mod.getSocketUrl()).toBe('https://hms.clinic.in');
    expect(mod.getClientPortalLoginUrl()).toBe('https://hms.clinic.in/client/login');
  });
});

