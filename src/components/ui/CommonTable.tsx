import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  ListFilter,
  type LucideIcon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { useIsBelow } from '../../shared/layout/breakpoints';
import { resolveImageUrl, toApiUrl } from '../../utils/doctorAvatar';
import { FilterSheet } from './FilterSheet';
import { headerButtonClass, PageHeader } from './PageHeader';
import { cx } from './primitives';
import { SearchableSelect } from './SearchableSelect';
import { useMediaToken } from '../../hooks/useMediaToken';

/* ─────────────────────────────────────────────────────────────
 * Common Page Header (Matching Image Header)
 * ───────────────────────────────────────────────────────────── */

export interface CommonPageHeaderProps {
  overline?: string;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  syncedLabel?: string;
  loading?: boolean;
  onRefresh?: () => void;
  onExport?: () => void;
  exportLabel?: string;
  onCreate?: () => void;
  createLabel?: string;
  extraActions?: ReactNode;
}

export function CommonPageHeader({
  overline,
  title,
  subtitle,
  icon,
  syncedLabel,
  loading,
  onRefresh,
  onExport,
  exportLabel = 'Export',
  onCreate,
  createLabel = 'Add',
  extraActions,
}: CommonPageHeaderProps) {
  const hasSecondary = [onRefresh, extraActions, onExport].some(Boolean);
  return (
    <PageHeader
      overline={overline}
      title={title}
      subtitle={subtitle}
      icon={icon}
      meta={syncedLabel}
      actions={
        hasSecondary ? (
          <>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Refresh"
                title="Refresh"
                className={headerButtonClass.icon}
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              </button>
            )}

            {extraActions}

            {onExport && (
              <button
                type="button"
                onClick={onExport}
                aria-label={exportLabel}
                title={exportLabel}
                className={headerButtonClass.secondary}
              >
                <FileSpreadsheet size={13} className="text-slate-500" aria-hidden="true" />
                <span className="hidden sm:inline">{exportLabel}</span>
              </button>
            )}
          </>
        ) : undefined
      }
      primaryAction={
        onCreate ? (
          <button type="button" onClick={onCreate} className={headerButtonClass.primary}>
            <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
            <span>{createLabel}</span>
          </button>
        ) : undefined
      }
    />
  );
}

/* ─────────────────────────────────────────────────────────────
 * Common Filter Bar (Matching Image Filter Bar)
 * ───────────────────────────────────────────────────────────── */

export interface FilterTabOption {
  id: string;
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}

export interface FilterDropdownOption {
  id: string;
  label: string;
  allLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; count?: number }[];
}

export interface DateFilterProps {
  dateLabel?: string;
  preset?: string;
  onPresetChange?: (preset: string) => void;
  from?: string;
  onFromChange?: (from: string) => void;
  to?: string;
  onToChange?: (to: string) => void;
  presets?: { value: string; label: string }[];
}

export interface CommonFilterBarProps {
  tabs?: FilterTabOption[];
  dropdowns?: FilterDropdownOption[];
  dateFilter?: DateFilterProps;
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onReset?: () => void;
  hasActiveFilters?: boolean;
  className?: string;
}

export function CommonFilterBar({
  tabs = [],
  dropdowns = [],
  dateFilter,
  search,
  onSearchChange,
  searchPlaceholder = 'Search...',
  onReset,
  hasActiveFilters = false,
  className = '',
}: CommonFilterBarProps) {
  const [sheetRequested, setIsSheetOpen] = useState(false);
  const isBelowMd = useIsBelow('md');
  const sheetId = useId();
  // The sheet is a phone-only affordance: it never shows once the viewport reaches md.
  const isSheetOpen = sheetRequested && isBelowMd;

  const activeDropdownCount =
    dropdowns.filter((d) => Boolean(d.value)).length +
    (dateFilter?.preset && dateFilter.preset !== 'any' ? 1 : 0) +
    (dateFilter?.from || dateFilter?.to ? 1 : 0);
  const hasFilterControls = dropdowns.length > 0 || Boolean(dateFilter);
  const resetEnabled = hasActiveFilters || activeDropdownCount > 0;
  const badgeCount = activeDropdownCount || (hasActiveFilters ? 1 : 0);

  /** Dropdowns + date controls; inline from md up, stacked inside the sheet below. */
  const renderControls = (inSheet: boolean) => {
    const field = (key: string, label: string, control: ReactNode) =>
      inSheet ? (
        <div key={key} className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-slate-600" aria-hidden="true">
            {label}
          </span>
          {control}
        </div>
      ) : (
        <div key={key} className="shrink-0 w-auto min-w-[150px] max-w-full">
          {control}
        </div>
      );
    const dateInputClass = inSheet
      ? 'h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 cursor-pointer'
      : 'bg-transparent text-xs text-slate-700 outline-none w-28 min-w-0 cursor-pointer';

    return (
      <>
        {dropdowns.map((d) =>
          field(
            d.id,
            d.label,
            <SearchableSelect
              size={inSheet ? 'lg' : 'sm'}
              variant="default"
              value={d.value}
              onChange={d.onChange}
              placeholder={d.allLabel}
              searchPlaceholder={`Filter ${d.label.toLowerCase()}...`}
              aria-label={d.label}
              options={[
                { value: '', label: d.allLabel },
                ...d.options.map((o) => ({
                  value: o.value,
                  label: o.count !== undefined ? `${o.label} (${o.count})` : o.label,
                })),
              ]}
            />,
          ),
        )}

        {dateFilter?.presets &&
          dateFilter.onPresetChange &&
          field(
            '__time',
            'Time range',
            <SearchableSelect
              size={inSheet ? 'lg' : 'sm'}
              variant="default"
              aria-label="Time range"
              value={dateFilter.preset ?? 'any'}
              onChange={dateFilter.onPresetChange}
              placeholder="Time range"
              searchable={false}
              options={dateFilter.presets}
            />,
          )}

        {dateFilter?.onFromChange &&
          dateFilter.onToChange &&
          (inSheet ? (
            <fieldset key="__range" className="flex flex-col min-w-0 border-0 p-0 m-0">
              <legend className="text-[11px] font-semibold text-slate-600 mb-1.5">
                {dateFilter.dateLabel ?? 'Date'} between
              </legend>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={dateFilter.from ?? ''}
                  max={dateFilter.to || undefined}
                  onChange={(e) => dateFilter.onFromChange?.(e.target.value)}
                  aria-label={`${dateFilter.dateLabel ?? 'Date'} from`}
                  className={dateInputClass}
                />
                <input
                  type="date"
                  value={dateFilter.to ?? ''}
                  min={dateFilter.from || undefined}
                  onChange={(e) => dateFilter.onToChange?.(e.target.value)}
                  aria-label={`${dateFilter.dateLabel ?? 'Date'} to`}
                  className={dateInputClass}
                />
              </div>
            </fieldset>
          ) : (
            <div
              key="__range"
              className="ui-daterange flex items-center gap-1 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 shadow-2xs shrink-0 max-w-full min-w-0"
            >
              <span className="text-slate-500 font-medium text-[11px] select-none shrink-0">
                {dateFilter.dateLabel ?? 'Date'}
              </span>
              <input
                type="date"
                value={dateFilter.from ?? ''}
                max={dateFilter.to || undefined}
                onChange={(e) => dateFilter.onFromChange?.(e.target.value)}
                aria-label={`${dateFilter.dateLabel ?? 'Date'} from`}
                className={dateInputClass}
              />
              <span className="text-slate-400 text-xs shrink-0" aria-hidden="true">
                →
              </span>
              <input
                type="date"
                value={dateFilter.to ?? ''}
                min={dateFilter.from || undefined}
                onChange={(e) => dateFilter.onToChange?.(e.target.value)}
                aria-label={`${dateFilter.dateLabel ?? 'Date'} to`}
                className={dateInputClass}
              />
            </div>
          ))}
      </>
    );
  };

  return (
    <div
      className={cx(
        'flex flex-wrap items-center gap-2.5 px-3 sm:px-3.5 py-2.5 bg-white border-b border-slate-100 min-w-0',
        className,
      )}
    >
      {/* Optional Filter Tabs (if provided) */}
      {tabs.length > 0 && (
        <div className="ui-scroll-x flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0 scrollbar-none w-full lg:w-auto shrink-0 max-w-full">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              aria-pressed={tab.active}
              className={cx(
                'ui-tap inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0',
                tab.active
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50',
              )}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={cx(
                    'px-1.5 py-0.5 rounded text-[11px] font-semibold transition-colors',
                    tab.active ? 'bg-blue-600/10 text-blue-700' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Search (always visible) + phone-only Filters button */}
      <div className="flex items-center gap-2 w-full md:w-64 lg:w-72 md:max-w-xs shrink-0 min-w-0">
        {onSearchChange !== undefined && (
          <div className="relative flex-1 min-w-0">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full h-10 md:h-8 pl-8 pr-8 rounded-lg border border-slate-200 bg-white text-base md:text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Clear search"
                data-testid="clear-search-button"
              >
                <X size={12} />
              </button>
            ) : (
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none select-none font-medium hidden sm:inline">
                ⌘K
              </span>
            )}
          </div>
        )}

        {hasFilterControls && (
          <button
            type="button"
            onClick={() => setIsSheetOpen(true)}
            className={cx(
              'md:hidden inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border text-xs font-semibold transition-colors shrink-0 cursor-pointer shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
              onSearchChange === undefined && 'ml-auto',
              badgeCount > 0
                ? 'border-blue-200 bg-blue-50/70 text-blue-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
            )}
            aria-expanded={isSheetOpen}
            aria-controls={sheetId}
            aria-haspopup="dialog"
            aria-label="Toggle filters"
            data-testid="common-filter-accordion-toggle"
          >
            <ListFilter
              size={14}
              className={badgeCount > 0 ? 'text-blue-600' : 'text-slate-500'}
              aria-hidden="true"
            />
            <span>Filters</span>
            {badgeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white leading-none">
                {badgeCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* md+: dropdowns, date range and Reset inline, equal height */}
      {!isBelowMd && (
        <div className="max-md:hidden contents" data-testid="common-filter-content">
          {renderControls(false)}

          {onReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={!resetEnabled}
              className={cx(
                'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors shadow-2xs cursor-pointer shrink-0',
                resetEnabled
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                  : 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed opacity-60',
              )}
              title="Reset all filters"
              data-testid="common-filter-reset"
            >
              <span>Reset</span>
              <X size={12} className="text-slate-500" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {hasFilterControls && (
        <FilterSheet
          id={sheetId}
          open={isSheetOpen}
          onClose={() => setIsSheetOpen(false)}
          activeCount={badgeCount}
          {...(onReset ? { onReset } : {})}
          resetDisabled={!resetEnabled}
          applyLabel="Show results"
        >
          {renderControls(true)}
        </FilterSheet>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * Status Pill with Dot (Matching Image Status Column)
 * ───────────────────────────────────────────────────────────── */

export type StatusTone = 'green' | 'blue' | 'gray' | 'red' | 'amber';

export interface StatusPillProps {
  label: string;
  tone?: StatusTone;
  active?: boolean;
  className?: string;
}

export function StatusPill({ label, tone, active, className }: StatusPillProps) {
  // Infer tone if not explicitly passed
  let resolvedTone: StatusTone = tone ?? 'gray';
  if (!tone) {
    if (active === true || /active|completed|operational|verified|paid/i.test(label)) {
      resolvedTone = 'green';
    } else if (/follow-up|follow up|pending|in progress|ongoing/i.test(label)) {
      resolvedTone = 'blue';
    } else if (/discharged|inactive|suspended|cancelled|closed/i.test(label)) {
      resolvedTone = 'gray';
    } else if (/urgent|critical|danger|error|failed/i.test(label)) {
      resolvedTone = 'red';
    }
  }

  const toneConfig: Record<StatusTone, { pill: string; dot: string }> = {
    green: {
      pill: 'bg-emerald-50 text-emerald-700 border-emerald-100/50',
      dot: 'bg-emerald-500',
    },
    blue: {
      pill: 'bg-sky-50 text-sky-700 border-sky-100/50',
      dot: 'bg-sky-500',
    },
    gray: {
      pill: 'bg-slate-100 text-slate-600 border-slate-200/50',
      dot: 'bg-slate-400',
    },
    red: {
      pill: 'bg-rose-50 text-rose-700 border-rose-100/50',
      dot: 'bg-rose-500',
    },
    amber: {
      pill: 'bg-amber-50 text-amber-700 border-amber-100/50',
      dot: 'bg-amber-500',
    },
  };

  const current = toneConfig[resolvedTone];

  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors select-none',
        current.pill,
        className,
      )}
    >
      <span className={cx('w-1.5 h-1.5 rounded-full shrink-0', current.dot)} />
      <span>{label}</span>
    </span>
  );
}

/* ─────────────────────────────────────────────────────────────
 * Initials Avatar & Primary Entity Cell
 * ───────────────────────────────────────────────────────────── */

export function PrimaryAvatarCell({
  name,
  sub,
  avatarSrc,
  onOpen,
  nameClassName = 'text-xs',
}: {
  name: string;
  sub?: ReactNode;
  avatarSrc?: string | null | undefined;
  onOpen?: () => void;
  /** Text size of the name; larger where the line below it is prominent. */
  nameClassName?: string;
}) {
  const [currentSrc, setCurrentSrc] = useState<string | null>(null);
  const [triedProxy, setTriedProxy] = useState(false);
  const [hasError, setHasError] = useState(false);

  const mediaToken = useMediaToken();

  useEffect(() => {
    const resolved = resolveImageUrl(avatarSrc);
    setCurrentSrc(resolved);
    setTriedProxy(
      Boolean(
        resolved?.includes('/api/proxy/image') ||
        resolved?.includes('/api/patients/proxy-image')
      )
    );
    setHasError(false);
  }, [avatarSrc, mediaToken]);

  const handleError = () => {
    if (!triedProxy && currentSrc && !currentSrc.includes('/api/proxy/image')) {
      setTriedProxy(true);
      setCurrentSrc(toApiUrl(`/api/proxy/image?url=${encodeURIComponent(currentSrc)}`));
    } else {
      setHasError(true);
    }
  };

  const showImage = Boolean(currentSrc) && !hasError;
  const firstLetter = (name || '').trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="flex items-center gap-2.5 min-w-0 text-left">
      {showImage ? (
        <img
          src={currentSrc!}
          alt=""
          onError={handleError}
          className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-100"
        />
      ) : (
        <span
          className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center font-semibold text-[11px] border border-slate-200/70 select-none uppercase"
          style={{
            background: '#f1f5f9',
            color: '#334155',
          }}
          aria-hidden="true"
        >
          {firstLetter}
        </span>
      )}
      {/* Capped width: long names/emails end in an ellipsis, full text on hover. */}
      <div className="flex flex-col min-w-0 max-w-[10rem] xl:max-w-[15rem]">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            title={name}
            className={cx(
              'max-w-full text-left font-semibold text-slate-900 hover:text-blue-600 transition-colors truncate cursor-pointer leading-tight! rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
              nameClassName,
            )}
          >
            {name}
          </button>
        ) : (
          <span className={cx('font-semibold text-slate-900 truncate leading-tight!', nameClassName)} title={name}>
            {name}
          </span>
        )}
        {sub && (
          <span
            className="text-[11px] text-slate-500 truncate mt-0.5 leading-none"
            title={typeof sub === 'string' ? sub : undefined}
          >
            {sub}
          </span>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * Common Table (Matching Image Table Styling)
 * ───────────────────────────────────────────────────────────── */

export interface CommonTableColumn<T> {
  id: string;
  header: string;
  cell: (item: T) => ReactNode;
  sort?: (item: T) => string | number;
  width?: number | string;
  /** Hide this column on viewports narrower than the breakpoint (see DataView Column). */
  hideBelow?: 'md' | 'lg' | 'xl';
}

const COLUMN_HIDE_CLASS = {
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
  xl: 'hidden xl:table-cell',
} as const;
const colHide = (c: { hideBelow?: 'md' | 'lg' | 'xl' | undefined }) =>
  c.hideBelow ? COLUMN_HIDE_CLASS[c.hideBelow] : undefined;

export interface CommonTableProps<T extends { id: string }> {
  columns: CommonTableColumn<T>[];
  data: T[];
  loading?: boolean;
  selected?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleAll?: () => void;
  onRowClick?: (item: T) => void;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  rowActions?: (item: T) => ReactNode;
  emptyState?: ReactNode;
  sort?: { id: string; dir: 'asc' | 'desc' } | null;
  onSortChange?: (id: string) => void;
}

export function CommonTable<T extends { id: string }>({
  columns,
  data,
  loading = false,
  selected = new Set(),
  onToggleSelect,
  onToggleAll,
  onRowClick,
  onEdit,
  onDelete,
  rowActions,
  emptyState,
  sort,
  onSortChange,
}: CommonTableProps<T>) {
  const allSelected = data.length > 0 && data.every((d) => selected.has(d.id));
  const someSelected = data.some((d) => selected.has(d.id));

  return (
    // Only this box scrolls sideways (never the page); the Actions column stays pinned right.
    // Focusable so keyboard users can scroll it (axe: scrollable-region-focusable).

    <div
      className="overflow-x-auto overscroll-x-contain bg-white border border-slate-200/90 rounded-lg shadow-2xs no-scrollbar min-w-0 max-w-full"
      role="region"
      aria-label="Table"
      tabIndex={0}
    >
      <table className="w-full text-left border-collapse">
        <thead className="sticky top-0 z-20 bg-[#f8fafc]">
          <tr className="border-b border-slate-200/90 bg-[#f8fafc] text-[11px] font-semibold text-slate-600">
            {onToggleSelect && (
              <th className="w-9 px-3.5 py-2 select-none sticky top-0 z-20 bg-[#f8fafc]">
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = !allSelected && someSelected;
                  }}
                  onChange={onToggleAll}
                  disabled={data.length === 0}
                  aria-label="Select all"
                />
              </th>
            )}
            {columns.map((c) => {
              const sorted = sort?.id === c.id ? sort.dir : null;
              return (
                <th
                  key={c.id}
                  style={c.width !== undefined ? { width: c.width } : undefined}
                  className={cx('px-3.5 py-2 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]', colHide(c))}
                >
                  {c.sort && onSortChange ? (
                    <button
                      type="button"
                      className={cx(
                        'inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors font-semibold cursor-pointer',
                        sorted && 'text-blue-600',
                      )}
                      onClick={() => onSortChange(c.id)}
                    >
                      <span>{c.header}</span>
                      {sorted === 'asc' && <ArrowUp size={11} />}
                      {sorted === 'desc' && <ArrowDown size={11} />}
                    </button>
                  ) : (
                    <span>{c.header}</span>
                  )}
                </th>
              );
            })}
            <th className="px-3.5 py-2 text-right whitespace-nowrap font-semibold sticky top-0 right-0 z-30 bg-[#f8fafc] shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-xs sm:text-xs text-slate-600">
          {loading && data.length === 0 ? (
            Array.from({ length: 6 }).map((_, i) => (
              <tr key={i} className="animate-pulse">
                {onToggleSelect && (
                  <td className="px-3.5 py-2">
                    <div className="w-3.5 h-3.5 bg-slate-100 rounded" />
                  </td>
                )}
                {columns.map((c, ci) => (
                  <td key={c.id} className={cx('px-3.5 py-2', colHide(c))}>
                    {ci === 0 ? (
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-slate-100 shrink-0" />
                        <div className="space-y-1 flex-1">
                          <div className="h-3 bg-slate-100 rounded w-28" />
                          <div className="h-2 bg-slate-50 rounded w-16" />
                        </div>
                      </div>
                    ) : (
                      <div className="h-3 bg-slate-100 rounded w-20" />
                    )}
                  </td>
                ))}
                <td className="px-3.5 py-2 text-right sticky right-0 z-10 bg-white shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                  <div className="w-4 h-4 bg-slate-100 rounded ml-auto" />
                </td>
              </tr>
            ))
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length + (onToggleSelect ? 2 : 1)} className="py-12 text-center">
                {emptyState ?? (
                  <div className="text-slate-400 text-xs font-medium">No records found.</div>
                )}
              </td>
            </tr>
          ) : (
            data.map((item) => {
              const isSel = selected.has(item.id);
              return (
                <tr
                  key={item.id}
                  className={cx(
                    'group transition-colors duration-100 hover:bg-slate-50/70',
                    isSel && 'bg-blue-50/40',
                    (onRowClick || onEdit) && 'cursor-pointer',
                  )}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, input, a, label, select'))
                      return;
                    if (onRowClick) onRowClick(item);
                    else if (onEdit) onEdit(item);
                  }}
                >
                  {onToggleSelect && (
                    <td className="w-9 px-3.5 py-2">
                      <input
                        type="checkbox"
                        className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        checked={isSel}
                        onChange={() => onToggleSelect(item.id)}
                        aria-label="Select row"
                      />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.id} className={cx('px-3.5 py-2 align-middle whitespace-nowrap', colHide(c))}>
                      {c.cell(item)}
                    </td>
                  ))}
                  <td
                    className={cx(
                      'px-3.5 py-2 text-right whitespace-nowrap align-middle sticky right-0 z-10 transition-colors duration-100 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]',
                      isSel ? 'bg-blue-50/90 group-hover:bg-blue-100/70' : 'bg-white group-hover:bg-slate-50',
                    )}
                  >
                    <div className="ui-row-actions flex items-center justify-end gap-1.5">
                      {rowActions?.(item)}
                      {!rowActions && onEdit && (
                        <button
                          type="button"
                          className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(item);
                          }}
                          title="Edit"
                          aria-label="Edit"
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                      )}
                      {!rowActions && onDelete && (
                        <button
                          type="button"
                          className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(item);
                          }}
                          title="Delete"
                          aria-label="Delete"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * Common Pagination Footer (Matching Image Footer)
 * ───────────────────────────────────────────────────────────── */

export interface CommonPaginationProps {
  total: number;
  startIdx: number;
  endIdx: number;
  nounPlural: string;
  page: number;
  pageCount: number;
  perPage: number;
  onPageChange: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  /** Slimmer bar with smaller buttons (workspace layout, sm and up). */
  dense?: boolean;
}

export function CommonPagination({
  total,
  startIdx,
  endIdx,
  nounPlural,
  page,
  pageCount,
  perPage,
  onPageChange,
  onPerPageChange,
  dense = false,
}: CommonPaginationProps) {
  const compact = useIsBelow('sm');

  // Generate page numbers to display
  const effectivePageCount = Math.max(1, pageCount || 1);
  const pages: (number | string)[] = [];
  if (effectivePageCount <= 5) {
    for (let i = 1; i <= effectivePageCount; i++) pages.push(i);
  } else {
    pages.push(1);
    if (page > 3) pages.push('...');
    const start = Math.max(2, page - 1);
    const end = Math.min(effectivePageCount - 1, page + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (page < effectivePageCount - 2) pages.push('...');
    pages.push(effectivePageCount);
  }

  const showing =
    total === 0 ? (
      'No results'
    ) : (
      <>
        Showing{' '}
        <span className="font-semibold text-slate-700">
          {startIdx}–{endIdx}
        </span>{' '}
        of <span className="font-semibold text-slate-700">{total}</span> {nounPlural}
      </>
    );

  const perPageControl = onPerPageChange && (
    <label className="flex items-center gap-1.5 shrink-0">
      <span className="text-slate-500">Per page</span>
      <select
        value={perPage}
        onChange={(e) => onPerPageChange(Number(e.target.value))}
        className="ui-tap h-7 px-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-100 cursor-pointer"
      >
        {[10, 25, 50, 100].map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );

  const navBtn =
    'ui-tap rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500';
  const squareBtn = dense ? 'h-7 w-7' : 'h-8 w-8';

  /* Phones: "Showing x–y of n" on its own line, then a compact Prev / page / Next row. */
  if (compact) {
    return (
      <nav
        aria-label="Pagination"
        className="flex flex-col gap-2.5 px-3 py-3 bg-white border-t border-slate-100 text-xs text-slate-500 w-full"
      >
        <div className="text-center" aria-live="polite">
          {showing}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {perPageControl}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              aria-label="Previous page"
              className={cx(navBtn, 'h-8 gap-1 px-2.5 font-semibold')}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>Prev</span>
            </button>
            <span
              className="min-w-10 text-center font-semibold text-slate-800 tabular-nums"
              aria-current="page"
            >
              {page}
              <span className="text-slate-400 font-medium"> / {effectivePageCount}</span>
            </span>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= effectivePageCount}
              aria-label="Next page"
              className={cx(navBtn, 'h-8 gap-1 px-2.5 font-semibold')}
            >
              <span>Next</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Pagination"
      className={cx(
        'flex flex-row flex-wrap items-center justify-between gap-3 bg-white border-t border-slate-100 text-xs text-slate-500 w-full',
        dense ? 'px-2.5 py-1' : 'px-3 sm:px-5 py-3 sm:py-3.5',
      )}
    >
      {/* Left: Showing count */}
      <div className="text-left" aria-live="polite">
        {showing}
      </div>

      {/* Right: Controls */}
      <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
        {perPageControl && <div className="mr-1 sm:mr-2">{perPageControl}</div>}

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            aria-label="Previous page"
            className={cx(navBtn, squareBtn)}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>

          {pages.map((p, idx) =>
            typeof p === 'number' ? (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                aria-current={page === p ? 'page' : undefined}
                className={cx(
                  squareBtn,
                  'ui-tap rounded-lg text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                  page === p
                    ? 'ui-page-current border border-slate-200 bg-slate-50 text-slate-900 font-bold'
                    : 'border border-transparent bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-200',
                )}
              >
                {p}
              </button>
            ) : (
              <span key={`dots-${idx}`} className="px-1 text-slate-400 select-none" aria-hidden="true">
                ...
              </span>
            ),
          )}

          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= effectivePageCount}
            aria-label="Next page"
            className={cx(navBtn, squareBtn)}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );
}

/* ─────────────────────────────────────────────────────────────
 * Clean CSV Export Helper
 * ───────────────────────────────────────────────────────────── */

/** A value a CSV cell may be given before it is formatted. */
export type CsvValue = string | number | boolean | Date | null | undefined;

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Turns one value into the text of a CSV cell: empty for null/undefined/NaN,
 * JSON for plain objects,
 * Yes/No for booleans, `YYYY-MM-DD HH:mm` (local time) for dates, and the
 * string itself otherwise. Line breaks are normalised to \n; quoting happens
 * in {@link csvCell}.
 */
export function formatCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())} ${pad2(
      value.getHours(),
    )}:${pad2(value.getMinutes())}`;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n?/g, '\n');
}

/** Formats a stored timestamp for export, or '' when it is missing or invalid. */
export function csvDate(value: string | null | undefined): string {
  return value ? formatCsvValue(new Date(value)) : '';
}

const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * Quotes one cell. Quotes are doubled, and text a spreadsheet would run as a
 * formula (starting with = + - @, tab or CR) gets a leading apostrophe, unless
 * it is a plain number such as -12.5.
 */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Builds the CSV text: UTF-8 BOM (so Excel reads non-ASCII), header row, CRLF line ends. */
export function buildCSV<T>(
  rows: T[],
  columns: { header: string; key: keyof T | ((item: T) => unknown) }[],
): string {
  const headerRow = columns.map((c) => csvCell(c.header)).join(',');
  const dataRows = rows.map((row) =>
    columns
      .map((col) => {
        const val =
          typeof col.key === 'function'
            ? col.key(row)
            : (row as Record<string, unknown>)[col.key as string];
        return csvCell(formatCsvValue(val));
      })
      .join(','),
  );
  return `\uFEFF${[headerRow, ...dataRows].join('\r\n')}\r\n`;
}

export function exportToCSV<T>(
  filename: string,
  rows: T[],
  columns: { header: string; key: keyof T | ((item: T) => unknown) }[],
) {
  if (!rows || rows.length === 0) return;

  const csvContent = buildCSV(rows, columns);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
