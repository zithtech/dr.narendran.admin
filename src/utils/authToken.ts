/**
 * Client-side session checks for the route guards.
 *
 * The server is the authority (every API call re-verifies the token and a 401
 * logs the user out, see utils/api.ts). These checks stop the guards from
 * treating a malformed or expired token as a live session: before this a
 * guard only checked that *some* string was stored.
 *
 * The payload is decoded, not verified - the browser does not hold the
 * signing key, and it does not need to: a forged token still fails at the API.
 */

function decodeJwtPayload(token: string): { exp?: unknown } | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const parsed: unknown = JSON.parse(atob(padded));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** True when the token is a well-formed JWT that has not expired. */
export function isTokenUsable(token: string | null | undefined, now: number = Date.now()): boolean {
  if (!token) return false;
  const payload = decodeJwtPayload(token);
  if (!payload) return false;
  if (typeof payload.exp !== 'number') return false; // every token we issue carries exp
  return payload.exp * 1000 > now;
}

/**
 * Reads a stored token and returns it only if usable. An unusable one is
 * removed, together with the given companion keys, so stale session data
 * does not linger in storage.
 */
export function getUsableToken(key: string, companionKeys: readonly string[] = []): string | null {
  const token = localStorage.getItem(key);
  if (isTokenUsable(token)) return token;
  if (token !== null) {
    localStorage.removeItem(key);
    companionKeys.forEach((k) => localStorage.removeItem(k));
  }
  return null;
}
