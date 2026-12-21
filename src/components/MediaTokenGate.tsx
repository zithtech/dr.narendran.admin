import { type ReactNode, useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import { currentPageSession, getMediaAuthToken } from '../utils/mediaAuth';
import { ensureMediaToken } from '../utils/mediaToken';

/** How often an open page checks that its media token has enough time left. */
const CHECK_EVERY_MS = 5 * 60_000;
/** While the page has no token (a failed fetch), retry sooner: 15s, 30s, 60s ... up to CHECK_EVERY_MS. */
const FIRST_RETRY_MS = 15_000;

/**
 * Pages build image URLs as they render, and those URLs need the session's
 * media token (see utils/mediaAuth). So a signed-in page waits for the first
 * one before rendering (a single quick request; after a failure it renders
 * anyway, and images load without credentials). It is then kept fresh while
 * the page is open; components that build media URLs pick up each new token
 * through hooks/useMediaToken.
 */
export function MediaTokenGate({ children }: { children: ReactNode }) {
  // Re-evaluated on every navigation: a login or a portal switch changes the session.
  useLocation();
  const current = currentPageSession();
  const sessionKey =
    current && current.session !== 'lab' ? `${current.session}:${current.sessionToken}` : null;
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const ready = !sessionKey || settledFor === sessionKey || getMediaAuthToken() !== null;

  useEffect(() => {
    if (!sessionKey) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    let retryMs = FIRST_RETRY_MS;

    // One timer: the regular check, or a shorter backoff while there is no token.
    const check = () => {
      window.clearTimeout(timer);
      void ensureMediaToken().finally(() => {
        if (cancelled) return;
        setSettledFor(sessionKey);
        let delay = CHECK_EVERY_MS;
        if (getMediaAuthToken() === null) {
          delay = retryMs;
          retryMs = Math.min(retryMs * 2, CHECK_EVERY_MS);
        } else {
          retryMs = FIRST_RETRY_MS;
        }
        // Two checks can overlap (timer and tab focus): keep only one timer.
        window.clearTimeout(timer);
        timer = window.setTimeout(check, delay);
      });
    };
    check();

    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', check);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', check);
    };
  }, [sessionKey]);

  return ready ? <>{children}</> : null;
}
