import { ROUTES } from '@/app/routes';
import { setTokenGetter, setUnauthorizedHandler } from '@/shared/api/client';
import { getUsableToken } from '@/utils/authToken';

/**
 * The master (platform owner) session, wired into the shared HTTP client.
 *
 * The master pages talk to the backend through apiClient. Registering here
 * means every protected /master request carries the master token, and a 401
 * from one of them ends the session instead of leaving the dashboard showing
 * errors behind a stale localStorage flag.
 */

export const MASTER_TOKEN_KEY = 'hms_master_token';
export const MASTER_SESSION_KEYS = [
  'hms_master_auth',
  'hms_master_role',
  'hms_master_name',
  'hms_master_email',
] as const;

/** Endpoints the backend serves before requireAuth: they must not need a token. */
const PUBLIC_MASTER_PATHS = ['/master/login', '/master/forgot-password', '/master/reset-password'];

function pathOf(url: string | undefined): string {
  if (!url) return '';
  const path = url.split(/[?#]/)[0] ?? '';
  return path.startsWith('/') ? path : `/${path}`;
}

export function isProtectedMasterEndpoint(url: string | undefined): boolean {
  const path = pathOf(url);
  return (path === '/master' || path.startsWith('/master/')) && !PUBLIC_MASTER_PATHS.includes(path);
}

/** The master token, if it is well formed and unexpired. A stale one is cleared. */
export function getMasterToken(): string | null {
  if (typeof window === 'undefined') return null;
  return getUsableToken(MASTER_TOKEN_KEY, MASTER_SESSION_KEYS);
}

export function clearMasterSession(): void {
  [MASTER_TOKEN_KEY, ...MASTER_SESSION_KEYS].forEach((k) => localStorage.removeItem(k));
}

let registered = false;

/** Call once at startup, before any request is made. */
export function registerMasterSession(): void {
  if (registered) return;
  registered = true;

  setTokenGetter((config) => (isProtectedMasterEndpoint(config.url) ? getMasterToken() : null));

  setUnauthorizedHandler((url, sentToken) => {
    if (!isProtectedMasterEndpoint(url)) return;
    // A 401 speaks only for the session that sent the request. One that arrives
    // after a logout and a new login carries the old token: it must not end the
    // newer session. (No token sent and none held: nothing to clear, still redirect.)
    const current = localStorage.getItem(MASTER_TOKEN_KEY);
    if (sentToken !== current) return;
    if (current) clearMasterSession();
    if (typeof window !== 'undefined' && window.location.pathname !== ROUTES.masterLogin) {
      window.location.assign(ROUTES.masterLogin);
    }
  });
}
