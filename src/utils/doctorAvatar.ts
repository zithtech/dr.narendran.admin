import femaleImg from '../assets/femaleimg.png';
import maleImg from '../assets/maleimg.png';
import api from './api';
import { getApiBaseUrl } from './appUrl';

export { femaleImg, maleImg };

export const DEFAULT_PATIENT_AVATAR = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200"><rect width="320" height="200" fill="%23ffffff"/><circle cx="160" cy="78" r="44" fill="%23cbd5e1"/><path d="M72 200c0-48.6 39.4-88 88-88s88 39.4 88 88z" fill="%2394a3b8"/></svg>`;

/**
 * Determines whether a doctor is female based on gender field, titles, or name patterns.
 */
export function isFemaleDoctor(
  doctor?: { name?: string | null; gender?: string | null } | null,
): boolean {
  if (!doctor) return false;

  // 1. Explicit gender field
  const g = doctor.gender?.toString().trim().toUpperCase();
  if (g === 'FEMALE') return true;
  if (g === 'MALE') return false;

  // 2. Salutation / prefix checks in doctor name
  const name = doctor.name?.trim() || '';
  if (/\b(mrs|ms|miss|smt)\b/i.test(name)) {
    return true;
  }

  // 3. Common female first names / components in healthcare
  const femalePattern =
    /\b(bharathi|kavitha|priya|shanti|lakshmi|meera|revathi|deepa|swathi|divya|pooja|sneha|malathi|gayathri|anitha|sunita|geetha|radhika|preethi|nisha|rekha|anita|ananya|aarthi|shilpa|mary|sarah|emily|jessica|jennifer|laura|lisa|rachel|maria|aishwarya|anuradha|bhavani|chitra|durga|harini|indira|jaya|kamala|kalyani|lalitha|madhavi|nandini|padma|pavithra|radha|sandhya|sarada|saranya|shobha|sowmya|sudha|sumathi|tara|uma|usha|vanitha|varalakshmi|vasantha|vidya|vijaya|yamuna)\b/i;

  return femalePattern.test(name);
}

/**
 * Returns the API origin (protocol + host + port) when configured with an absolute URL,
 * or empty string when relative (e.g. in local Vite dev proxy).
 */
export function getApiOrigin(): string {
  const raw =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) ||
    api?.defaults?.baseURL ||
    getApiBaseUrl() ||
    '';

  const trimmed = String(raw).trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.origin;
    } catch {
      return trimmed.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
    }
  }

  return '';
}

function getActiveAuthToken(): string {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return '';
  const isClientContext =
    window.location.pathname.startsWith('/portal') ||
    window.location.pathname.startsWith('/client');
  const clientToken =
    localStorage.getItem('labClientToken') || localStorage.getItem('clientPortalToken') || '';
  const adminToken = localStorage.getItem('adminToken') || '';
  return isClientContext ? (clientToken || adminToken) : (adminToken || clientToken);
}

function appendTokenToProxyUrl(url: string): string {
  if (
    !/\/api\/(?:proxy\/image|patients\/proxy-image|profile\/media-proxy|[a-z0-9_-]+\/storage\/)/i.test(
      url,
    )
  ) {
    return url;
  }
  if (/[?&]token=/i.test(url)) return url;
  const token = getActiveAuthToken();
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

/**
 * Ensures an API endpoint path (like /api/proxy/image) resolves against the absolute
 * API host origin when running in production/live environments.
 */
export function toApiUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return appendTokenToProxyUrl(path);
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const origin = getApiOrigin();
  const full = origin ? `${origin}${cleanPath}` : cleanPath;
  return appendTokenToProxyUrl(full);
}

/**
 * Resolves an image URL, routing unsigned AWS S3 URLs or proxied storage endpoints
 * through the live backend API proxy, avoiding 403 Forbidden, CORS, and cross-origin issues.
 */
export function resolveImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string' || !url.trim()) return null;
  const trimmed = url.trim();
  if (trimmed === 'null' || trimmed === 'undefined') {
    return null;
  }
  // Bare email address without URL scheme or path is not an image
  if (
    trimmed.includes('@') &&
    !trimmed.startsWith('http://') &&
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('/') &&
    !trimmed.startsWith('data:')
  ) {
    return null;
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  // Normalize absolute localhost backend URLs to relative /uploads or /api paths so dev server proxies them
  const normalizedUrl = trimmed.replace(/^https?:\/\/localhost:\d+\/(uploads|api|branding)\//i, '/$1/');

  // Already an absolute proxy URL (production API origin): use it as is. Its
  // query string can contain "amazonaws.com", which must not wrap it again.
  if (/^https?:\/\/[^/?#]+\/api\/(?:proxy\/image|patients\/proxy-image)(?:[?#]|$)/i.test(normalizedUrl)) {
    return normalizedUrl;
  }
  // If already proxied, ensure full API origin if relative
  if (
    normalizedUrl.startsWith('/api/proxy/image') || normalizedUrl.startsWith('api/proxy/image') ||
    trimmed.startsWith('/api/patients/proxy-image')
  ) {
    const normalized = normalizedUrl.startsWith('/') ? normalizedUrl : `/${normalizedUrl}`;
    return toApiUrl(normalized);
  }
  // Convert legacy storage URLs to proxy endpoint
  if (
    normalizedUrl.startsWith('/api/medical-records/storage/') ||
    normalizedUrl.startsWith('/api/staff/storage/')
  ) {
    const rawKey = normalizedUrl.replace(/^\/api\/[a-z0-9_-]+\/storage\//i, '');
    return toApiUrl(`/api/proxy/image?key=${encodeURIComponent(decodeURIComponent(rawKey))}`);
  }
  // External share links are not fetched through backend SSRF proxy
  if (trimmed.includes('share.google') || trimmed.includes('drive.google.com')) {
    return trimmed;
  }
  // Direct S3 / Cloudflare storage keys (e.g. uploads/patient-profiles/... or avatars/...)
  if (
    trimmed.startsWith('uploads/') ||
    trimmed.startsWith('patient-profiles/') ||
    trimmed.startsWith('avatars/')
  ) {
    return toApiUrl(`/api/proxy/image?key=${encodeURIComponent(trimmed)}`);
  }
  // Route unsigned S3 or Cloudflare R2 URLs through image proxy to avoid CORS or 403 AccessDenied
  if (
    (normalizedUrl.includes('amazonaws.com') || trimmed.includes('r2.cloudflarestorage.com')) &&
    !normalizedUrl.includes('X-Amz-Signature')
  ) {
    return toApiUrl(`/api/proxy/image?url=${encodeURIComponent(normalizedUrl)}`);
  }
  // Legacy local paths (/uploads/..., /branding/...): files now live only in object
  // storage and the backend no longer serves /uploads statically, so stream them
  // through the authenticated storage proxy by key.
  if (normalizedUrl.startsWith('/uploads/') || normalizedUrl.startsWith('/branding/')) {
    return toApiUrl(`/api/proxy/image?key=${encodeURIComponent(normalizedUrl.replace(/^\/+/, ''))}`);
  }
  // API routes resolve against the API origin
  if (normalizedUrl.startsWith('/api/')) {
    return toApiUrl(normalizedUrl);
  }
  // Bare storage keys without leading slash (e.g. 'uploads/prescription_templates/...', 'branding/...', etc.)
  if (
    normalizedUrl.startsWith('uploads/') ||
    normalizedUrl.startsWith('branding/') ||
    normalizedUrl.startsWith('prescriptions/') ||
    normalizedUrl.startsWith('doctors/')
  ) {
    return toApiUrl(`/api/proxy/image?key=${encodeURIComponent(normalizedUrl)}`);
  }
  return normalizedUrl;
}

/**
 * Returns maleimg or femaleimg based on doctor profile.
 */
export function getDoctorDefaultAvatar(
  doctor?: { name?: string | null; gender?: string | null } | null,
): string {
  return isFemaleDoctor(doctor) ? femaleImg : maleImg;
}
