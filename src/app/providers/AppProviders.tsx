import { QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider } from 'antd';
import { type ReactNode, useState } from 'react';

import { PermissionProvider } from '@/context/PermissionContext';
import { createQueryClient } from '@/shared/api/queryClient';
import { ErrorBoundary } from '@/shared/components/ErrorBoundary';
import { ANTD_SCREEN_TOKENS } from '@/shared/layout/breakpoints';

interface Props {
  children: ReactNode;
}

/**
 * Every app-wide provider, composed in one place so main.tsx stays a
 * three-line entrypoint and tests can wrap components in the same stack.
 *
 * Order matters: ErrorBoundary is outermost so it still catches a crash thrown
 * while a provider below it is initialising.
 */
/**
 * Popups (selects, date pickers, tooltips) opened from a drawer are placed inside that
 * drawer, so they take its teal accent; everywhere else they go to the page body as before.
 */
const popupContainer = (trigger?: HTMLElement): HTMLElement =>
  trigger?.closest<HTMLElement>('.ant-drawer, .ui-overlay.is-drawer, .ui-drawer') ?? document.body;

export function AppProviders({ children }: Props) {
  // `useState` rather than a module-level `createQueryClient()` call: a
  // module-level client is shared by every test file in the same process and
  // leaks cached data between tests. This gives one client per mount, created
  // once and never recreated on re-render.
  const [queryClient] = useState(createQueryClient);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ConfigProvider
          getPopupContainer={popupContainer}
          theme={{
            token: {
              // Mirrors --ui-primary / --ui-font in src/styles/ui.css.
              colorPrimary: '#1f63e0',
              fontFamily: "'Inter', system-ui, sans-serif",
              borderRadius: 8,
              // Same breakpoints as Tailwind (src/shared/layout/breakpoints.ts).
              ...ANTD_SCREEN_TOKENS,
            },
          }}
        >
          <AntApp>
            <PermissionProvider>{children}</PermissionProvider>
          </AntApp>
        </ConfigProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
