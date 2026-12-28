import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from './primitives';

export interface PageHeaderProps {
  overline?: string | undefined;
  title: string;
  subtitle?: string | undefined;
  icon?: LucideIcon | undefined;
  /** Small muted text shown beside the actions on large screens (e.g. "Last synced…"). */
  meta?: ReactNode;
  /** Secondary actions (refresh, view toggle, export…). One scrollable row on phones. */
  actions?: ReactNode;
  /** The primary call to action. Full width on phones, inline from md up. */
  primaryAction?: ReactNode;
  /** Rendered after the primary action (rarely needed). */
  trailing?: ReactNode;
  className?: string;
}

/**
 * Shared page header for list pages.
 *
 * - < md: title, then secondary actions in one horizontally scrollable row (no
 *   uneven wrapping), then the primary action as a full-width button.
 * - ≥ md: title on the left, every action inline on the right (wraps neatly when
 *   space runs out).
 */
export function PageHeader({
  overline,
  title,
  subtitle,
  icon: Icon,
  meta,
  actions,
  primaryAction,
  trailing,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cx(
        // ui-busy-keep: the title and Refresh stay readable while the page shows its skeleton.
        'ui-busy-keep flex w-full min-w-0 flex-col flex-wrap gap-3 py-1 md:flex-row md:items-start md:justify-between md:gap-x-6',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col md:flex-[1_1_260px]">
        {overline && (
          <span className="mb-0.5 truncate text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            {overline}
          </span>
        )}
        <div className="flex min-w-0 items-center gap-2">
          {Icon && (
            <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-blue-50 p-1 text-blue-600">
              <Icon size={16} strokeWidth={2.2} aria-hidden="true" />
            </span>
          )}
          <h1 className="truncate text-lg leading-tight font-bold tracking-tight text-slate-900 sm:text-xl">
            {title}
          </h1>
        </div>
        {subtitle && (
          <p className="mt-1 max-w-2xl text-xs leading-normal font-normal break-words text-slate-500">
            {subtitle}
          </p>
        )}
      </div>

      {[actions, primaryAction, trailing, meta].some(Boolean) && (
        <div className="flex w-full min-w-0 flex-col gap-2 md:w-auto md:max-w-full md:flex-row md:flex-wrap md:items-center md:justify-end md:pt-0.5">
          {[actions, meta].some(Boolean) && (
            <div
              className="ui-page-actions ui-scroll-x -mx-1 flex min-w-0 flex-nowrap items-center gap-2 px-1 py-0.5 md:mx-0 md:flex-wrap md:justify-end md:overflow-visible md:p-0"
              role="toolbar"
              aria-label={`${title} actions`}
            >
              {meta && (
                <span className="mr-1 hidden shrink-0 text-[11px] font-medium whitespace-nowrap text-slate-500 lg:inline-block">
                  {meta}
                </span>
              )}
              {actions}
            </div>
          )}
          {primaryAction && (
            <div className="ui-page-primary flex w-full md:w-auto">{primaryAction}</div>
          )}
          {trailing}
        </div>
      )}
    </header>
  );
}

/** Shared button styles so every list page's header looks identical. */
export const headerButtonClass = {
  /** Square icon-only button (refresh…). */
  icon: 'ui-header-btn ui-tap inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
  /** Bordered secondary button with icon + label. */
  secondary:
    'ui-header-btn ui-tap inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold whitespace-nowrap text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
  /** Filled primary button: full width on phones (inside PageHeader). */
  primary:
    'ui-tap inline-flex h-8 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold whitespace-nowrap text-white shadow-2xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 md:w-auto',
} as const;
