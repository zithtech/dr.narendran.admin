const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);
const PLACEHOLDER_HOSTS = new Set(['api.example.com', 'example.com']);

function isPlaceholderUrl(url: string): boolean {
  try {
    const parsed = new URL(url, 'http://localhost');
    return PLACEHOLDER_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isLocalHostname(hostname?: string | null): boolean {
  if (!hostname) return false;
  const host = hostname.trim().toLowerCase();
  return LOCAL_HOSTNAMES.has(host) || host.endsWith('.local');
}

export function isLocalUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Returns true when the browser is opened locally (localhost / 127.0.0.1 / *.local),
 * false when running on a live staging/production domain.
 */
export function isRunningLocally(hostname?: string): boolean {
  if (hostname !== undefined) {
    return isLocalHostname(hostname);
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return isLocalHostname(window.location.hostname);
  }
  return Boolean(import.meta.env?.DEV);
}

/**
 * Returns the active frontend origin for links/invites:
 * - Locally: http://localhost:<port> (e.g. http://localhost:5173)
 * - In production: https://<live-domain>
 */
export function getAppOrigin(): string {
  const local = isRunningLocally();

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  const localEnvUrl = (import.meta.env?.VITE_LOCAL_APP_URL as string | undefined)?.trim();
  const prodEnvUrl = (import.meta.env?.VITE_PROD_APP_URL as string | undefined)?.trim();
  const appEnvUrl = (import.meta.env?.VITE_APP_URL as string | undefined)?.trim();

  if (local) {
    return (
      localEnvUrl ||
      (appEnvUrl && isLocalUrl(appEnvUrl) ? appEnvUrl : undefined) ||
      'http://localhost:5173'
    ).replace(/\/+$/, '');
  }

  return (
    (prodEnvUrl && !isPlaceholderUrl(prodEnvUrl) ? prodEnvUrl : undefined) ||
    (appEnvUrl && !isLocalUrl(appEnvUrl) && !isPlaceholderUrl(appEnvUrl) ? appEnvUrl : undefined) ||
    'http://localhost:5173'
  ).replace(/\/+$/, '');
}

export function getClientPortalLoginUrl(portalToken?: string): string {
  const baseUrl = getAppOrigin();
  if (portalToken) {
    return `${baseUrl}/client/login?portal_token=${encodeURIComponent(portalToken)}`;
  }
  return `${baseUrl}/client/login`;
}

/**
 * Resolves the API base URL dynamically based on runtime environment:
 * - Opened locally -> uses VITE_LOCAL_API_BASE_URL, relative `/api` (Vite dev proxy), or localhost API fallback
 * - Opened on live domain -> uses VITE_PROD_API_BASE_URL, non-local non-placeholder VITE_API_BASE_URL, or `/api`
 */
export function getApiBaseUrl(): string {
  const local = isRunningLocally();
  const envLocalApi = (import.meta.env?.VITE_LOCAL_API_BASE_URL as string | undefined)?.trim();
  const envProdApi = (import.meta.env?.VITE_PROD_API_BASE_URL as string | undefined)?.trim();
  const envApi = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();

  if (local) {
    if (envLocalApi) return envLocalApi;
    if (envApi && !isPlaceholderUrl(envApi) && (envApi.startsWith('/') || isLocalUrl(envApi))) {
      return envApi;
    }
    if (import.meta.env?.DEV) return '/api';
    return 'http://localhost:4000/api/';
  }

  if (envProdApi && !isPlaceholderUrl(envProdApi) && !isLocalUrl(envProdApi)) {
    return envProdApi;
  }
  if (envApi && !isPlaceholderUrl(envApi) && !isLocalUrl(envApi)) {
    return envApi;
  }
  return '/api';
}

/**
 * Resolves the WebSocket server URL dynamically based on runtime environment.
 */
export function getSocketUrl(): string {
  const local = isRunningLocally();
  const envLocalSocket = (import.meta.env?.VITE_LOCAL_SOCKET_URL as string | undefined)?.trim();
  const envProdSocket = (import.meta.env?.VITE_PROD_SOCKET_URL as string | undefined)?.trim();
  const envSocket = (import.meta.env?.VITE_SOCKET_URL as string | undefined)?.trim();

  if (local) {
    if (envLocalSocket) return envLocalSocket;
    if (envSocket && isLocalUrl(envSocket)) return envSocket;
  } else {
    if (envProdSocket && !isLocalUrl(envProdSocket) && !isPlaceholderUrl(envProdSocket)) {
      return envProdSocket;
    }
    if (envSocket && !isLocalUrl(envSocket) && !isPlaceholderUrl(envSocket)) {
      return envSocket;
    }
  }

  const apiBase = getApiBaseUrl();
  if (/^https?:\/\//i.test(apiBase)) {
    return apiBase.replace(/\/api\/?$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return 'http://localhost:4000';
}

