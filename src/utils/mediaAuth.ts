import { getApiBaseUrl } from './appUrl';
import { isTokenUsable } from './authToken';
import { SESSION_TOKEN_KEYS, sessionForPath } from './portalScope';

/**
 * Credentials for media the browser loads by URL (<img src>, links), where no
 * Authorization header can be sent and the session token travels as `?token=`.
 *
 * A token in a URL goes to whatever host that URL names, so it is added only
 * after the URL has been parsed and shown to be one of our own media endpoints:
 * the exact configured API origin plus an allowlisted pathname. Substring
 * matching is not enough - "https://evil.test/api/proxy/image", a lookalike host,
 * or "https://cdn.test/x?next=/api/proxy/image" would all pass it.
 */

/** Media endpoints under the API base path that accept `?token=`. */
const MEDIA_PATHS = ['/proxy/image', '/patients/proxy-image', '/profile/media-proxy'];
/** Legacy storage streams, e.g. /api/medical-records/storage/<key>. */
const STORAGE_PATH = /^\/[a-z0-9_-]+\/storage\/[^/]/i;

interface ApiLocation {
  origin: string;
  /** Path the API is mounted at, without a trailing slash, e.g. "/api". */
  basePath: string;
}

function currentOrigin(): string | null {
  return typeof window !== 'undefined' && window.location?.origin ? window.location.origin : null;
}

/** Where the API lives, resolved the same way as the HTTP client's baseURL. */
export function getApiLocation(): ApiLocation | null {
  const appOrigin = currentOrigin();
  const raw = (getApiBaseUrl() || '/api').trim();
  try {
    const parsed = appOrigin ? new URL(raw, appOrigin) : new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return { origin: parsed.origin, basePath: parsed.pathname.replace(/\/+$/, '') };
  } catch {
    return null;
  }
}

function isMediaPath(pathname: string, basePath: string): boolean {
  if (basePath && !pathname.startsWith(`${basePath}/`)) return false;
  const rest = pathname.slice(basePath.length);
  return MEDIA_PATHS.includes(rest) || STORAGE_PATH.test(rest);
}

/**
 * The token of the session that owns the current page, if it is usable. Each
 * page uses only its own session: a lab page never borrows the partner or admin
 * token (or the reverse), so the server sees the identity the user is acting as.
 */
export function getMediaAuthToken(): string | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  const token = localStorage.getItem(SESSION_TOKEN_KEYS[sessionForPath(window.location.pathname)]);
  return isTokenUsable(token) ? token : null;
}

/**
 * For one of our own API media URLs (root-relative or absolute), returns it
 * carrying the current session's token; for anything else returns null, and the
 * caller must use the URL without credentials.
 *
 * Root-relative URLs are resolved against the API origin, so they work when the
 * API is hosted separately from the app. A `token` already in the URL is
 * replaced (or dropped when signed out): it may belong to an earlier account.
 */
export function authenticateApiMediaUrl(rawUrl: string): string | null {
  const url = rawUrl.trim();
  const isAbsolute = /^https?:\/\//i.test(url);
  const isRootRelative = url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\');
  if (!isAbsolute && !isRootRelative) return null;

  const api = getApiLocation();
  if (!api) return null;

  let parsed: URL;
  try {
    parsed = new URL(url, api.origin);
  } catch {
    return null;
  }
  if (parsed.origin !== api.origin || parsed.username || parsed.password) return null;
  if (!isMediaPath(parsed.pathname, api.basePath)) return null;

  const token = getMediaAuthToken();
  if (token) parsed.searchParams.set('token', token);
  else parsed.searchParams.delete('token');

  // Keep same-origin relative URLs relative, as before.
  if (isRootRelative && api.origin === currentOrigin()) {
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }
  return parsed.href;
}

/** An object-storage URL (S3 / R2) judged by its parsed host, not a substring. */
export function isBucketUrl(rawUrl: string): boolean {
  try {
    const { protocol, hostname } = new URL(rawUrl.trim());
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    const host = hostname.toLowerCase();
    return (
      host === 'amazonaws.com' ||
      host.endsWith('.amazonaws.com') ||
      host.endsWith('.r2.cloudflarestorage.com')
    );
  } catch {
    return false;
  }
}

/** A presigned URL already carries its own credentials and is loaded directly. */
export function isPresignedUrl(rawUrl: string): boolean {
  try {
    const params = new URL(rawUrl.trim()).searchParams;
    return params.has('X-Amz-Signature') || params.has('Signature');
  } catch {
    return false;
  }
}
