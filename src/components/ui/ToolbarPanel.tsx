import { RotateCcw, Search } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from './primitives';

export interface ToolbarPanelGroup {
  id: string;
  label: string;
  /** Shown at the right, e.g. "3/4". */
  count?: string | undefined;
}

/**
 * Frame shared by the workspace toolbar popups (Columns, More filters): title and
 * main action, search, groups on the left, the group's items, and a footer.
 */
export function ToolbarPanel({
  title,
  subtitle,
  action,
  query,
  onQueryChange,
  searchPlaceholder,
  groups,
  activeGroup,
  onGroupChange,
  resetLabel,
  onReset,
  canReset,
  footer,
  sideBySide = false,
  children,
}: {
  title: string;
  subtitle: string;
  action: ReactNode;
  query: string;
  onQueryChange: (query: string) => void;
  searchPlaceholder: string;
  groups: ToolbarPanelGroup[];
  /** Null while a search shows matches from every group. */
  activeGroup: string | null;
  onGroupChange: (id: string) => void;
  resetLabel: string;
  onReset: () => void;
  canReset: boolean;
  footer: ReactNode;
  /** Keeps the groups on the left on phones too, instead of in a row above the items. */
  sideBySide?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex shrink-0 items-start justify-between gap-3 px-3.5 pt-3 pb-2">
        <div className="min-w-0">
          <h2 className="text-[13px] font-bold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-[11.5px] text-slate-500">{subtitle}</p>
        </div>
        {action}
      </div>

      <div className="relative shrink-0 border-b border-slate-100 px-3 pb-2.5">
        <Search
          size={14}
          className="pointer-events-none absolute top-[9px] left-6 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="h-8 w-full rounded-lg border border-slate-200 bg-white pr-2 pl-9 text-base text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none md:text-xs"
        />
      </div>

      <div
        className={cx('flex h-[340px] min-h-0 shrink', sideBySide ? 'flex-row' : 'flex-col sm:flex-row')}
      >
        <div
          className={cx(
            'flex shrink-0 gap-1 border-slate-100 bg-slate-50/60 p-2 sm:w-44',
            sideBySide
              ? 'w-40 flex-col overflow-y-auto border-r'
              : 'overflow-x-auto max-sm:border-b sm:flex-col sm:overflow-y-auto sm:border-r',
          )}
        >
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={activeGroup === g.id}
              onClick={() => onGroupChange(g.id)}
              className={cx(
                'flex shrink-0 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors',
                activeGroup === g.id
                  ? 'bg-blue-50 font-semibold text-blue-700'
                  : 'text-slate-700 hover:bg-slate-100',
              )}
            >
              <span className="truncate">{g.label}</span>
              {g.count !== undefined && (
                <span className="text-[11px] text-slate-500 tabular-nums">{g.count}</span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={onReset}
            disabled={!canReset}
            className={cx(
              'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent',
              sideBySide ? 'mt-auto' : 'sm:mt-auto',
            )}
          >
            <RotateCcw size={12} aria-hidden="true" />
            {resetLabel}
          </button>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2.5">
          {children}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-slate-100 px-3.5 py-2 text-[11.5px] text-slate-500">
        {footer}
      </div>
    </>
  );
}

/** Blue button at the top right of a panel. */
export const panelActionClass =
  'inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-blue-600';

/** Checkbox / radio look shared by the panels. */
export const panelCheckClass =
  'h-4 w-4 shrink-0 cursor-pointer accent-blue-600 disabled:cursor-not-allowed';
