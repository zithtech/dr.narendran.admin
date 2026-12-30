import axios, {
  type AxiosAdapter,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';

import { PERMISSION_DENIED_EVENT } from '@/lib/permissionEvents';
import { forgetRecentLoads } from '@/lib/recentLoads';
import { API_BASE_URL } from '@/shared/config/env';

import { clearMediaTokens } from './mediaAuth';
import {
  isLabClientRoute,
  isPartnerPortalRoute,
  type PortalSession,
  SESSION_TOKEN_KEYS,
} from './portalScope';

const api = axios.create({
  // Resolved by utils/appUrl via env.ts (production falls back to same-origin
  // '/api', never localhost).
  baseURL: API_BASE_URL,
});

function readStoredToken(key: string): string | null {
  const val = localStorage.getItem(key);
  if (!val || val === 'null' || val === 'undefined') {
    return null;
  }
  return val;
}

/**
 * Whether a refused request was sent by a login that is no longer the current
 * one: its answer came after a sign-out or an account switch, and must not sign
 * out whoever is signed in now.
 */
function isFromEarlierLogin(headers: unknown, session: PortalSession): boolean {
  const sent = AxiosHeaders.from((headers ?? {}) as AxiosHeaders).get('Authorization');
  if (typeof sent !== 'string' || !sent) return false;
  return sent !== `Bearer ${readStoredToken(SESSION_TOKEN_KEYS[session]) ?? ''}`;
}

// Request interceptor for adding the auth token strictly scoped to the active portal/endpoint
api.interceptors.request.use(
  (config) => {
    const pathname = window.location.pathname;
    const requestUrl = String(config.url || '');

    const labToken = readStoredToken('labClientToken');
    const partnerToken = readStoredToken('clientPortalToken');
    const adminToken = readStoredToken('adminToken');

    let token: string | null = null;
    if (requestUrl.includes('lab-portal')) {
      token = labToken;
    } else if (isPartnerPortalRoute(pathname)) {
      token = partnerToken;
    } else if (isLabClientRoute(pathname)) {
      token = labToken;
    } else {
      token = adminToken;
    }

    if (token) {
      config.headers.set('Authorization', `Bearer ${token}`);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

/**
 * A GET asked for again while the same one is still on its way shares that
 * request instead of sending another. Pages and drawers load in effects, and an
 * effect can run twice in a row (React's StrictMode does this on purpose in
 * development, and a remount does it anywhere): without this, each run showed up
 * as a duplicate call in the Network tab. Same URL, query and login only; a GET
 * with an abort signal or a non-JSON body (files, blobs) is always sent.
 * Each caller gets its own copy of the data, so one cannot change another's.
 */
export function sharingGets(send: AxiosAdapter): AxiosAdapter {
  const inFlight = new Map<string, Promise<AxiosResponse>>();
  const keyOf = (config: InternalAxiosRequestConfig): string | null => {
    if ((config.method ?? 'get').toLowerCase() !== 'get') return null;
    if (config.signal || (config.responseType && config.responseType !== 'json')) return null;
    const auth = AxiosHeaders.from(config.headers).get('Authorization');
    return JSON.stringify([axios.getUri(config), typeof auth === 'string' ? auth : '']);
  };
  return (config) => {
    const key = keyOf(config);
    if (key === null) return send(config);
    const pending = inFlight.get(key);
    if (pending) {
      return pending.then((response) => ({
        ...response,
        config,
        data: structuredClone(response.data) as unknown,
      }));
    }
    const request = send(config).finally(() => inFlight.delete(key));
    inFlight.set(key, request);
    return request;
  };
}

api.defaults.adapter = sharingGets(axios.getAdapter(api.defaults.adapter));

// Response interceptor for handling errors globally
api.interceptors.response.use(
  (response) => {
    // A save, edit or delete can change the lists forms keep (lib/recentLoads).
    if ((response.config.method ?? 'get').toLowerCase() !== 'get') forgetRecentLoads();
    return response;
  },
  (error) => {
    // Refused for lack of permission: this account's access may have changed since it
    // was last loaded, so PermissionContext checks it again. Not for the permission
    // requests themselves, which would only ask again.
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 403 &&
      !String(error.config?.url ?? '').includes('rbac/')
    ) {
      window.dispatchEvent(new Event(PERMISSION_DENIED_EVENT));
    }
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = String(error.config?.url || '');
      const errorMsg = String(
        (error.response?.data as { error?: string } | undefined)?.error || '',
      );

      if (
        requestUrl.includes('auth/login') ||
        (requestUrl.includes('auth/change-password') &&
          errorMsg.toLowerCase().includes('current password'))
      ) {
        return Promise.reject(error);
      }

      const pathname = window.location.pathname;
      const onLabRoute = isLabClientRoute(pathname);
      const onPartnerRoute = isPartnerPortalRoute(pathname);
      const isClientContext = onLabRoute || onPartnerRoute;

      if (isClientContext) {
        if (onLabRoute) {
          if (!requestUrl.includes('lab-portal')) {
            return Promise.reject(error);
          }
          if (isFromEarlierLogin(error.config?.headers, 'lab')) return Promise.reject(error);
          localStorage.removeItem('labClientToken');
          clearMediaTokens('lab');
        } else {
          if (requestUrl.includes('lab-portal')) {
            return Promise.reject(error);
          }
          if (isFromEarlierLogin(error.config?.headers, 'partner')) return Promise.reject(error);
          localStorage.removeItem('clientPortalToken');
          clearMediaTokens('partner');
        }
        if (pathname !== '/client/login') {
          window.location.assign('/client/login');
        }
      } else {
        if (requestUrl.includes('lab-portal') || requestUrl.includes('client-portals')) {
          return Promise.reject(error);
        }
        if (isFromEarlierLogin(error.config?.headers, 'admin')) return Promise.reject(error);
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminUserId');
        clearMediaTokens('admin');
        if (window.location.pathname !== '/login') {
          window.location.assign('/login');
        }
      }
    }

    return Promise.reject(error);
  },
);

export default api;
