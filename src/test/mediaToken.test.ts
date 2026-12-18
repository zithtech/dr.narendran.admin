import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('../utils/api', () => ({ default: { post } }));

import { clearMediaTokens, getMediaAuthToken, storeMediaToken } from '../utils/mediaAuth';
import { ensureMediaToken } from '../utils/mediaToken';

function jwt(sub: string): string {
  const enc = (o: object) =>
    btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${enc({ alg: 'HS256' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

const ADMIN_SESSION = jwt('admin');

beforeEach(() => {
  post.mockReset().mockResolvedValue({ data: { token: 'media-1', expiresIn: 3600 } });
  localStorage.clear();
  clearMediaTokens();
  localStorage.setItem('adminToken', ADMIN_SESSION);
  window.history.pushState({}, '', '/dashboard');
});

afterEach(() => {
  localStorage.clear();
  clearMediaTokens();
});

describe('ensureMediaToken', () => {
  it('fetches one media token for the session, once, and uses it in URLs', async () => {
    await Promise.all([ensureMediaToken(), ensureMediaToken()]);
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith('auth/media-token', undefined, expect.anything());
    expect(getMediaAuthToken()).toBe('media-1');
  });

  it('does not refetch while plenty of time is left, and refreshes before expiry', async () => {
    storeMediaToken('admin', ADMIN_SESSION, 'fresh', 3600);
    await ensureMediaToken();
    expect(post).not.toHaveBeenCalled();

    storeMediaToken('admin', ADMIN_SESSION, 'ageing', 20 * 60);
    await ensureMediaToken();
    expect(post).toHaveBeenCalledOnce();
    expect(getMediaAuthToken()).toBe('media-1');
  });

  it('does nothing when signed out, or for a lab client session', async () => {
    localStorage.clear();
    await ensureMediaToken();
    localStorage.setItem('labClientToken', jwt('lab'));
    window.history.pushState({}, '', '/client/dashboard');
    await ensureMediaToken();
    expect(post).not.toHaveBeenCalled();
  });

  it('never throws when the request fails', async () => {
    post.mockRejectedValue(new Error('offline'));
    await expect(ensureMediaToken()).resolves.toBeUndefined();
    expect(getMediaAuthToken()).toBeNull();
  });
});
