import { getApiBaseUrl } from './appUrl';
import { authenticateApiMediaUrl, isBucketUrl, isPresignedUrl } from './mediaAuth';

/**
 * Resolves an image URL through the backend media proxy.
 *
 * - blob: and data: URLs (in-browser previews) are returned as they are.
 * - Our own API media URLs (/api/proxy/image..., relative or absolute) get the
 *   current session's token and resolve against the API origin. They are
 *   matched before the static-asset rule below, which would otherwise return a
 *   protected /api/proxy/image path without credentials.
 * - Bundled assets (/src/..., /assets/...) and other same-site paths load directly.
 * - Storage keys and unsigned S3 / R2 URLs are routed through the proxy.
 * - Anything else - other sites, presigned URLs - is returned untouched and never
 *   carries a session token.
 */
export function getMediaProxyUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return '';
  }

  const trimmed = url.trim();

  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }

  const ownMedia = authenticateApiMediaUrl(trimmed);
  if (ownMedia) {
    return ownMedia;
  }

  // Local static/bundled assets are loaded directly, without proxying
  if (
    trimmed.startsWith('/src/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('assets/') ||
    (trimmed.startsWith('/') &&
      !trimmed.startsWith('/uploads/') &&
      !trimmed.startsWith('/branding/'))
  ) {
    return trimmed;
  }

  // Only storage keys and unsigned bucket URLs go through the storage proxy
  const isAbsolute = /^https?:\/\//i.test(trimmed);
  const isStoragePath = isAbsolute
    ? isBucketUrl(trimmed) && !isPresignedUrl(trimmed)
    : trimmed.startsWith('/uploads/') ||
      trimmed.startsWith('/branding/') ||
      trimmed.startsWith('uploads/') ||
      trimmed.startsWith('branding/');

  if (!isStoragePath) {
    return trimmed;
  }

  // Base API URL, e.g. 'https://api.example.org/api' or '/api'
  const cleanBase = (getApiBaseUrl() || '/api').replace(/\/+$/, '');
  const proxied = `${cleanBase}/proxy/image?${isAbsolute ? 'url' : 'key'}=${encodeURIComponent(trimmed)}`;
  return authenticateApiMediaUrl(proxied) ?? proxied;
}
