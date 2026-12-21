import api from './api';
import {
  currentPageSession,
  isSignedInWith,
  mediaTokenEpoch,
  needsMediaToken,
  storeMediaToken,
} from './mediaAuth';

/**
 * Keeps a media token for the current page's session (see mediaAuth.ts).
 *
 * A token is fetched when there is none, or when too little time is left (see
 * needsMediaToken). Lab client sessions are skipped: the media endpoints do not
 * accept them.
 *
 * An answer counts only while the login it was asked for is still signed in: one
 * that arrives after a sign-out or an account switch is dropped, so it can
 * neither bring back a session that ended nor replace the new account's token.
 */

const REQUEST_TIMEOUT_MS = 5_000;

const inFlight = new Map<string, Promise<void>>();

export function ensureMediaToken(): Promise<void> {
  const current = currentPageSession();
  if (!current || current.session === 'lab') return Promise.resolve();
  const { session, sessionToken } = current;
  if (!needsMediaToken(session, sessionToken)) return Promise.resolve();

  // With the epoch in the key, a request from before a sign-out is never reused.
  const epoch = mediaTokenEpoch(session);
  const key = `${session}:${epoch}:${sessionToken}`;
  const pending = inFlight.get(key);
  if (pending) return pending;

  const request = api
    .post<{ token?: unknown; expiresIn?: unknown }>('auth/media-token', undefined, {
      timeout: REQUEST_TIMEOUT_MS,
    })
    .then(({ data }) => {
      if (mediaTokenEpoch(session) !== epoch || !isSignedInWith(session, sessionToken)) return;
      if (typeof data.token === 'string' && typeof data.expiresIn === 'number') {
        storeMediaToken(session, sessionToken, data.token, data.expiresIn);
      }
    })
    .catch(() => {
      // Images fall back to loading without credentials; the next check retries.
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}
