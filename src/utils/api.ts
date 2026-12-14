import axios from 'axios';

import { API_BASE_URL } from '@/shared/config/env';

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

function isLabClientRoute(pathname: string): boolean {
  return pathname === '/client' || pathname.startsWith('/client/');
}

function isPartnerPortalRoute(pathname: string): boolean {
  return pathname === '/portal' || pathname.startsWith('/portal/');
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

// Response interceptor for handling errors globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = String(error.config?.url || '');
      const errorMsg = String((error.response?.data as { error?: string } | undefined)?.error || '');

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
          localStorage.removeItem('labClientToken');
        } else {
          if (requestUrl.includes('lab-portal')) {
            return Promise.reject(error);
          }
          localStorage.removeItem('clientPortalToken');
        }
        if (pathname !== '/client/login') {
          window.location.assign('/client/login');
        }
      } else {
        if (requestUrl.includes('lab-portal') || requestUrl.includes('client-portals')) {
          return Promise.reject(error);
        }
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminUserId');
        if (window.location.pathname !== '/login') {
          window.location.assign('/login');
        }
      }
    }

    return Promise.reject(error);
  },
);

export default api;
