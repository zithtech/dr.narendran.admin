import { Search, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Badge, cx } from '../../components/ui/primitives';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { type PeopleFilterState, type Resolution, type ShiftMeta, shiftWindow,SHORT_TYPE_LABEL } from './shiftTypes';

/** Same white card the list pages (DataView) use for their table. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('bg-white border border-slate-200/90 rounded-lg shadow-2xs overflow-hidden flex flex-col min-w-0', className)}>
      {children}
    </div>
  );
}

/** A bar inside a Panel: filters, toolbars, summaries. */
export function PanelBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('px-3 sm:px-3.5 py-2.5 border-b border-slate-100 min-w-0', className)}>{children}</div>;
}

export interface ModuleTab<T extends string> {
  value: T;
  label: string;
  icon: ReactNode;
}

/** Module navigation: first row of the list panel, styled like DataView's quick-tab row. */
export function ShiftTabs<T extends string>({ tabs, value, onChange }: { tabs: ModuleTab<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div
      className="ui-scroll-x flex items-center gap-1 px-3 sm:px-3.5 py-1.5 border-b border-slate-100 bg-slate-50/60 flex-nowrap shrink-0"
      role="tablist"
      aria-label="Shift Management sections"
    >
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cx(
              'ui-tap inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs whitespace-nowrap transition-colors cursor-pointer shrink-0',
              active
                ? 'bg-white text-blue-700 font-semibold shadow-2xs border border-slate-200/80'
                : 'text-slate-600 font-medium border border-transparent hover:text-slate-900 hover:bg-white/60'
            )}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Two- or three-way toggle in the app's segmented style. */
export function Segment<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div className="ui-segment" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'is-on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const controlClass =
  'h-10 md:h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-base md:text-xs text-slate-700 shadow-2xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

export const smallBtnClass =
  'ui-tap inline-flex h-10 md:h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

const isFiltered = (v: PeopleFilterState) => Boolean(v.role ?? v.department ?? v.branchId ?? v.search);

/** Search + role / department / branch filters, laid out like the DataView filter bar. */
export function PeopleFilters({
  meta,
  value,
  onChange,
  children,
}: {
  meta: ShiftMeta | null;
  value: PeopleFilterState;
  onChange: (v: PeopleFilterState) => void;
  /** Extra controls (date, status…) placed in the same grid. */
  children?: ReactNode;
}) {
  const select = (key: 'role' | 'department' | 'branchId', label: string, all: string, options: { value: string; label: string }[]) => (
    <SearchableSelect
      size="sm"
      aria-label={label}
      value={value[key] ?? ''}
      onChange={(v) => onChange({ ...value, [key]: v || undefined })}
      placeholder={all}
      options={[{ value: '', label: all }, ...options]}
      isSet={Boolean(value[key])}
    />
  );
  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative flex-1 min-w-0 md:flex-none md:w-72 lg:w-80">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={value.search ?? ''}
            onChange={(e) => onChange({ ...value, search: e.target.value || undefined })}
            placeholder="Search name, email, role…"
            aria-label="Search people"
            className={cx(controlClass, 'pl-8')}
          />
        </div>
        <button type="button" className={cx(smallBtnClass, 'ml-auto')} disabled={!isFiltered(value)} onClick={() => onChange({})} title="Reset filters">
          <span>Reset</span>
          <X size={12} className="text-slate-500" aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2 items-center min-w-0">
        {select('role', 'Role', 'All roles', (meta?.roles ?? []).map((r) => ({ value: r, label: r })))}
        {select('department', 'Department', 'All departments', (meta?.departments ?? []).map((d) => ({ value: d, label: d })))}
        {select('branchId', 'Branch', 'All branches', (meta?.branches ?? []).map((b) => ({ value: b.id, label: b.name })))}
        {children}
      </div>
    </div>
  );
}

/** Small count chips (assigned / unassigned / weekly off / conflicts). */
export function SummaryChips({
  items,
}: {
  items: { label: string; count: number; tone: 'green' | 'amber' | 'violet' | 'red' | 'blue'; hideZero?: boolean }[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items
        .filter((i) => !(i.hideZero && i.count === 0))
        .map((i) => (
          <Badge key={i.label} tone={i.tone}>
            {i.count} {i.label}
          </Badge>
        ))}
    </div>
  );
}

/** One resolved day: shift chip, weekly off, or an explicit Unassigned. */
export function ResolutionChip({ r, compact = false }: { r: Resolution; compact?: boolean }) {
  if (r.status === 'WEEK_OFF') {
    return (
      <span className="inline-flex items-center gap-1">
        <Badge tone="violet">Weekly off</Badge>
        {r.conflict && <Badge tone="red">Conflict</Badge>}
      </span>
    );
  }
  if (r.status === 'UNASSIGNED' || !r.shift) {
    return <Badge tone="amber">Unassigned</Badge>;
  }
  const s = r.shift;
  return (
    <span className="inline-flex flex-col gap-0.5 min-w-0 max-w-full">
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: s.color_code }} />
        <span className="text-xs font-semibold text-slate-800 truncate">{compact ? s.code : s.name}</span>
        {r.conflict && <Badge tone="red">Conflict</Badge>}
      </span>
      {!compact && (
        <span className="text-[11px] text-slate-500 whitespace-nowrap">
          {shiftWindow(s)}
          {r.source ? ` · ${SHORT_TYPE_LABEL[r.source]}` : ''}
        </span>
      )}
    </span>
  );
}

/** Header for the shift form drawers: same icon tile + title + subtitle as the Branch / User drawers. */
export function FormDrawerTitle({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[10px] border border-blue-200 bg-gradient-to-br from-blue-50 to-blue-100 text-blue-600 shadow-[0_2px_6px_rgba(37,99,235,0.16)]">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="truncate text-[16.5px] font-bold tracking-tight text-slate-900">{title}</div>
        <div className="mt-px text-xs text-slate-500">{subtitle}</div>
      </div>
    </div>
  );
}
