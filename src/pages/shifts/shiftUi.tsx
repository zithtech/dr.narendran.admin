import { Search, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

import { Badge, cx } from '../../components/ui/primitives';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import {
  type PeopleFilterState,
  type Resolution,
  type ShiftMeta,
  shiftWindow,
  SHORT_TYPE_LABEL,
} from './shiftTypes';

export interface ModuleTab<T extends string> {
  value: T;
  label: string;
  icon: ReactNode;
}

/** The tabs of the module, in the row under the title. */
export function ShiftTabs<T extends string>({
  tabs,
  value,
  onChange,
  focusActive,
}: {
  tabs: ModuleTab<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Put the keyboard focus on the open tab: after a change, not when the page opens. */
  focusActive: boolean;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  // Every tab draws its own row: keep the keyboard focus on it after a change.
  useEffect(() => {
    if (focusActive && document.activeElement === document.body) activeButton.current?.focus();
  }, [focusActive]);
  return (
    <div
      className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-100 px-2.5"
      role="tablist"
      aria-label="Shift Management sections"
    >
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            ref={active ? activeButton : undefined}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cx(
              'ui-tap inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:-outline-offset-2!',
              active
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800',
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
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'is-on' : ''}
          onClick={() => onChange(o.value)}
        >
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

const isFiltered = (v: PeopleFilterState) =>
  Boolean(v.role ?? v.department ?? v.branchId ?? v.search);

/** Search + role / department / branch filters, in one row like the list pages. */
export function PeopleFilters({
  meta,
  value,
  onChange,
}: {
  meta: ShiftMeta | null;
  value: PeopleFilterState;
  onChange: (v: PeopleFilterState) => void;
}) {
  const select = (
    key: 'role' | 'department' | 'branchId',
    label: string,
    all: string,
    options: { value: string; label: string }[],
  ) => (
    <div className="min-w-0 flex-1 basis-36 sm:max-w-44">
      <SearchableSelect
        size="sm"
        aria-label={label}
        value={value[key] ?? ''}
        onChange={(v) => onChange({ ...value, [key]: v || undefined })}
        placeholder={all}
        options={[{ value: '', label: all }, ...options]}
        isSet={Boolean(value[key])}
      />
    </div>
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <div className="relative w-full min-w-0 sm:w-64">
        <Search
          size={13}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={value.search ?? ''}
          onChange={(e) => onChange({ ...value, search: e.target.value || undefined })}
          placeholder="Search name, email, role…"
          aria-label="Search people"
          className={cx(controlClass, 'pl-8')}
        />
      </div>
      {select(
        'role',
        'Role',
        'All roles',
        (meta?.roles ?? []).map((r) => ({ value: r, label: r })),
      )}
      {select(
        'department',
        'Department',
        'All departments',
        (meta?.departments ?? []).map((d) => ({ value: d, label: d })),
      )}
      {select(
        'branchId',
        'Branch',
        'All branches',
        (meta?.branches ?? []).map((b) => ({ value: b.id, label: b.name })),
      )}
      {isFiltered(value) && (
        <button
          type="button"
          className={smallBtnClass}
          onClick={() => onChange({})}
          title="Reset filters"
        >
          <span>Reset</span>
          <X size={12} className="text-slate-500" aria-hidden="true" />
        </button>
      )}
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
    <span className="inline-flex max-w-full min-w-0 flex-col gap-0.5">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ background: s.color_code }}
        />
        <span className="truncate text-xs font-semibold text-slate-800">
          {compact ? s.code : s.name}
        </span>
        {r.conflict && <Badge tone="red">Conflict</Badge>}
      </span>
      {!compact && (
        <span className="text-[11px] whitespace-nowrap text-slate-500">
          {shiftWindow(s)}
          {r.source ? ` · ${SHORT_TYPE_LABEL[r.source]}` : ''}
        </span>
      )}
    </span>
  );
}
