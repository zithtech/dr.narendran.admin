import axios from 'axios';

import { API_BASE_URL } from '@/shared/config/env';

const api = axios.create({
  // Required: env.ts throws when VITE_API_BASE_URL is missing, and the build
  // fails before that (vite.config.ts). Never fall back to localhost.
  baseURL: API_BASE_URL,
});

// Request interceptor for adding the auth token
api.interceptors.request.use(
  (config) => {
    const isClientContext =
      window.location.pathname.startsWith('/portal') ||
      window.location.pathname.startsWith('/client');
    const clientToken =
      localStorage.getItem('labClientToken') || localStorage.getItem('clientPortalToken');
    const adminToken = localStorage.getItem('adminToken');

    const token = isClientContext ? (clientToken || adminToken) : (adminToken || clientToken);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for handling errors globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const isClientContext =
        window.location.pathname.startsWith('/portal') ||
        window.location.pathname.startsWith('/client');

      if (isClientContext) {
        localStorage.removeItem('labClientToken');
        localStorage.removeItem('clientPortalToken');
        if (window.location.pathname !== '/client/login') {
          window.location.assign('/client/login');
        }
      } else {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminUserId');
        if (window.location.pathname !== '/login') {
          window.location.assign('/login');
        }
      }
    }

    return Promise.reject(error);
  }
);

export default api;
