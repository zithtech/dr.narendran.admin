import { useEffect, useState } from 'react';

import api from '../utils/api';

/** Hospital branding from settings/public-branding, which needs no session. */
export interface PublicBranding {
  firstName: string;
  lastName: string;
  fullName: string;
  /** The saved logo URL, as other pages store it. */
  logoUrl: string;
  /** A link the signed-out login pages can show ('' = use the default logo). */
  logoDisplayUrl: string;
}

/** The display link is signed for 15 minutes: fetch again well before that. */
const MAX_AGE_MS = 10 * 60 * 1000;
let cached: { at: number; request: Promise<PublicBranding | null> } | null = null;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** One request for every login page shown in a row; a failed one is retried next time. */
export function fetchPublicBranding(): Promise<PublicBranding | null> {
  if (cached && Date.now() - cached.at < MAX_AGE_MS) return cached.request;
  const request = Promise.resolve(api.get<Partial<PublicBranding>>('settings/public-branding'))
    .then((res) => {
      const data = res?.data ?? {};
      return {
        firstName: text(data.firstName),
        lastName: text(data.lastName),
        fullName: text(data.fullName),
        logoUrl: text(data.logoUrl),
        logoDisplayUrl: text(data.logoDisplayUrl),
      };
    })
    .catch(() => {
      cached = null;
      return null;
    });
  cached = { at: Date.now(), request };
  return request;
}

/** Forget the cached branding, e.g. after the logo was changed in another tab. */
export function clearPublicBrandingCache(): void {
  cached = null;
}

/**
 * The public branding: undefined while it loads, null when it could not be loaded.
 * Refetched when the logo or names change (in this tab or another).
 */
export function usePublicBranding(): PublicBranding | null | undefined {
  const [branding, setBranding] = useState<PublicBranding | null | undefined>(undefined);

  useEffect(() => {
    let ignore = false;
    const load = () => {
      void fetchPublicBranding().then((result) => {
        if (!ignore) setBranding(result);
      });
    };
    const reload = () => {
      clearPublicBrandingCache();
      load();
    };
    load();
    // Pages that stay open get a fresh link before the old one expires.
    const timer = window.setInterval(reload, MAX_AGE_MS);
    window.addEventListener('admin-logo-changed', reload);
    window.addEventListener('admin-settings-changed', reload);
    window.addEventListener('storage', reload);
    return () => {
      ignore = true;
      window.clearInterval(timer);
      window.removeEventListener('admin-logo-changed', reload);
      window.removeEventListener('admin-settings-changed', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  return branding;
}
