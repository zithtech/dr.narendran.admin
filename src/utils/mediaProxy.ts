import { getApiBaseUrl } from './appUrl';

function getActiveToken(): string {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return '';
  const isClientContext =
    window.location.pathname.startsWith('/portal') ||
    window.location.pathname.startsWith('/client');
  const clientToken =
    localStorage.getItem('labClientToken') || localStorage.getItem('clientPortalToken') || '';
  const adminToken = localStorage.getItem('adminToken') || '';
  return isClientContext ? (clientToken || adminToken) : (adminToken || clientToken);
}

function attachToken(url: string): string {
  if (/[?&]token=/i.test(url)) return url;
  const token = getActiveToken();
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

/**
 * Resolves an image URL through the backend media proxy.
 *
 * If the image is a blob URL or data URL (local preview during file upload),
 * it is returned directly since it is in-memory in the browser.
 *
 * Local bundle assets (/src/assets, /assets, etc.) are served directly by Vite
 * and must not be proxied.
 *
 * For storage keys and AWS S3 / R2 URLs, it routes through `/api/proxy/image?...`
 * with the active session token so authenticated images stream securely from
 * the backend.
 */
export function getMediaProxyUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return '';
  }

  const trimmed = url.trim();

  // Blob and data URLs are client-side in-memory previews created in the browser
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }

  // Local static/bundled assets must be loaded directly by Vite without proxying
  if (
    trimmed.startsWith('/src/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('assets/') ||
    (trimmed.startsWith('/') && !trimmed.startsWith('/uploads/') && !trimmed.startsWith('/branding/'))
  ) {
    return trimmed;
  }

  // If already proxied, attach token if present and do not double-proxy
  if (trimmed.includes('/proxy/image')) {
    return attachToken(trimmed);
  }

  // Only route known storage keys and S3/R2 URLs through the storage proxy
  const isStoragePath =
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/branding/') ||
    trimmed.startsWith('uploads/') ||
    trimmed.startsWith('branding/') ||
    trimmed.includes('amazonaws.com') ||
    trimmed.includes('r2.cloudflarestorage.com');

  if (!isStoragePath) {
    return trimmed;
  }

  // Get base API URL (e.g. 'http://localhost:5000/api' or '/api')
  const apiBase = getApiBaseUrl() || '/api';
  const cleanBase = apiBase.replace(/\/+$/, '');
  const paramName = trimmed.startsWith('http://') || trimmed.startsWith('https://') ? 'url' : 'key';

  return attachToken(`${cleanBase}/proxy/image?${paramName}=${encodeURIComponent(trimmed)}`);
}
