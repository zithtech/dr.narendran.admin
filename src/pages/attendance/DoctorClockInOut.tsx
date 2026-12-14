import { CalendarCheck, Clock, ListTree, Timer } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { RecordAction, RecordCard, TwoLineCell } from '../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { Drawer, type DrawerStatItem } from '../../components/ui/Drawer';
import { cx } from '../../components/ui/primitives';
import { StatStrip } from '../../components/ui/StatStrip';
import type { Resource } from '../../hooks/useResource';
import {
  AttendanceStatusPill,
  type AttendanceTab,
  AttendanceTabs,
  clock,
  dateLabel,
  dayOf,
  isToday,
  statusOf,
  weekdayLabel,
} from './AttendanceListParts';
import {
  type AttendancePunchItem,
  type AttendanceSession,
  computeBreakSecondsFromPunches,
  computeSessionsFromRecord,
} from './attendanceSessions';
import { clockStats, formatMinutes, type MyAttendanceRecord } from './attendanceStats';

/** A day of `GET attendance/my-history`, with the punches the API may send along. */
export type ClockRecord = MyAttendanceRecord & { punches?: AttendancePunchItem[] | undefined };

/** A day with its sessions, breaks and work worked out. */
interface Row extends ClockRecord {
  sessions: AttendanceSession[];
  breakSeconds: number;
  workMinutes: number;
}

/** "45s" under a minute, else "1h 05m". */
export const durationLabel = (minutes: number, seconds?: number) =>
  seconds !== undefined && seconds > 0 && seconds < 60 ? `${seconds}s` : formatMinutes(minutes);

export const breakLabel = (seconds: number) =>
  seconds <= 0 ? 'No break' : seconds < 60 ? `${seconds}s` : formatMinutes(seconds / 60);

const isOpenToday = (r: Row) => !r.check_out_time && isToday(r);
const checkOutOf = (r: Row) =>
  clock(r.check_out_time) ?? (r.check_in_time && isOpenToday(r) ? 'On duty' : 'Not checked out');
const workSessions = (r: Row) => r.sessions.filter((s) => s.type === 'WORK').length;
const breakSessions = (r: Row) => r.sessions.filter((s) => s.type === 'BREAK').length;
const sessionsLabel = (r: Row) => {
  const n = workSessions(r);
  return n ? `${n} ${n === 1 ? 'session' : 'sessions'}` : 'No sessions';
};
const breaksLabel = (r: Row) => {
  const n = breakSessions(r);
  return n ? `${n} ${n === 1 ? 'break' : 'breaks'}` : undefined;
};

const FACETS: Facet<Row>[] = [
  {
    id: 'break',
    label: 'Breaks',
    allLabel: 'With and without breaks',
    value: (r) => (r.breakSeconds > 0 ? 'BREAK' : 'NONE'),
    optionLabel: (v) => (v === 'BREAK' ? 'Took a break' : 'No break'),
    order: ['BREAK', 'NONE'],
  },
  {
    id: 'checkout',
    label: 'Check out',
    allLabel: 'Any check out',
    value: (r) => (r.check_out_time ? 'OUT' : 'OPEN'),
    optionLabel: (v) => (v === 'OUT' ? 'Checked out' : 'Not checked out'),
    order: ['OUT', 'OPEN'],
  },
];

const COLUMN_GROUPS = [
  { id: 'day', label: 'Day', description: 'The day and its status.' },
  { id: 'time', label: 'Time', description: 'Check in, check out, breaks and work.' },
];

const timeOfDay = (iso: string | null | undefined) =>
  iso ? new Date(iso).getTime() % 86_400_000 : 0;

function columns(openSessions: (r: Row) => void): Column<Row>[] {
  return [
    {
      id: 'date',
      header: 'Date',
      group: 'day',
      hideable: false,
      sort: (r) => dayOf(r).getTime(),
      exportValue: (r) => r.date.slice(0, 10),
      cell: (r) => (
        <div className="whitespace-nowrap">
          <div className="text-sm font-semibold text-slate-900">{dateLabel(r)}</div>
          <div className={cx('ui-cell-sub', isToday(r) && 'font-semibold text-teal-700')}>
            {weekdayLabel(r)}
          </div>
        </div>
      ),
    },
    {
      id: 'check_in',
      header: 'Clock in',
      group: 'time',
      sort: (r) => timeOfDay(r.check_in_time),
      exportValue: (r) => clock(r.check_in_time),
      cell: (r) => (
        <TwoLineCell
          main={clock(r.check_in_time)}
          empty="Not checked in"
          sub={r.is_manual_entry ? 'Manual entry' : undefined}
        />
      ),
    },
    {
      id: 'check_out',
      header: 'Clock out',
      group: 'time',
      sort: (r) => timeOfDay(r.check_out_time),
      exportValue: (r) => clock(r.check_out_time),
      cell: (r) =>
        r.check_out_time ? (
          <TwoLineCell main={clock(r.check_out_time)} />
        ) : isOpenToday(r) && r.check_in_time ? (
          <span className="text-xs font-semibold text-emerald-600">On duty</span>
        ) : (
          <span className="ui-muted">Not checked out</span>
        ),
    },
    {
      id: 'break',
      header: 'Break',
      group: 'time',
      sort: (r) => r.breakSeconds,
      exportValue: (r) => Math.round(r.breakSeconds / 60),
      cell: (r) =>
        r.breakSeconds > 0 ? (
          <span className="rounded border border-amber-200/70 bg-amber-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-700">
            {breakLabel(r.breakSeconds)}
          </span>
        ) : (
          <span className="ui-muted">No break</span>
        ),
    },
    {
      id: 'work',
      header: 'Work hours',
      group: 'time',
      sort: (r) => r.workMinutes,
      exportValue: (r) => r.workMinutes,
      cell: (r) => (
        <span className="font-semibold whitespace-nowrap text-slate-900">
          {formatMinutes(r.workMinutes)}
        </span>
      ),
    },
    {
      id: 'sessions',
      header: 'Sessions',
      group: 'time',
      hideBelow: 'lg',
      sort: workSessions,
      exportValue: workSessions,
      cell: (r) =>
        r.sessions.length ? (
          <button
            type="button"
            className="ui-tap cursor-pointer text-left"
            onClick={(e) => {
              e.stopPropagation();
              openSessions(r);
            }}
            aria-label={`Sessions of ${dateLabel(r)}`}
          >
            <span className="block font-medium whitespace-nowrap text-blue-700 hover:underline">
              {sessionsLabel(r)}
            </span>
            {breaksLabel(r) && <span className="ui-cell-sub block">{breaksLabel(r)}</span>}
          </button>
        ) : (
          <span className="ui-muted">No sessions</span>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'day',
      sort: statusOf,
      exportValue: statusOf,
      cell: (r) => <AttendanceStatusPill record={r} />,
    },
  ];
}

/** One work session or break of a day, as the old expandable row showed it. */
export function SessionLine({
  session: s,
  openToday,
}: {
  session: AttendanceSession;
  /** The day is today and not checked out yet. */
  openToday: boolean;
}) {
  const end =
    s.status === 'Active'
      ? 'Active Duty'
      : s.status === 'On Break'
        ? 'On Break'
        : s.endTime
          ? clock(s.endTime)
          : openToday
            ? 'Active Duty'
            : '-';
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cx(
              'h-2 w-2 rounded-full',
              s.type === 'BREAK'
                ? 'bg-amber-500'
                : s.status === 'Active'
                  ? 'animate-pulse bg-emerald-500'
                  : 'bg-blue-600',
            )}
          />
          <span className="font-bold text-slate-900">{s.label}</span>
        </span>
        <span className="font-medium text-slate-600">
          {clock(s.startTime)}
          <span className="mx-2 text-slate-400" aria-label="to">
            →
          </span>
          <span
            className={cx(
              s.status === 'Active' && 'font-bold text-emerald-600',
              s.status === 'On Break' && 'font-bold text-amber-600',
            )}
          >
            {end}
          </span>
        </span>
      </div>
      <span className={cx('font-bold', s.type === 'BREAK' ? 'text-amber-700' : 'text-slate-800')}>
        {durationLabel(s.durationMinutes, s.durationSeconds)}
      </span>
    </li>
  );
}

/** The sessions and breaks of one attendance day, in a side drawer. */
export function SessionsDrawer({
  open,
  onClose,
  title,
  subtitle,
  tags,
  stats,
  sessions,
  openToday,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  tags: ReactNode;
  stats: DrawerStatItem[];
  sessions: AttendanceSession[];
  openToday: boolean;
}) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      label="Day sessions"
      size="md"
      icon={<CalendarCheck size={22} />}
      title={title}
      subtitle={subtitle}
      tags={tags}
      stats={stats}
    >
      {sessions.length ? (
        <ol className="space-y-2" aria-label="Sessions">
          {sessions.map((s) => (
            <SessionLine key={s.id} session={s} openToday={openToday} />
          ))}
        </ol>
      ) : (
        <p className="text-xs text-slate-400 italic">
          No individual session punches recorded for this date.
        </p>
      )}
    </Drawer>
  );
}

function DaySessionsDrawer({ day, onClose }: { day: Row | null; onClose: () => void }) {
  return (
    <SessionsDrawer
      open={day !== null}
      onClose={onClose}
      title={day ? dateLabel(day) : ''}
      subtitle={day ? `${weekdayLabel(day)} · ${sessionsLabel(day)}` : ''}
      tags={day ? <AttendanceStatusPill record={day} /> : null}
      stats={
        day
          ? [
              { label: 'Clock in', value: clock(day.check_in_time) ?? 'Not checked in' },
              { label: 'Clock out', value: checkOutOf(day) },
              { label: 'Break', value: breakLabel(day.breakSeconds) },
              { label: 'Work hours', value: formatMinutes(day.workMinutes) },
            ]
          : []
      }
      sessions={day?.sessions ?? []}
      openToday={day ? isOpenToday(day) : false}
    />
  );
}

function ClockCard({ record: r, onOpen }: { record: Row; onOpen: () => void }) {
  return (
    <RecordCard
      testId={`clock-card-${r.id}`}
      icon={Clock}
      name={dateLabel(r)}
      sub={weekdayLabel(r)}
      badge={<AttendanceStatusPill record={r} />}
      details={[
        {
          label: 'Clock in',
          value: clock(r.check_in_time) ?? 'Not checked in',
          sub: r.is_manual_entry ? 'Manual entry' : undefined,
        },
        { label: 'Clock out', value: checkOutOf(r) },
        { label: 'Break', value: breakLabel(r.breakSeconds) },
        { label: 'Work hours', value: formatMinutes(r.workMinutes) },
      ]}
      footer={[sessionsLabel(r), breaksLabel(r)].filter(Boolean).join(' · ')}
      actions={
        r.sessions.length ? (
          <RecordAction icon={ListTree} label="View sessions" text="Sessions" onClick={onOpen} />
        ) : null
      }
      onOpen={onOpen}
    />
  );
}

/** Works out a day's sessions; today's punches come from today's status when the day has none. */
export function withSessions(
  records: ClockRecord[],
  todayPunches: AttendancePunchItem[] | undefined,
  todayMinutes: number | null,
): Row[] {
  return records.map((rec) => {
    const punches =
      (!rec.punches || rec.punches.length === 0) && isToday(rec) && todayPunches
        ? todayPunches
        : rec.punches;
    const sessions = computeSessionsFromRecord({ ...rec, punches });
    const breakSeconds = computeBreakSecondsFromPunches(punches, rec.total_break_minutes ?? 0);
    const workMinutes =
      rec.total_working_minutes > 0
        ? rec.total_working_minutes
        : !rec.check_out_time && isToday(rec) && todayMinutes !== null
          ? todayMinutes
          : sessions
              .filter((s) => s.type === 'WORK')
              .reduce((sum, s) => sum + s.durationMinutes, 0);
    return { ...rec, punches, sessions, breakSeconds, workMinutes };
  });
}

/** The Check In / Out tab of Doctor Attendance: the duty card, this week's figures and the days. */
export function DoctorClockInOut({
  resource,
  todayMinutes,
  todayPunches,
  dutyCard,
  onTabChange,
  extraActions,
  title = 'Doctor Attendance',
  tabs,
  prefsKey = 'DOCTOR_ATTENDANCE_CLOCK',
}: {
  resource: Resource<ClockRecord>;
  /** Work logged today; null while not known. */
  todayMinutes: number | null;
  todayPunches: AttendancePunchItem[] | undefined;
  /** The CURRENT DUTY SHIFT card with the punch buttons, drawn by the page. */
  dutyCard: ReactNode;
  onTabChange: (tab: AttendanceTab) => void;
  extraActions?: ReactNode;
  title?: string;
  /** The tabs this user may open; the doctor's own two by default. */
  tabs?: AttendanceTab[];
  prefsKey?: string;
}) {
  const rows = useMemo(
    () => withSessions(resource.items, todayPunches, todayMinutes),
    [resource.items, todayPunches, todayMinutes],
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId) ?? null;
  const cols = useMemo(() => columns((r) => setOpenId(r.id)), []);
  const loaded = resource.syncedAt !== null;
  const breakMinutes = useMemo(() => {
    const byId = new Map(rows.map((r) => [r.id, r.breakSeconds / 60]));
    return (r: MyAttendanceRecord) => byId.get(r.id) ?? 0;
  }, [rows]);

  return (
    <>
      <DataView<Row>
        prefsKey={prefsKey}
        layout="workspace"
        accent="teal"
        title={title}
        subtitle="Clock in and out of your shift, take breaks, and see each day's sessions this month."
        icon={Timer}
        noun="day"
        nounPlural="days"
        resource={{ ...resource, items: rows }}
        summary={
          <>
            <AttendanceTabs active="check-in" onChange={onTabChange} tabs={tabs} />
            {resource.error && !loaded ? null : (
              <StatStrip
                label="Work hours"
                items={clockStats(resource.items, todayMinutes, breakMinutes)}
                loading={!loaded}
              />
            )}
            <div className="min-w-0 px-2.5 pt-2.5">{dutyCard}</div>
          </>
        }
        searchPlaceholder="Search date, status…"
        searchFields={(r) => [r.date, dateLabel(r), weekdayLabel(r), statusOf(r)]}
        facets={FACETS}
        dateOf={(r) => dayOf(r).toISOString()}
        dateLabel="Attendance"
        columnGroups={COLUMN_GROUPS}
        columns={cols}
        onRowClick={(r) => setOpenId(r.id)}
        activeId={openId}
        rowActions={(r) =>
          r.sessions.length ? (
            <RecordAction icon={ListTree} label="View sessions" onClick={() => setOpenId(r.id)} />
          ) : null
        }
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(r) => <ClockCard key={r.id} record={r} onOpen={() => setOpenId(r.id)} />}
        extraActions={extraActions}
        emptyTitle="No attendance this month"
        emptyHint="Clock in on the duty card above to start your day."
      />
      <DaySessionsDrawer day={open} onClose={() => setOpenId(null)} />
    </>
  );
}
