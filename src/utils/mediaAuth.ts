import { getApiBaseUrl } from './appUrl';
import { isTokenUsable } from './authToken';
import { type PortalSession, SESSION_TOKEN_KEYS, sessionForPath } from './portalScope';

/**
 * Credentials for media the browser loads by URL (<img src>, links), where no
 * Authorization header can be sent and a token travels as `?token=`.
 *
 * That token is never the login (session) token: a URL is kept by server and
 * proxy logs and by browser history. It is a media token from
 * POST /auth/media-token (see utils/mediaToken.ts): short-lived, valid only on
 * the media endpoints and only for images. It is fetched with the page's own
 * session, cached per session (in memory and sessionStorage), and forgotten when
 * that session ends.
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
  /** How long it was issued for. */
  lifetimeMs?: number;
}

const MEDIA_TOKEN_STORAGE_PREFIX = 'mediaToken:';
/** A token is renewed with this much time left, or half its lifetime if that is less. */
const MAX_REFRESH_BELOW_MS = 30 * 60_000;
/** A media token with this much time left, or less, is not put in new URLs. */
const MIN_USABLE_MS = 60_000;
const cachedMediaTokens = new Map<PortalSession, CachedMediaToken>();

/*
 * Components build media URLs while they render (often memoized or kept in
 * state), so a new token, a cleared one, or one that runs out must reach them:
 * they subscribe here (see hooks/useMediaToken) and rebuild their URLs.
 */
const mediaTokenListeners = new Set<() => void>();
const expiryTimers = new Map<PortalSession, ReturnType<typeof setTimeout>>();
/** How often each session's tokens were cleared; see mediaTokenEpoch. */
const epochs = new Map<PortalSession, number>();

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
function scheduleExpiryNotice(session: PortalSession, expiresAt: number): void {
  cancelExpiryNotice(session);
  const delay = expiresAt - MIN_USABLE_MS - Date.now();
  if (delay > 0) expiryTimers.set(session, setTimeout(notifyMediaTokenChange, delay));
}

function cancelExpiryNotice(session: PortalSession): void {
  clearTimeout(expiryTimers.get(session));
  expiryTimers.delete(session);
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
      scheduleExpiryNotice(session, entry.expiresAt);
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

/** Whether this session needs a new media token: it has none, or not enough time left. */
export function needsMediaToken(session: PortalSession, sessionToken: string): boolean {
  const remaining = mediaTokenRemainingMs(session, sessionToken);
  const lifetime = readCachedMediaToken(session)?.lifetimeMs ?? Infinity;
  return remaining <= Math.min(MAX_REFRESH_BELOW_MS, lifetime / 2);
}

/**
 * Changes each time the session's media tokens are cleared (sign-out, sign-in).
 * A request notes it when it starts, so that an answer arriving after a clear can
 * be recognised and dropped.
 */
export function mediaTokenEpoch(session: PortalSession): number {
  return epochs.get(session) ?? 0;
}

/** Whether `sessionToken` is still the login of that portal, in this or any other tab. */
export function isSignedInWith(session: PortalSession, sessionToken: string): boolean {
  return localStorage.getItem(SESSION_TOKEN_KEYS[session]) === sessionToken;
}

export function storeMediaToken(
  session: PortalSession,
  sessionToken: string,
  token: string,
  expiresInSeconds: number,
): void {
  const lifetimeMs = expiresInSeconds * 1000;
  const entry: CachedMediaToken = {
    token,
    expiresAt: Date.now() + lifetimeMs,
    owner: ownerOf(sessionToken),
    lifetimeMs,
  };
  cachedMediaTokens.set(session, entry);
  try {
    sessionStorage.setItem(MEDIA_TOKEN_STORAGE_PREFIX + session, JSON.stringify(entry));
  } catch {
    // Memory still has it for this page.
  }
  scheduleExpiryNotice(session, entry.expiresAt);
  notifyMediaTokenChange();
}

/**
 * Forgets the media token of one portal's session, and any still being fetched
 * for it. Call it whenever that session starts or ends. Without an argument,
 * does so for every portal.
 */
export function clearMediaTokens(only?: PortalSession): void {
  const sessions = only ? [only] : (Object.keys(SESSION_TOKEN_KEYS) as PortalSession[]);
  for (const session of sessions) {
    cachedMediaTokens.delete(session);
    cancelExpiryNotice(session);
    epochs.set(session, mediaTokenEpoch(session) + 1);
    try {
      sessionStorage.removeItem(MEDIA_TOKEN_STORAGE_PREFIX + session);
    } catch {
      // Nothing stored.
    }
  }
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
