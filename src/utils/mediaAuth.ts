import { getApiBaseUrl } from './appUrl';
import { isTokenUsable } from './authToken';
import { type PortalSession, SESSION_TOKEN_KEYS, sessionForPath } from './portalScope';

/**
 * Credentials for media the browser loads by URL (<img src>, links), where no
 * Authorization header can be sent and a token travels as `?token=`.
 *
 * That token is never the login (session) token: a URL is kept by server and
 * proxy logs and by browser history. It is a media token from
 * POST /auth/media-token (see utils/mediaToken.ts): valid about an hour, only on
 * the media endpoints, and revoked with the session. It is fetched with the
 * page's own session and cached per session (in memory and sessionStorage).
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

interface CachedMediaToken {
  token: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** Identifies the session token it was issued to (see ownerOf). */
  owner: string;
}

const MEDIA_TOKEN_STORAGE_PREFIX = 'mediaToken:';
/** A media token with this much time left, or less, is not put in new URLs. */
const MIN_USABLE_MS = 60_000;
const cachedMediaTokens = new Map<PortalSession, CachedMediaToken>();

/*
 * Components build media URLs while they render (often memoized or kept in
 * state), so a new token, a cleared one, or one that runs out must reach them:
 * they subscribe here (see hooks/useMediaToken) and rebuild their URLs.
 */
const mediaTokenListeners = new Set<() => void>();
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

/** Calls `listener` whenever the media token that URLs should carry may have changed. */
export function subscribeMediaToken(listener: () => void): () => void {
  mediaTokenListeners.add(listener);
  return () => {
    mediaTokenListeners.delete(listener);
  };
}

function notifyMediaTokenChange(): void {
  for (const listener of [...mediaTokenListeners]) listener();
}

/** Tells subscribers when a token stops being put in new URLs, so they drop it too. */
function scheduleExpiryNotice(expiresAt: number): void {
  if (expiryTimer !== undefined) clearTimeout(expiryTimer);
  const delay = expiresAt - MIN_USABLE_MS - Date.now();
  expiryTimer = delay > 0 ? setTimeout(notifyMediaTokenChange, delay) : undefined;
}

/** The tail of a session token (its signature): enough to tell sessions apart, never the token. */
function ownerOf(sessionToken: string): string {
  return sessionToken.slice(-24);
}

/** The session that owns the current page and its login token, if usable. */
export function currentPageSession(): { session: PortalSession; sessionToken: string } | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  const session = sessionForPath(window.location.pathname);
  const sessionToken = localStorage.getItem(SESSION_TOKEN_KEYS[session]);
  return sessionToken && isTokenUsable(sessionToken) ? { session, sessionToken } : null;
}

function readCachedMediaToken(session: PortalSession): CachedMediaToken | null {
  const inMemory = cachedMediaTokens.get(session);
  if (inMemory) return inMemory;
  try {
    const raw = sessionStorage.getItem(MEDIA_TOKEN_STORAGE_PREFIX + session);
    const parsed = raw ? (JSON.parse(raw) as Partial<CachedMediaToken>) : null;
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      typeof parsed.expiresAt === 'number' &&
      typeof parsed.owner === 'string'
    ) {
      const entry = parsed as CachedMediaToken;
      cachedMediaTokens.set(session, entry);
      return entry;
    }
  } catch {
    // Storage unavailable or corrupt: fetch a new one.
  }
  return null;
}

/** Milliseconds left on the media token of this session token; 0 when there is none. */
export function mediaTokenRemainingMs(session: PortalSession, sessionToken: string): number {
  const entry = readCachedMediaToken(session);
  if (entry?.owner !== ownerOf(sessionToken)) return 0;
  return Math.max(0, entry.expiresAt - Date.now());
}

export function storeMediaToken(
  session: PortalSession,
  sessionToken: string,
  token: string,
  expiresInSeconds: number,
): void {
  const entry = {
    token,
    expiresAt: Date.now() + expiresInSeconds * 1000,
    owner: ownerOf(sessionToken),
  };
  cachedMediaTokens.set(session, entry);
  try {
    sessionStorage.setItem(MEDIA_TOKEN_STORAGE_PREFIX + session, JSON.stringify(entry));
  } catch {
    // Memory still has it for this page.
  }
  scheduleExpiryNotice(entry.expiresAt);
  notifyMediaTokenChange();
}

/** Forgets every cached media token (sign-out, tests). */
export function clearMediaTokens(): void {
  cachedMediaTokens.clear();
  try {
    for (const session of Object.keys(SESSION_TOKEN_KEYS)) {
      sessionStorage.removeItem(MEDIA_TOKEN_STORAGE_PREFIX + session);
    }
  } catch {
    // Nothing stored.
  }
  if (expiryTimer !== undefined) clearTimeout(expiryTimer);
  expiryTimer = undefined;
  notifyMediaTokenChange();
}

/**
 * The media token for the session that owns the current page, if it has a
 * usable one. Each page uses only its own session: a lab page never borrows the
 * partner or admin credentials (or the reverse), and a token issued to an
 * earlier login of the same portal is never used.
 */
export function getMediaAuthToken(): string | null {
  const current = currentPageSession();
  if (!current) return null;
  if (mediaTokenRemainingMs(current.session, current.sessionToken) <= MIN_USABLE_MS) return null;
  return readCachedMediaToken(current.session)?.token ?? null;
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
