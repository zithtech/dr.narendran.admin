import { type ReactNode, useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import { currentPageSession, getMediaAuthToken } from '../utils/mediaAuth';
import { ensureMediaToken } from '../utils/mediaToken';

/** How often an open page checks that its media token has enough time left. */
const CHECK_EVERY_MS = 5 * 60_000;

/**
 * Pages build image URLs as they render, and those URLs need the session's
 * media token (see utils/mediaAuth). So a signed-in page waits for the first
 * one before rendering (a single quick request; after a failure it renders
 * anyway, and images load without credentials). It is then kept fresh while
 * the page is open.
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
    void ensureMediaToken().finally(() => {
      if (!cancelled) setSettledFor(sessionKey);
    });
    const refresh = () => {
      void ensureMediaToken();
    };
    const timer = window.setInterval(refresh, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessionKey]);

  return ready ? <>{children}</> : null;
}
