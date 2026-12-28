import { useEffect, useState } from 'react';

import api from '../utils/api';

/**
 * The lab's own Client Portal logo, set in the Client Portal (Administration →
 * Settings). Separate from the Admin App logo, and from every other lab's.
 */
export interface ClientPortalLogo {
  /** A short-lived link the page can show ('' = the Client Portal's default logo). */
  logoDisplayUrl: string;
}

/** Sent after the logo is uploaded or reset, so open pages show the new one. */
export const CLIENT_PORTAL_LOGO_CHANGED = 'client-portal-logo-changed';

/**
 * The lab last signed in to the Client Portal on this device. Kept after sign-out
 * so the login and password pages can show that lab's logo.
 */
export const CLIENT_PORTAL_LAST_LAB_KEY = 'clientPortalLastLabId';

/** The display link is signed for 15 minutes: fetch again well before that. */
const MAX_AGE_MS = 10 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stored(key: string): string {
  try {
    return (localStorage.getItem(key) ?? '').trim();
  } catch {
    return '';
  }
}

/** Remembers the lab that just signed in, for the signed-out pages. */
export function rememberClientPortalLab(labId: unknown): void {
  if (typeof labId === 'string' && UUID.test(labId)) {
    localStorage.setItem(CLIENT_PORTAL_LAST_LAB_KEY, labId);
  }
}

/**
 * Where the logo comes from: 'session' inside the portal (the signed-in lab's),
 * 'signedOut' on the login and password pages (the lab last signed in here). The
 * signed-out pages never use the session, so a stale one cannot send them away.
 */
export type ClientPortalLogoSource = 'session' | 'signedOut';

/** The lab's logo link, or null for the default logo. */
export async function fetchClientPortalLogo(
  source: ClientPortalLogoSource,
): Promise<ClientPortalLogo | null> {
  const lastLab = stored(CLIENT_PORTAL_LAST_LAB_KEY);
  const url =
    source === 'session'
      ? 'lab-portal/settings/logo'
      : UUID.test(lastLab)
        ? `lab-portal/branding/${lastLab}`
        : '';
  if (!url) return null;
  try {
    const res = await api.get<Partial<ClientPortalLogo>>(url);
    const link = res?.data?.logoDisplayUrl;
    return { logoDisplayUrl: typeof link === 'string' ? link.trim() : '' };
  } catch {
    return null;
  }
}

/**
 * The Client Portal logo: undefined while it loads, null for the default logo.
 * Reloaded when the logo changes and before its link expires.
 */
export function useClientPortalLogo(
  source: ClientPortalLogoSource,
  enabled = true,
): ClientPortalLogo | null | undefined {
  const [logo, setLogo] = useState<ClientPortalLogo | null | undefined>(enabled ? undefined : null);

  useEffect(() => {
    if (!enabled) return undefined;
    let ignore = false;
    const load = () => {
      void fetchClientPortalLogo(source).then((result) => {
        if (!ignore) setLogo(result);
      });
    };
    load();
    const timer = window.setInterval(load, MAX_AGE_MS);
    window.addEventListener(CLIENT_PORTAL_LOGO_CHANGED, load);
    return () => {
      ignore = true;
      window.clearInterval(timer);
      window.removeEventListener(CLIENT_PORTAL_LOGO_CHANGED, load);
    };
  }, [source, enabled]);

  return logo;
}
