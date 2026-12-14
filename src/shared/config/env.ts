/**
 * Typed, validated access to environment configuration.
 *
 * Only `VITE_`-prefixed variables reach the client - Vite refuses to expose
 * anything else, which is the guardrail that stops a server secret being
 * bundled by accident. Nothing in here is secret: everything below ships
 * inside the JS bundle and is readable by anyone who opens devtools.
 */

import { getApiBaseUrl, isRunningLocally } from '@/utils/appUrl';

export type Environment = 'development' | 'staging' | 'production';

/**
 * Resolves API_BASE_URL dynamically based on whether the app is opened locally
 * or in a live production environment.
 */
export const API_BASE_URL: string = getApiBaseUrl();

export const ENVIRONMENT: Environment = isRunningLocally()
  ? 'development'
  : (import.meta.env.VITE_ENVIRONMENT ?? 'production');

export const IS_PRODUCTION = ENVIRONMENT === 'production';

/** Vite's own flag, driven by the build mode rather than our env var. */
export const IS_DEV = import.meta.env.DEV;

/**
 * A production bundle pointed at cleartext http:// would have every request
 * blocked as mixed content the moment the app is served over https. Failing
 * at startup beats shipping a dashboard whose network layer is dead on
 * arrival. Relative URLs and localhost dev origins are exempt.
 */
if (
  IS_PRODUCTION &&
  typeof window !== 'undefined' &&
  window.location?.protocol === 'https:' &&
  API_BASE_URL.startsWith('http://')
) {
  throw new Error(
    `Refusing to start: production build points at cleartext URL "${API_BASE_URL}". Use https://.`,
  );
}

/** Axios defaults to no timeout, which hangs a request forever. */
export const REQUEST_TIMEOUT_MS = 15_000;
