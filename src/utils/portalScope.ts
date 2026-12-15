/**
 * Which login a page belongs to. The admin app hosts three independent
 * sessions - admin, lab client (/client/...) and partner portal (/portal/...) -
 * and each page must only ever use its own. Matching on whole path segments
 * matters: a prefix check would put the admin page /client-portals inside the
 * lab client area.
 */

export type PortalSession = 'admin' | 'lab' | 'partner';

/** localStorage key of each session's token. */
export const SESSION_TOKEN_KEYS: Record<PortalSession, string> = {
  admin: 'adminToken',
  lab: 'labClientToken',
  partner: 'clientPortalToken',
};

function isUnder(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

export function isLabClientRoute(pathname: string): boolean {
  return isUnder(pathname, '/client');
}

export function isPartnerPortalRoute(pathname: string): boolean {
  return isUnder(pathname, '/portal');
}

/** The session that owns the given page. */
export function sessionForPath(pathname: string): PortalSession {
  if (isPartnerPortalRoute(pathname)) return 'partner';
  if (isLabClientRoute(pathname)) return 'lab';
  return 'admin';
}
