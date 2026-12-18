import api from './api';
import { currentPageSession, mediaTokenRemainingMs, storeMediaToken } from './mediaAuth';

/**
 * Keeps a media token for the current page's session (see mediaAuth.ts).
 *
 * A token is fetched when there is none, or when less than REFRESH_BELOW_MS is
 * left, so a URL built now still works for at least that long. Lab client
 * sessions are skipped: the media endpoints do not accept them.
 */

export const MEDIA_TOKEN_REFRESH_BELOW_MS = 30 * 60_000;
const REQUEST_TIMEOUT_MS = 5_000;

const inFlight = new Map<string, Promise<void>>();

export function ensureMediaToken(): Promise<void> {
  const current = currentPageSession();
  if (!current || current.session === 'lab') return Promise.resolve();
  const { session, sessionToken } = current;
  if (mediaTokenRemainingMs(session, sessionToken) > MEDIA_TOKEN_REFRESH_BELOW_MS) {
    return Promise.resolve();
  }

  const key = `${session}:${sessionToken}`;
  const pending = inFlight.get(key);
  if (pending) return pending;

  const request = api
    .post<{ token?: unknown; expiresIn?: unknown }>('auth/media-token', undefined, {
      timeout: REQUEST_TIMEOUT_MS,
    })
    .then(({ data }) => {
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
