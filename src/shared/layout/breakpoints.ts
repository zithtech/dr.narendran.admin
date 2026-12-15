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

/**
 * Ant Design screen tokens. antd 6 does NOT derive the *Min / *Max tokens from
 * overridden screen values - it keeps its own defaults (e.g. screenXXLMin 1600)
 * and then validates screenMin <= screen <= screenMax <= nextMin, throwing at
 * render ("screenXXLMin<=screenXXL fails"). So every token is set here.
 * XS (480) and XXXL (1920) keep antd's defaults.
 */
const ANTD_XS = 480;
const ANTD_XXXL = 1920;

export const ANTD_SCREEN_TOKENS = {
  screenXS: ANTD_XS,
  screenXSMin: ANTD_XS,
  screenXSMax: BREAKPOINTS.sm - 1,
  screenSM: BREAKPOINTS.sm,
  screenSMMin: BREAKPOINTS.sm,
  screenSMMax: BREAKPOINTS.md - 1,
  screenMD: BREAKPOINTS.md,
  screenMDMin: BREAKPOINTS.md,
  screenMDMax: BREAKPOINTS.lg - 1,
  screenLG: BREAKPOINTS.lg,
  screenLGMin: BREAKPOINTS.lg,
  screenLGMax: BREAKPOINTS.xl - 1,
  screenXL: BREAKPOINTS.xl,
  screenXLMin: BREAKPOINTS.xl,
  screenXLMax: BREAKPOINTS['2xl'] - 1,
  screenXXL: BREAKPOINTS['2xl'],
  screenXXLMin: BREAKPOINTS['2xl'],
  screenXXLMax: ANTD_XXXL - 1,
  screenXXXL: ANTD_XXXL,
  screenXXXLMin: ANTD_XXXL,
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
