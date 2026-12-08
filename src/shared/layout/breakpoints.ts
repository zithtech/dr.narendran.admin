import { useCallback, useSyncExternalStore } from 'react';

/**
 * The single source of truth for responsive breakpoints (mobile-first, min-width).
 *
 * The same values are declared for Tailwind in `src/styles/index.css` (`--breakpoint-*`),
 * handed to Ant Design through `ANTD_SCREEN_TOKENS` (so `Grid.useBreakpoint()` and
 * `<Col md={…}>` agree with Tailwind's `md:`), and mirrored by the media queries in
 * `src/styles/ui.css`. Change them here and in those two places together.
 */
export const BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
} as const;

export type BreakpointKey = keyof typeof BREAKPOINTS;

/** Ant Design theme tokens; antd derives its *Min / *Max screen tokens from these. */
export const ANTD_SCREEN_TOKENS = {
  screenSM: BREAKPOINTS.sm,
  screenMD: BREAKPOINTS.md,
  screenLG: BREAKPOINTS.lg,
  screenXL: BREAKPOINTS.xl,
  screenXXL: BREAKPOINTS['2xl'],
} as const;

/** Media query matching viewports narrower than `bp` (the complement of Tailwind's `bp:`). */
export const belowQuery = (bp: BreakpointKey) => `(max-width: ${BREAKPOINTS[bp] - 0.02}px)`;

/**
 * Subscribes to a media query. Reads synchronously on first render (no layout flash).
 * Where matchMedia is unavailable it reports `false`, so phrase queries as
 * "below X" to make the desktop layout the fallback.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => undefined;
      }
      const mql = window.matchMedia(query);
      mql?.addEventListener?.('change', onChange);
      return () => mql?.removeEventListener?.('change', onChange);
    },
    [query],
  );
  const getSnapshot = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? Boolean(window.matchMedia(query)?.matches)
      : false;
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** True while the viewport is narrower than the given breakpoint. */
export function useIsBelow(bp: BreakpointKey): boolean {
  return useMediaQuery(belowQuery(bp));
}
