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

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 31 * 60_000);
    await ensureMediaToken();
    vi.useRealTimers();
    expect(post).toHaveBeenCalledOnce();
    expect(getMediaAuthToken()).toBe('media-1');
  });

  it('refreshes a 15-minute token at half its life, not on every check', async () => {
    vi.useFakeTimers();
    storeMediaToken('admin', ADMIN_SESSION, 'short', 15 * 60);
    vi.advanceTimersByTime(5 * 60_000);
    await ensureMediaToken();
    expect(post).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5 * 60_000);
    await ensureMediaToken();
    vi.useRealTimers();
    expect(post).toHaveBeenCalledOnce();
  });

  it('does nothing when signed out, or for a lab client session', async () => {
    localStorage.clear();
    await ensureMediaToken();
    localStorage.setItem('labClientToken', jwt('lab'));
    window.history.pushState({}, '', '/client/dashboard');
    await ensureMediaToken();
    expect(post).not.toHaveBeenCalled();
  });

  describe('an answer that arrives late', () => {
    type Answer = (token: string) => void;
    /** Each call to the API waits until its answer is given. */
    function pendingAnswers(): Answer[] {
      const answers: Answer[] = [];
      post.mockImplementation(
        () =>
          new Promise((resolve) => {
            answers.push((token) => resolve({ data: { token, expiresIn: 900 } }));
          }),
      );
      return answers;
    }
    const stored = () => sessionStorage.getItem('mediaToken:admin');

    it('is dropped after a sign-out', async () => {
      const answers = pendingAnswers();
      const request = ensureMediaToken();
      localStorage.removeItem('adminToken');
      clearMediaTokens('admin');
      answers[0]?.('late');
      await request;
      expect(stored()).toBeNull();

      // Not even usable if the very same login token came back.
      localStorage.setItem('adminToken', ADMIN_SESSION);
      expect(getMediaAuthToken()).toBeNull();
    });

    it('is dropped after a sign-out in another tab, which clears nothing here', async () => {
      const answers = pendingAnswers();
      const request = ensureMediaToken();
      localStorage.removeItem('adminToken');
      answers[0]?.('late');
      await request;
      expect(stored()).toBeNull();
    });

    it("does not replace the next account's token", async () => {
      const answers = pendingAnswers();
      const first = ensureMediaToken();
      clearMediaTokens('admin');
      localStorage.setItem('adminToken', jwt('second-account'));
      const second = ensureMediaToken();
      expect(post).toHaveBeenCalledTimes(2);

      answers[1]?.('second');
      await second;
      answers[0]?.('first');
      await first;
      expect(getMediaAuthToken()).toBe('second');
    });

    it('is not waited for after signing in again: a new request is made', async () => {
      const answers = pendingAnswers();
      const before = ensureMediaToken();
      clearMediaTokens('admin');
      const after = ensureMediaToken();
      answers[0]?.('before');
      await before;
      expect(getMediaAuthToken()).toBeNull();
      answers[1]?.('after');
      await after;
      expect(getMediaAuthToken()).toBe('after');
    });
  });

  it('clears one portal without touching the others', () => {
    storeMediaToken('admin', ADMIN_SESSION, 'admin-media', 900);
    clearMediaTokens('partner');
    expect(getMediaAuthToken()).toBe('admin-media');
    clearMediaTokens('admin');
    expect(getMediaAuthToken()).toBeNull();
  });

  it('never throws when the request fails', async () => {
    post.mockRejectedValue(new Error('offline'));
    await expect(ensureMediaToken()).resolves.toBeUndefined();
    expect(getMediaAuthToken()).toBeNull();
  });
});
