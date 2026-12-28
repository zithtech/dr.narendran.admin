import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { CARD_SCROLL } from '../../components/ui/cardScrollLayout';
import { WorkspaceHeader } from '../../components/ui/DataViewWorkspace';
import { HeartbeatLoader } from '../../components/ui/HeartbeatLoader';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { Alert, cx } from '../../components/ui/primitives';
import { StatStrip } from '../../components/ui/StatStrip';
import { usePageRefresh } from '../../hooks/usePageRefresh';
import { timeAgo } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import type { AssignPreset } from './AssignShiftDrawer';
import { calendarStats } from './shiftStats';
import {
  addDaysStr,
  type CalendarData,
  dayOfWeekStr,
  filterQuery,
  type PeopleFilterState,
  type Resolution,
  type ShiftMeta,
  WEEKDAYS,
} from './shiftTypes';
import { controlClass, PeopleFilters, ResolutionChip, Segment } from './shiftUi';

type View = 'day' | 'week' | 'month';

function rangeFor(view: View, anchor: string): [string, string] {
  if (view === 'day') return [anchor, anchor];
  if (view === 'week') {
    const start = addDaysStr(anchor, -((dayOfWeekStr(anchor) + 6) % 7)); // Monday
    return [start, addDaysStr(start, 6)];
  }
  const first = `${anchor.slice(0, 7)}-01`;
  const last = addDaysStr(`${addDaysStr(first, 32).slice(0, 7)}-01`, -1);
  return [first, last];
}

function step(view: View, anchor: string, dir: 1 | -1): string {
  if (view === 'day') return addDaysStr(anchor, dir);
  if (view === 'week') return addDaysStr(anchor, 7 * dir);
  const [y, m] = anchor.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1 + dir, 1)).toISOString().slice(0, 10);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pretty = (d: string) =>
  `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1] ?? ''} ${d.slice(0, 4)}`;

function rangeLabel(view: View, from: string, to: string): string {
  if (!from) return '';
  if (view === 'day') return `${WEEKDAYS[dayOfWeekStr(from)] ?? ''}, ${pretty(from)}`;
  if (view === 'month') return `${MONTHS[Number(from.slice(5, 7)) - 1] ?? ''} ${from.slice(0, 4)}`;
  return `${pretty(from)} – ${pretty(to)}`;
}

const cellTone = (c: Resolution) =>
  c.conflict
    ? 'bg-rose-50'
    : c.status === 'UNASSIGNED'
      ? 'bg-amber-50/50'
      : c.status === 'WEEK_OFF'
        ? 'bg-violet-50/50'
        : '';

const cellTitle = (c: Resolution) =>
  c.shift
    ? `${c.shift.name} ${c.shift.start_time.slice(0, 5)}–${c.shift.end_time.slice(0, 5)}${c.conflict ? ' (conflict)' : ''}`
    : c.status === 'WEEK_OFF'
      ? 'Weekly off'
      : 'Unassigned';

const LEGEND = [
  ['Unassigned', 'border-amber-200 bg-amber-100'],
  ['Weekly off', 'border-violet-200 bg-violet-100'],
  ['Conflict', 'border-rose-200 bg-rose-100'],
] as const;

export default function CalendarTab({
  tabs,
  meta,
  canAssign,
  reloadKey,
  onAssign,
}: {
  tabs: ReactNode;
  meta: ShiftMeta | null;
  canAssign: boolean;
  reloadKey: number;
  onAssign: (preset: AssignPreset | null) => void;
}) {
  const [view, setView] = useState<View>('week');
  const [pickedAnchor, setAnchor] = useState('');
  const anchor = pickedAnchor || (meta?.today ?? '');
  const [filters, setFilters] = useState<PeopleFilterState>({});
  const [data, setData] = useState<CalendarData | null>(null);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [from, to] = useMemo(() => (anchor ? rangeFor(view, anchor) : ['', '']), [view, anchor]);

  const load = useCallback(async () => {
    if (!from) return;
    setLoading(true);
    try {
      const qs = filterQuery(filters);
      const res = await api.get<{ data: CalendarData }>(
        `shifts/calendar?from=${from}&to=${to}${qs ? `&${qs}` : ''}`,
      );
      setData(res.data.data);
      setSyncedAt(Date.now());
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the calendar.'));
    } finally {
      setLoading(false);
    }
  }, [from, to, filters]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches when the query changes; the loading flag is part of that request.
    void load();
  }, [load, reloadKey]);

  const { refreshing, refresh: refreshCalendar } = usePageRefresh(load);

  const today = meta?.today;
  const compact = view === 'month';
  const colWidth = compact ? 52 : view === 'day' ? 260 : 148;

  return (
    <div
      className={cx(
        'ui-page ui-page--workspace ui-theme-teal',
        CARD_SCROLL.page,
        'ui-busy-host',
        refreshing && 'is-busy',
      )}
      aria-busy={refreshing}
    >
      <HeartbeatLoader active={refreshing} label="Refreshing shift calendar…" />
      <WorkspaceHeader
        title="Shift Management"
        subtitle="Each person's resolved shift per day: assigned, weekly off or unassigned."
        icon={CalendarDays}
        count={data?.users.length ?? null}
        syncedLabel={
          loading
            ? 'Syncing…'
            : syncedAt === null
              ? ''
              : `Last synced ${timeAgo(new Date(syncedAt).toISOString())}`
        }
        actions={
          <button
            type="button"
            className={headerButtonClass.icon}
            onClick={() => {
              void refreshCalendar();
            }}
            disabled={refreshing}
            aria-busy={refreshing}
            aria-label="Refresh"
            title="Refresh"
          >
            <RefreshCw
              size={13}
              className={loading || refreshing ? 'animate-spin' : ''}
              aria-hidden="true"
            />
          </button>
        }
        primaryAction={
          canAssign ? (
            <button
              type="button"
              className={headerButtonClass.primary}
              onClick={() => onAssign({ date: from || anchor })}
            >
              <CalendarPlus size={13} aria-hidden="true" />
              <span>Assign shift</span>
            </button>
          ) : undefined
        }
      />
      {error && <Alert>{error}</Alert>}
      {!(error && !data) && (
        <StatStrip
          label="Calendar summary"
          items={calendarStats(data?.summary)}
          loading={!data && loading}
        />
      )}
      {tabs}

      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-100 px-2.5 py-1.5">
        <Segment
          label="Calendar view"
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
          ]}
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={headerButtonClass.icon}
            onClick={() => setAnchor(step(view, anchor, -1))}
            disabled={!anchor}
            aria-label="Previous"
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          {today && (
            <button
              type="button"
              className={cx(
                headerButtonClass.secondary,
                today >= from && today <= to && 'border-blue-200! bg-blue-50! text-blue-700!',
              )}
              aria-pressed={today >= from && today <= to}
              onClick={() => setAnchor(today)}
            >
              Today
            </button>
          )}
          <button
            type="button"
            className={headerButtonClass.icon}
            onClick={() => setAnchor(step(view, anchor, 1))}
            disabled={!anchor}
            aria-label="Next"
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
          <input
            type="date"
            value={anchor}
            onChange={(e) => e.target.value && setAnchor(e.target.value)}
            aria-label="Go to date"
            className={cx(controlClass, 'w-40! cursor-pointer font-semibold md:w-32!')}
          />
        </div>
        <span className="text-[13px] font-bold whitespace-nowrap text-slate-900">
          {rangeLabel(view, from, to)}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 md:ml-auto">
          {LEGEND.map(([label, tone]) => (
            <span key={label} className="inline-flex items-center gap-1">
              <span className={cx('h-2.5 w-2.5 rounded-sm border', tone)} /> {label}
            </span>
          ))}
          {canAssign && <span className="hidden xl:inline">Click a day to assign.</span>}
        </div>
      </div>

      <div className="shrink-0 border-b border-slate-100 px-2.5 py-1.5">
        <PeopleFilters meta={meta} value={filters} onChange={setFilters} />
      </div>

      <div
        className={cx(
          'relative max-h-[68vh] overflow-auto md:max-h-none md:min-h-0 md:flex-1',
          loading && 'opacity-60 transition-opacity',
        )}
        aria-busy={loading}
      >
        <table className="shift-calendar w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 left-0 z-20 border-r border-b bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold text-slate-600"
                style={{ minWidth: 200, width: 200 }}
              >
                Person
              </th>
              {data?.dates.map((d) => {
                const dow = dayOfWeekStr(d);
                const isToday = d === today;
                return (
                  <th
                    key={d}
                    scope="col"
                    className={cx(
                      'sticky top-0 z-10 border-r border-b px-1.5 py-2 text-center font-semibold whitespace-nowrap',
                      isToday
                        ? 'bg-blue-50 text-blue-700'
                        : dow === 0 || dow === 6
                          ? 'bg-slate-100/80 text-slate-500'
                          : 'bg-slate-50 text-slate-600',
                    )}
                    style={{ minWidth: colWidth }}
                  >
                    <div className="flex flex-col items-center leading-tight">
                      <span className="text-[10.5px] tracking-wide uppercase">{WEEKDAYS[dow]}</span>
                      <span className={cx('text-[13px]', isToday && 'font-bold')}>
                        {Number(d.slice(8))}
                      </span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {(!data || data.users.length === 0) && (
              <tr>
                <td
                  colSpan={(data?.dates.length ?? 0) + 1}
                  className="px-3 py-12 text-center text-slate-500"
                >
                  {loading ? 'Loading…' : 'No active people match these filters.'}
                </td>
              </tr>
            )}
            {data?.users.map((u) => (
              <tr key={u.user_id} className="group">
                <th
                  scope="row"
                  className="sticky left-0 z-[5] border-r border-b bg-white px-3 py-2 text-left align-middle font-normal group-hover:bg-slate-50"
                  style={{ minWidth: 200, width: 200 }}
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-[13px] font-medium text-slate-800">
                      {u.name}
                    </span>
                    <span className="truncate text-[11px] text-slate-500">
                      {[u.role, u.branch_name].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </div>
                </th>
                {data.dates.map((d) => {
                  const cell = u.days[d];
                  if (!cell) return <td key={d} className="border-r border-b" />;
                  const content = compact ? (
                    cell.status === 'ASSIGNED' && cell.shift ? (
                      <span className="font-semibold" style={{ color: cell.shift.color_code }}>
                        {cell.shift.code}
                      </span>
                    ) : cell.status === 'WEEK_OFF' ? (
                      <span className="font-semibold text-violet-700">Off</span>
                    ) : (
                      <span className="text-amber-600">–</span>
                    )
                  ) : (
                    <ResolutionChip r={cell} />
                  );
                  return (
                    <td
                      key={d}
                      className={cx('border-r border-b p-0 align-middle', cellTone(cell))}
                      title={cellTitle(cell)}
                    >
                      {canAssign ? (
                        <button
                          type="button"
                          className={cx(
                            'flex h-full min-h-[44px] w-full cursor-pointer items-center px-2 py-1.5 hover:bg-blue-50/70 focus-visible:outline-2 focus-visible:outline-blue-500',
                            compact ? 'justify-center' : 'justify-start text-left',
                          )}
                          onClick={() =>
                            onAssign({
                              type: 'DAILY',
                              userIds: [u.user_id],
                              date: d,
                              ...(cell.shift ? { shiftId: cell.shift.id } : {}),
                            })
                          }
                          aria-label={`${u.name}, ${d}: ${cellTitle(cell)}. Assign shift`}
                        >
                          {content}
                        </button>
                      ) : (
                        <div
                          className={cx(
                            'flex min-h-[44px] items-center px-2 py-1.5',
                            compact ? 'justify-center' : 'justify-start',
                          )}
                        >
                          {content}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
