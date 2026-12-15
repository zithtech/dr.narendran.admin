import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Alert, cx } from '../../components/ui/primitives';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import type { AssignPreset } from './AssignShiftDrawer';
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
import { Panel, PanelBar, PeopleFilters, ResolutionChip, Segment, smallBtnClass, SummaryChips } from './shiftUi';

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
const pretty = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1] ?? ''} ${d.slice(0, 4)}`;

function rangeLabel(view: View, from: string, to: string): string {
  if (!from) return '';
  if (view === 'day') return `${WEEKDAYS[dayOfWeekStr(from)] ?? ''}, ${pretty(from)}`;
  if (view === 'month') return `${MONTHS[Number(from.slice(5, 7)) - 1] ?? ''} ${from.slice(0, 4)}`;
  return `${pretty(from)} – ${pretty(to)}`;
}

const cellTone = (c: Resolution) =>
  c.conflict ? 'bg-rose-50' : c.status === 'UNASSIGNED' ? 'bg-amber-50/50' : c.status === 'WEEK_OFF' ? 'bg-violet-50/50' : '';

const cellTitle = (c: Resolution) =>
  c.shift
    ? `${c.shift.name} ${c.shift.start_time.slice(0, 5)}–${c.shift.end_time.slice(0, 5)}${c.conflict ? ' (conflict)' : ''}`
    : c.status === 'WEEK_OFF'
      ? 'Weekly off'
      : 'Unassigned';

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [from, to] = useMemo(() => (anchor ? rangeFor(view, anchor) : ['', '']), [view, anchor]);

  const load = useCallback(async () => {
    if (!from) return;
    setLoading(true);
    try {
      const qs = filterQuery(filters);
      const res = await api.get<{ data: CalendarData }>(`shifts/calendar?from=${from}&to=${to}${qs ? `&${qs}` : ''}`);
      setData(res.data.data);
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

  const today = meta?.today;
  const compact = view === 'month';
  const colWidth = compact ? 52 : view === 'day' ? 260 : 148;

  return (
    <div className="ui-page space-y-3">
      <PageHeader
        overline="Workforce"
        title="Shift Management"
        subtitle="Each person's resolved shift per day: assigned, weekly off or unassigned."
        icon={CalendarDays}
        actions={
          <button type="button" className={headerButtonClass.icon} onClick={() => {
            void load();
          }} aria-label="Refresh" title="Refresh">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        }
        primaryAction={
          canAssign ? (
            <button type="button" className={headerButtonClass.primary} onClick={() => onAssign({ date: from || anchor })}>
              <CalendarPlus size={13} aria-hidden="true" />
              <span>Assign shift</span>
            </button>
          ) : undefined
        }
      />
      {error && <Alert>{error}</Alert>}

      <Panel>
        {tabs}
        {/* Range toolbar */}
        <PanelBar className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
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
            <div className="flex items-center gap-1">
              <button type="button" className={smallBtnClass} onClick={() => setAnchor(step(view, anchor, -1))} aria-label="Previous">
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              <button type="button" className={smallBtnClass} onClick={() => setAnchor(step(view, anchor, 1))} aria-label="Next">
                <ChevronRight size={14} aria-hidden="true" />
              </button>
              {today && (
                <button type="button" className={smallBtnClass} disabled={today >= from && today <= to} onClick={() => setAnchor(today)}>
                  Today
                </button>
              )}
            </div>
            <span className="text-sm font-semibold text-slate-800 whitespace-nowrap">{rangeLabel(view, from, to)}</span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 h-10 md:h-8 px-2.5 rounded-lg border border-slate-200 bg-white shadow-2xs min-w-0 w-full md:w-auto">
              <span className="text-[11px] font-medium text-slate-500 shrink-0">Go to</span>
              <input
                type="date"
                value={anchor}
                onChange={(e) => e.target.value && setAnchor(e.target.value)}
                aria-label="Go to date"
                className="flex-1 min-w-0 bg-transparent text-base md:text-xs text-slate-700 outline-none cursor-pointer"
              />
            </div>
          </div>
        </PanelBar>

        <PanelBar>
          <PeopleFilters meta={meta} value={filters} onChange={setFilters} />
        </PanelBar>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-3.5 py-2 border-b border-slate-100 bg-slate-50/60">
          <SummaryChips
            items={[
              { label: 'people', count: data?.summary.users ?? 0, tone: 'blue' },
              { label: 'unassigned days', count: data?.summary.unassignedCells ?? 0, tone: 'amber' },
              { label: 'conflicts', count: data?.summary.conflictCells ?? 0, tone: 'red', hideZero: true },
            ]}
          />
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-200" /> Unassigned</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-violet-100 border border-violet-200" /> Weekly off</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-100 border border-rose-200" /> Conflict</span>
            {canAssign && <span className="hidden md:inline">Click a day to assign.</span>}
          </div>
        </div>

        <div className={cx('relative overflow-auto', loading && 'opacity-60 transition-opacity')} style={{ maxHeight: '68vh' }} aria-busy={loading}>
          <table className="shift-calendar w-full border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="sticky top-0 left-0 z-20 bg-slate-50 text-left px-3 py-2 border-b border-r font-semibold text-[11px] uppercase tracking-wide text-slate-500"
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
                        'sticky top-0 z-10 px-1.5 py-2 border-b border-r font-semibold text-center whitespace-nowrap',
                        isToday ? 'bg-blue-50 text-blue-700' : dow === 0 || dow === 6 ? 'bg-slate-100/80 text-slate-500' : 'bg-slate-50 text-slate-600'
                      )}
                      style={{ minWidth: colWidth }}
                    >
                      <div className="flex flex-col items-center leading-tight">
                        <span className="text-[10.5px] uppercase tracking-wide">{WEEKDAYS[dow]}</span>
                        <span className={cx('text-[13px]', isToday && 'font-bold')}>{Number(d.slice(8))}</span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {(!data || data.users.length === 0) && (
                <tr>
                  <td colSpan={(data?.dates.length ?? 0) + 1} className="px-3 py-12 text-center text-slate-500">
                    {loading ? 'Loading…' : 'No active people match these filters.'}
                  </td>
                </tr>
              )}
              {data?.users.map((u) => (
                <tr key={u.user_id} className="group">
                  <th scope="row" className="sticky left-0 z-[5] bg-white group-hover:bg-slate-50 text-left font-normal px-3 py-2 border-b border-r align-middle" style={{ minWidth: 200, width: 200 }}>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[13px] font-medium text-slate-800 truncate">{u.name}</span>
                      <span className="text-[11px] text-slate-500 truncate">{[u.role, u.branch_name].filter(Boolean).join(' · ') || '—'}</span>
                    </div>
                  </th>
                  {data.dates.map((d) => {
                    const cell = u.days[d];
                    if (!cell) return <td key={d} className="border-b border-r" />;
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
                      <td key={d} className={cx('border-b border-r p-0 align-middle', cellTone(cell))} title={cellTitle(cell)}>
                        {canAssign ? (
                          <button
                            type="button"
                            className={cx(
                              'w-full h-full min-h-[44px] px-2 py-1.5 cursor-pointer hover:bg-blue-50/70 focus-visible:outline-2 focus-visible:outline-blue-500 flex items-center',
                              compact ? 'justify-center' : 'justify-start text-left'
                            )}
                            onClick={() =>
                              onAssign({ type: 'DAILY', userIds: [u.user_id], date: d, ...(cell.shift ? { shiftId: cell.shift.id } : {}) })
                            }
                            aria-label={`${u.name}, ${d}: ${cellTitle(cell)}. Assign shift`}
                          >
                            {content}
                          </button>
                        ) : (
                          <div className={cx('min-h-[44px] px-2 py-1.5 flex items-center', compact ? 'justify-center' : 'justify-start')}>{content}</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
