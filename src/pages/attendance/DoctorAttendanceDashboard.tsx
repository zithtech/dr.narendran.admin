import { CalendarCheck, Timer } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { RecordCard, TwoLineCell } from '../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { cx } from '../../components/ui/primitives';
import { QuickSelect } from '../../components/ui/QuickSelect';
import { StatStrip } from '../../components/ui/StatStrip';
import type { Resource } from '../../hooks/useResource';
import { filled } from '../../lib/format';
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
  attendanceStats,
  type AttendanceStatusFilter,
  formatMinutes,
  type MyAttendanceRecord,
  STATUS_FILTER_LABELS,
} from './attendanceStats';

type Row = MyAttendanceRecord;

const shiftOf = (r: Row) => filled(r.shift_name) ?? 'Unassigned';
const shiftHoursOf = (r: Row) =>
  r.shift_start && r.shift_end
    ? `${r.shift_start.slice(0, 5)} - ${r.shift_end.slice(0, 5)}`
    : undefined;
const entryOf = (r: Row) =>
  r.is_manual_entry ? 'Manual entry' : r.check_in_time ? 'Punched in' : undefined;
const checkOutOf = (r: Row) =>
  clock(r.check_out_time) ?? (r.check_in_time && isToday(r) ? 'On duty' : 'Not checked out');
const breakOf = (r: Row) =>
  r.total_break_minutes ? `${formatMinutes(r.total_break_minutes)} break` : 'No break';

const FACETS: Facet<Row>[] = [
  {
    id: 'shift',
    label: 'Shift',
    allLabel: 'All shifts',
    quick: true,
    value: shiftOf,
  },
  {
    id: 'entry',
    label: 'Entry',
    allLabel: 'Punched and manual',
    value: (r) => (r.is_manual_entry ? 'MANUAL' : 'PUNCH'),
    optionLabel: (v) => (v === 'MANUAL' ? 'Manual entry' : 'Punched in'),
    order: ['PUNCH', 'MANUAL'],
  },
];

const COLUMN_GROUPS = [
  { id: 'day', label: 'Day & shift', description: 'The day and the shift worked.' },
  { id: 'time', label: 'Time', description: 'Check in, check out and hours.' },
];

const COLUMNS: Column<Row>[] = [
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
    id: 'shift',
    header: 'Shift',
    group: 'day',
    sort: shiftOf,
    exportAs: [
      { header: 'Shift', value: shiftOf },
      { header: 'Shift Hours', value: shiftHoursOf },
    ],
    cell: (r) => <TwoLineCell main={shiftOf(r)} sub={shiftHoursOf(r)} />,
  },
  {
    id: 'check_in',
    header: 'Check in',
    group: 'time',
    sort: (r) => (r.check_in_time ? new Date(r.check_in_time).getTime() % 86_400_000 : 0),
    exportValue: (r) => clock(r.check_in_time),
    cell: (r) => (
      <TwoLineCell main={clock(r.check_in_time)} empty="Not checked in" sub={entryOf(r)} />
    ),
  },
  {
    id: 'check_out',
    header: 'Check out',
    group: 'time',
    sort: (r) => (r.check_out_time ? new Date(r.check_out_time).getTime() % 86_400_000 : 0),
    exportValue: (r) => clock(r.check_out_time),
    cell: (r) => <TwoLineCell main={clock(r.check_out_time)} empty={checkOutOf(r)} />,
  },
  {
    id: 'hours',
    header: 'Working hours',
    group: 'time',
    sort: (r) => r.total_working_minutes || 0,
    exportAs: [
      { header: 'Working Minutes', value: (r) => r.total_working_minutes || 0 },
      { header: 'Break Minutes', value: (r) => r.total_break_minutes ?? 0 },
    ],
    cell: (r) => <TwoLineCell main={formatMinutes(r.total_working_minutes)} sub={breakOf(r)} />,
  },
  {
    id: 'overtime',
    header: 'Overtime',
    group: 'time',
    hideBelow: 'lg',
    sort: (r) => r.overtime_minutes ?? 0,
    exportValue: (r) => r.overtime_minutes ?? 0,
    cell: (r) =>
      r.overtime_minutes ? (
        <span className="font-medium text-slate-900">{formatMinutes(r.overtime_minutes)}</span>
      ) : (
        <span className="ui-muted">None</span>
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
  {
    id: 'remarks',
    header: 'Remarks',
    group: 'day',
    hideBelow: 'xl',
    exportValue: (r) => filled(r.manual_reason) ?? r.remarks,
    cell: (r) => (
      <TwoLineCell
        main={filled(r.manual_reason) ?? r.remarks}
        empty="No remarks"
        className="max-w-48 2xl:max-w-72"
      />
    ),
  },
];

function AttendanceCard({ record: r }: { record: Row }) {
  return (
    <RecordCard
      testId={`attendance-card-${r.id}`}
      icon={CalendarCheck}
      name={dateLabel(r)}
      sub={`${weekdayLabel(r)} · ${shiftOf(r)}`}
      badge={<AttendanceStatusPill record={r} />}
      details={[
        { label: 'Check in', value: clock(r.check_in_time) ?? 'Not checked in', sub: entryOf(r) },
        { label: 'Check out', value: checkOutOf(r) },
        { label: 'Working hours', value: formatMinutes(r.total_working_minutes), sub: breakOf(r) },
        {
          label: 'Overtime',
          value: r.overtime_minutes ? formatMinutes(r.overtime_minutes) : 'None',
        },
      ]}
      footer={filled(r.manual_reason) ?? filled(r.remarks) ?? shiftHoursOf(r) ?? ''}
      actions={null}
    />
  );
}

/** The Dashboard tab of Doctor Attendance: the signed-in doctor's own days this month. */
export function DoctorAttendanceDashboard({
  resource,
  todayMinutes,
  onTabChange,
  extraActions,
  title = 'Doctor Attendance',
}: {
  resource: Resource<Row>;
  /** Work logged today; null while not known. */
  todayMinutes: number | null;
  onTabChange: (tab: AttendanceTab) => void;
  extraActions?: ReactNode;
  title?: string;
}) {
  const [status, setStatus] = useState<AttendanceStatusFilter | ''>('');
  const quickSelect = {
    label: 'Attendance status',
    allLabel: 'All statuses',
    labels: STATUS_FILTER_LABELS,
    value: status,
    onChange: setStatus,
  };
  const loaded = resource.syncedAt !== null;

  return (
    <DataView<Row>
      prefsKey="DOCTOR_ATTENDANCE_HISTORY"
      layout="workspace"
      accent="teal"
      title={title}
      subtitle="Your attendance this month: check in and out times, working hours and status per day."
      icon={Timer}
      noun="day"
      nounPlural="days"
      resource={resource}
      summary={
        <>
          <AttendanceTabs active="dashboard" onChange={onTabChange} />
          {resource.error && !loaded ? null : (
            <StatStrip
              label="Attendance summary"
              items={attendanceStats(resource.items, todayMinutes, status, setStatus)}
              loading={!loaded}
            />
          )}
          <QuickSelect placement="phone" {...quickSelect} />
        </>
      }
      searchPlaceholder="Search date, shift, status…"
      searchFields={(r) => [
        r.date,
        dateLabel(r),
        weekdayLabel(r),
        shiftOf(r),
        statusOf(r),
        r.manual_reason,
        r.remarks,
      ]}
      facets={FACETS}
      dateOf={(r) => dayOf(r).toISOString()}
      dateLabel="Attendance"
      activeTab={status}
      onTabChange={() => setStatus('')}
      // Late days count as present, as on the card.
      tabFilter={(r, tab) => r.status === tab || (tab === 'PRESENT' && r.status === 'LATE')}
      scope={status}
      toolbarExtra={<QuickSelect placement="toolbar" {...quickSelect} />}
      columnGroups={COLUMN_GROUPS}
      columns={COLUMNS}
      enableDesktopCardView
      desktopViewModePlacement="header"
      renderMobileCard={(r) => <AttendanceCard key={r.id} record={r} />}
      extraActions={extraActions}
      emptyTitle="No attendance this month"
      emptyHint="Days appear here once you check in from the Check In / Out tab."
    />
  );
}
