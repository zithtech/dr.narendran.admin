import { getApiBaseUrl } from './appUrl';

/**
 * Resolves an image URL through the backend media proxy.
 *
 * If the image is a blob URL or data URL (local preview during file upload),
 * it is returned directly since it is in-memory in the browser.
 *
 * Local bundle assets (/src/assets, /assets, etc.) are served directly by Vite
 * and must not be proxied.
 *
 * For external or AWS S3 URLs, it routes through `/api/proxy/image?url=...`
 * to bypass CORS and private S3 403 AccessDenied errors, streaming the image
 * directly from the backend.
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

  // If already proxied, do not double-proxy
  if (trimmed.includes('/proxy/image')) {
    return trimmed;
  }

  // Get base API URL (e.g. 'http://localhost:5000/api' or '/api')
  const apiBase = getApiBaseUrl() || '/api';
  const cleanBase = apiBase.replace(/\/+$/, '');

  return `${cleanBase}/proxy/image?url=${encodeURIComponent(trimmed)}`;
}
