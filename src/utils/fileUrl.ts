import { message } from 'antd';

import api from './api';

/**
 * Opening and downloading protected files.
 *
 * Files behind the API are fetched with the Authorization header (added by the
 * `api` client) and shown from a blob. The login token must never be put in a
 * URL: URLs end up in browser history, server logs and proxy logs.
 */

/** API routes that stream files and need a login. */
const PROTECTED_PATH = /^\/api\/(?:medical-records|prescriptions|staff|proxy\/image)(?:\/|$)/;

/** How long a blob URL stays valid after it was handed to a tab or a download. */
const BLOB_URL_LIFETIME_MS = 60_000;

/**
 * Types that cannot run script. A blob URL has this app's origin, so an HTML or
 * SVG upload opened from one could read the session; those are downloaded instead.
 */
const SAFE_INLINE_TYPE = /^(?:application\/pdf|text\/plain|image\/(?:png|jpe?g|webp|gif|bmp))\s*(?:;|$)/i;

/**
 * The path to request through `api` when `url` is a protected API file, else
 * null. Only the path is kept, so the token is only ever sent to our own API.
 */
function toApiRequestPath(url: string): string | null {
  const isAbsolute = /^https?:\/\//i.test(url);
  if (!isAbsolute && !url.startsWith('/api/')) return null;
  try {
    const parsed = new URL(url, window.location.origin);
    if (isAbsolute && !PROTECTED_PATH.test(parsed.pathname)) return null;
    // Links saved by older versions may still carry a login token.
    if (parsed.searchParams.has('token')) parsed.searchParams.delete('token');
    return parsed.pathname.slice('/api'.length) + parsed.search;
  } catch {
    return null;
  }
}

export function isProtectedFileUrl(url?: string | null): boolean {
  return Boolean(url && toApiRequestPath(url.trim()));
}

/** Fetches a protected API file with the Authorization header. */
export async function fetchProtectedFile(url: string): Promise<Blob> {
  const path = toApiRequestPath(url.trim());
  if (!path) throw new Error('Not a protected API file.');
  const res = await api.get<Blob>(path, { responseType: 'blob' });
  return res.data;
}

/** A readable reason for a failed document request (the API answers { error, code }). */
export async function describeDocumentError(err: unknown): Promise<string> {
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
  if (!response) return 'Could not reach the server to load this document. Check your connection and try again.';
  let reason = '';
  const data = response.data;
  try {
    const parsed: unknown = data instanceof Blob ? JSON.parse(await data.text()) : data;
    if (parsed && typeof parsed === 'object') {
      const body = parsed as { error?: unknown; message?: unknown };
      const text = body.error ?? body.message;
      reason = typeof text === 'string' ? text : '';
    }
  } catch {
    // Not JSON: fall back to the status below.
  }
  if (reason) return reason;
  switch (response.status) {
    case 403:
      return 'You do not have permission to view this document.';
    case 404:
      return 'This document could not be found.';
    case 409:
      return 'This document is not stored in S3 and requires migration to S3 before it can be opened.';
    default:
      return 'The document could not be loaded from storage. Please try again.';
  }
}

function saveBlob(blob: Blob, fileName: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), BLOB_URL_LIFETIME_MS);
}

/** Opens a file in a new tab. Shows a message when it cannot be loaded. */
export async function openFile(rawUrl?: string | null, fileName = 'document'): Promise<void> {
  const url = rawUrl?.trim();
  if (!url) return;
  if (!isProtectedFileUrl(url)) {
    // Pre-signed S3 links and other public files need no login.
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }

  // Opened before the request: browsers block a tab opened after an await.
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const blob = await fetchProtectedFile(url);
    if (!tab || !SAFE_INLINE_TYPE.test(blob.type)) {
      tab?.close();
      saveBlob(blob, fileName);
      return;
    }
    const blobUrl = URL.createObjectURL(blob);
    tab.location.href = blobUrl;
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), BLOB_URL_LIFETIME_MS);
  } catch (err) {
    tab?.close();
    void message.error(await describeDocumentError(err));
  }
}

/** Downloads a file. Shows a message when it cannot be loaded. */
export async function downloadFile(rawUrl?: string | null, fileName = 'document'): Promise<void> {
  const url = rawUrl?.trim();
  if (!url) return;
  if (!isProtectedFileUrl(url)) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  try {
    saveBlob(await fetchProtectedFile(url), fileName);
  } catch (err) {
    void message.error(await describeDocumentError(err));
  }
}

const SIGNED_STORAGE_URL = /[?&](?:X-Amz-Signature|X-Amz-Credential)=/i;
const STORAGE_HOST = /^https?:\/\/[^/?#]*(?:\.amazonaws\.com|\.cloudflarestorage\.com)(?:[/?#]|$)/i;

/**
 * Resolves a stored document reference (an S3 key, a storage URL or an API
 * path) to a URL for openFile / downloadFile / fetchProtectedFile, without
 * building a direct bucket URL. The result never carries a login token: those
 * helpers send the Authorization header instead.
 *
 * - Bare keys and unsigned bucket URLs go through the authenticated
 *   /api/proxy/image route, which checks the caller may read that key and
 *   serves it from the private bucket.
 * - Presigned URLs from the backend, API paths, data: and blob: URLs keep
 *   working as before.
 */
export function resolveStoredDocumentUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;
  if (trimmed.startsWith('/api/') || /^https?:\/\/[^?#]*\/api\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    if (STORAGE_HOST.test(trimmed) && !SIGNED_STORAGE_URL.test(trimmed)) {
      return `/api/proxy/image?url=${encodeURIComponent(trimmed)}`;
    }
    return trimmed;
  }
  return `/api/proxy/image?key=${encodeURIComponent(trimmed.replace(/^\/+/, ''))}`;
}
