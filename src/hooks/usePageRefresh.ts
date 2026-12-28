import { useCallback, useRef, useState } from 'react';

/** The least time a page shows that it is loading, so a fast answer does not just flicker. */
export const REFRESH_MIN_MS = 700;

/** The work's result, given no sooner than `ms` after it started. */
export async function lastingAtLeast<T>(work: Promise<T>, ms = REFRESH_MIN_MS): Promise<T> {
  const started = Date.now();
  try {
    return await work;
  } finally {
    const rest = ms - (Date.now() - started);
    if (rest > 0) await new Promise((resolve) => window.setTimeout(resolve, rest));
  }
}

/**
 * A Refresh the user asked for. `refreshing` stays true until `load` is done
 * (and for at least REFRESH_MIN_MS); a second click meanwhile does nothing.
 * `refresh` resolves to false when `load` threw, and never rejects.
 *
 * Show it with a HeartbeatLoader first in the page, and `ui-busy-host` plus
 * `is-busy` (while refreshing) on the page's root: the page turns into its
 * skeleton until the data is back (see ui.css).
 */
export function usePageRefresh(load: () => unknown) {
  const [refreshing, setRefreshing] = useState(false);
  const running = useRef(false);

  const refresh = useCallback(async (): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setRefreshing(true);
    try {
      await lastingAtLeast(Promise.resolve().then(load));
      return true;
    } catch {
      return false;
    } finally {
      running.current = false;
      setRefreshing(false);
    }
  }, [load]);

  return { refreshing, refresh };
}
