import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let apiBase = '/api';
vi.mock('../utils/appUrl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/appUrl')>();
  return { ...actual, getApiBaseUrl: () => apiBase };
});

import { resolveImageUrl, toApiUrl } from '../utils/doctorAvatar';
import {
  authenticateApiMediaUrl,
  clearMediaTokens,
  getMediaAuthToken,
  storeMediaToken,
} from '../utils/mediaAuth';
import { getMediaProxyUrl } from '../utils/mediaProxy';

/** A well-formed JWT; only its payload matters to the client. */
function jwt(sub: string, expInSeconds = 3600): string {
  const enc = (o: object) =>
    btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${enc({ alg: 'HS256' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + expInSeconds })}.sig`;
}

/** Each portal's login (session) token: these must never appear in a URL. */
const SESSION = { admin: jwt('admin'), lab: jwt('lab'), partner: jwt('partner') };
/** The media token issued to each session: the only credential URLs may carry. */
const ADMIN = 'media-admin';
const LAB = 'media-lab';
const PARTNER = 'media-partner';

function tokenOf(url: string): string | null {
  return new URL(url, window.location.origin).searchParams.get('token');
}

function goTo(path: string) {
  window.history.pushState({}, '', path);
}

beforeEach(() => {
  apiBase = '/api';
  localStorage.clear();
  clearMediaTokens();
  localStorage.setItem('adminToken', SESSION.admin);
  localStorage.setItem('labClientToken', SESSION.lab);
  localStorage.setItem('clientPortalToken', SESSION.partner);
  storeMediaToken('admin', SESSION.admin, ADMIN, 3600);
  storeMediaToken('lab', SESSION.lab, LAB, 3600);
  storeMediaToken('partner', SESSION.partner, PARTNER, 3600);
  goTo('/dashboard');
});

afterEach(() => {
  localStorage.clear();
  clearMediaTokens();
  goTo('/');
});

describe('P1: credentials only reach our own API media endpoints', () => {
  const externals = [
    'https://evil.test/api/proxy/image?key=x',
    'https://evil.test/proxy/image?key=x',
    'https://api.example.org.evil.test/api/proxy/image?key=x',
    'https://api.example.org@evil.test/api/proxy/image?key=x',
    '//evil.test/api/proxy/image?key=x',
    'https://cdn.test/logo.png?next=/api/proxy/image',
    'https://cdn.test/a?u=https://api.example.org/api/proxy/image',
  ];

  it.each(externals)('never adds a token to %s', (url) => {
    apiBase = 'https://api.example.org/api';
    expect(authenticateApiMediaUrl(url)).toBeNull();
    for (const out of [getMediaProxyUrl(url), toApiUrl(url), resolveImageUrl(url) ?? '']) {
      expect(out).not.toContain(ADMIN);
      expect(out).not.toContain(SESSION.admin);
    }
  });

  it('does not treat an API-looking query string on our own host as a media path', () => {
    expect(authenticateApiMediaUrl('/api/doctors?redirect=/api/proxy/image')).toBeNull();
    expect(getMediaProxyUrl('/api/doctors?redirect=/api/proxy/image')).not.toContain('token=');
  });

  it('rejects path traversal out of the media endpoint', () => {
    expect(authenticateApiMediaUrl('/api/proxy/image/../../admin/secret')).toBeNull();
  });

  it('leaves presigned and third-party URLs exactly as given', () => {
    const presigned = 'https://bucket.s3.amazonaws.com/a.png?X-Amz-Signature=abc&X-Amz-Expires=60';
    expect(getMediaProxyUrl(presigned)).toBe(presigned);
    expect(resolveImageUrl(presigned)).toBe(presigned);
    expect(getMediaProxyUrl('https://cdn.test/logo.png')).toBe('https://cdn.test/logo.png');
  });

  it('does not mistake a lookalike bucket host for object storage', () => {
    const fake = 'https://amazonaws.com.evil.test/a.png';
    expect(getMediaProxyUrl(fake)).toBe(fake);
    expect(resolveImageUrl(fake)).toBe(fake);
  });

  it('still proxies unsigned bucket URLs with the token on our own proxy', () => {
    const s3 = 'https://bucket.s3.ap-south-1.amazonaws.com/uploads/a.png';
    const out = getMediaProxyUrl(s3);
    expect(out).toBe(`/api/proxy/image?url=${encodeURIComponent(s3)}&token=${ADMIN}`);
  });

  it('replaces a stale token already in the URL', () => {
    const out = authenticateApiMediaUrl('/api/proxy/image?key=a.png&token=OLD')!;
    expect(tokenOf(out)).toBe(ADMIN);
  });
});

describe('P2: relative and absolute own proxies are authenticated', () => {
  it('same-origin API: relative proxy keeps its relative form and gets the token', () => {
    expect(getMediaProxyUrl('/api/proxy/image?key=a.png')).toBe(
      `/api/proxy/image?key=a.png&token=${ADMIN}`,
    );
    expect(resolveImageUrl('/api/proxy/image?key=a.png')).toBe(
      `/api/proxy/image?key=a.png&token=${ADMIN}`,
    );
  });

  it('separately hosted API: relative proxy resolves against the API origin', () => {
    apiBase = 'https://api.example.org/api';
    const expected = `https://api.example.org/api/proxy/image?key=a.png&token=${ADMIN}`;
    expect(getMediaProxyUrl('/api/proxy/image?key=a.png')).toBe(expected);
    expect(resolveImageUrl('/api/proxy/image?key=a.png')).toBe(expected);
    expect(toApiUrl('/api/proxy/image?key=a.png')).toBe(expected);
  });

  it('separately hosted API: absolute proxy on the API origin gets the token', () => {
    apiBase = 'https://api.example.org/api';
    const url =
      'https://api.example.org/api/proxy/image?url=https%3A%2F%2Fb.s3.amazonaws.com%2Fa.png';
    expect(tokenOf(getMediaProxyUrl(url))).toBe(ADMIN);
    expect(tokenOf(resolveImageUrl(url)!)).toBe(ADMIN);
  });

  it('separately hosted API: storage keys proxy through the API origin', () => {
    apiBase = 'https://api.example.org/api';
    expect(getMediaProxyUrl('uploads/a.png')).toBe(
      `https://api.example.org/api/proxy/image?key=uploads%2Fa.png&token=${ADMIN}`,
    );
  });

  it('authenticates the other allowlisted media endpoints', () => {
    expect(tokenOf(authenticateApiMediaUrl('/api/patients/proxy-image?key=a')!)).toBe(ADMIN);
    expect(tokenOf(authenticateApiMediaUrl('/api/profile/media-proxy?key=a')!)).toBe(ADMIN);
    expect(tokenOf(authenticateApiMediaUrl('/api/medical-records/storage/a.png')!)).toBe(ADMIN);
  });

  it('keeps bundled assets, data and blob URLs unchanged', () => {
    expect(getMediaProxyUrl('/assets/logo.png')).toBe('/assets/logo.png');
    expect(getMediaProxyUrl('/src/assets/logo.png')).toBe('/src/assets/logo.png');
    expect(getMediaProxyUrl('data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA');
    expect(getMediaProxyUrl('blob:http://localhost/x')).toBe('blob:http://localhost/x');
  });
});

describe('P2: each portal uses only its own session', () => {
  it.each([
    ['/portal/dashboard', PARTNER],
    ['/portal', PARTNER],
    ['/client/dashboard', LAB],
    ['/client', LAB],
    ['/dashboard', ADMIN],
    ['/client-portals', ADMIN], // admin page, not the lab client area
    ['/portals-report', ADMIN],
  ])('on %s uses the matching token when all are stored', (path, expected) => {
    goTo(path);
    expect(getMediaAuthToken()).toBe(expected);
    expect(tokenOf(getMediaProxyUrl('uploads/a.png'))).toBe(expected);
  });

  it.each([
    ['/portal/dashboard', 'clientPortalToken'],
    ['/client/dashboard', 'labClientToken'],
    ['/dashboard', 'adminToken'],
  ])('on %s never falls back to another account when its own token is missing', (path, ownKey) => {
    goTo(path);
    localStorage.removeItem(ownKey);
    expect(getMediaAuthToken()).toBeNull();
    expect(getMediaProxyUrl('uploads/a.png')).not.toContain('token=');
  });

  it('works with only the page’s own token stored', () => {
    localStorage.clear();
    localStorage.setItem('clientPortalToken', SESSION.partner);
    goTo('/portal/reports');
    expect(getMediaAuthToken()).toBe(PARTNER);
  });

  it('ignores an expired or malformed token', () => {
    goTo('/client/dashboard');
    localStorage.setItem('labClientToken', jwt('lab', -60));
    expect(getMediaAuthToken()).toBeNull();
    localStorage.setItem('labClientToken', 'not-a-jwt');
    expect(getMediaAuthToken()).toBeNull();
  });

  it('follows an account switch and drops the previous account’s token', () => {
    goTo('/client/dashboard');
    const first = getMediaProxyUrl('uploads/a.png');
    expect(tokenOf(first)).toBe(LAB);

    // A new login of the same portal never reuses the media token issued to the old one.
    const other = jwt('lab-2');
    localStorage.setItem('labClientToken', other);
    expect(tokenOf(getMediaProxyUrl(first))).toBeNull();
    storeMediaToken('lab', other, 'media-lab-2', 3600);
    expect(tokenOf(getMediaProxyUrl(first))).toBe('media-lab-2');

    localStorage.removeItem('labClientToken');
    expect(tokenOf(getMediaProxyUrl(first))).toBeNull();
  });
});

describe('P2: login tokens never go into a URL', () => {
  const urls = [
    'uploads/a.png',
    '/api/proxy/image?key=a.png',
    '/api/patients/proxy-image?key=a',
    '/api/profile/media-proxy?key=a',
    'https://bucket.s3.ap-south-1.amazonaws.com/uploads/a.png',
  ];

  it.each(['/dashboard', '/portal/dashboard', '/client/dashboard'])(
    'on %s, media URLs carry the media token, not the session token',
    (path) => {
      goTo(path);
      for (const url of urls) {
        for (const out of [getMediaProxyUrl(url), resolveImageUrl(url) ?? '']) {
          for (const session of Object.values(SESSION)) expect(out).not.toContain(session);
        }
      }
    },
  );

  it('leaves the token out rather than send the session token when there is no media token', () => {
    clearMediaTokens();
    const out = getMediaProxyUrl('/api/proxy/image?key=a.png&token=OLD');
    expect(tokenOf(out)).toBeNull();
    expect(out).not.toContain(SESSION.admin);
  });

  it('does not use a media token that is about to expire', () => {
    storeMediaToken('admin', SESSION.admin, 'nearly-expired', 30);
    expect(getMediaAuthToken()).toBeNull();
  });
});
