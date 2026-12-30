import { App } from 'antd';
import { CalendarDays, Clock, ListTree, Pencil, Trash2, UserCheck } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { RecordAction, RecordCard, TwoLineCell } from '../../components/RecordCard';
import { type Column, DataView, PrimaryCell } from '../../components/ui/DataView';
import { ConfirmDialog } from '../../components/ui/Modal';
import { QuickSelect } from '../../components/ui/QuickSelect';
import { type AttentionItem, SectionDrawer } from '../../components/ui/SectionDrawer';
import type { ServerListQuery, ServerPage, ServerResource } from '../../hooks/useServerResource';
import { filled } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import {
  type AttendanceScope,
  joinScope,
  type MemberRole,
  NO_SCOPE,
  ROLE_LABELS,
  splitScope,
} from './adminAttendanceStats';
import {
  AttendanceStatusPill,
  clock,
  dateLabel,
  isToday,
  statusOf,
  weekdayLabel,
} from './AttendanceListParts';
import { type AttendanceRange, isOneDay } from './attendanceRange';
import {
  type AttendancePunchItem,
  computeBreakSecondsFromPunches,
  computeSessionsFromRecord,
} from './attendanceSessions';
import { formatMinutes, STATUS_FILTER_LABELS } from './attendanceStats';
import { breakLabel, SessionLine } from './DoctorClockInOut';

/** One member's attendance on one day, as `GET attendance/admin/records` lists it. */
export interface AdminAttendanceRecord {
  id: string;
  user_id: string;
  user_name?: string;
  user_role?: string;
  department?: string;
  user_type: string;
  date: string;
  shift?: {
    id: string;
    name: string;
    start_time: string;
    end_time: string;
    color_code?: string;
  } | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
  total_working_minutes: number;
  total_break_minutes?: number;
  overtime_minutes: number;
  status: string;
  check_in_method: string;
  is_manual_entry: boolean;
  manual_reason?: string | null;
  punches?: AttendancePunchItem[];
}

type Row = AdminAttendanceRecord;

/** One page of the records of the chosen days, newest day first; the status and role come in the scope tab. */
export async function fetchAttendancePage(
  range: AttendanceRange,
  q: ServerListQuery,
): Promise<ServerPage<Row>> {
  const { status, role } = splitScope(q.tab);
  const res = await api.get<{ data?: { records?: Row[]; total?: number } }>(
    'attendance/admin/records',
    {
      params: {
        startDate: range.from,
        endDate: range.to,
        page: q.page,
        limit: q.perPage,
        ...(role ? { userType: role } : {}),
        ...(status ? { status } : {}),
        ...(q.search ? { search: q.search } : {}),
      },
    },
  );
  const records = res.data.data?.records ?? [];
  const total = res.data.data?.total ?? records.length;
  return { items: records, total, overall: total };
}

const TYPE_LABELS: Record<string, string> = { DOCTOR: 'Doctor', STAFF: 'Staff', ADMIN: 'Admin' };

export const memberOf = (r: Row) =>
  filled(r.user_name) ??
  (r.user_type === 'ADMIN'
    ? 'Administrator'
    : r.user_type === 'DOCTOR'
      ? 'Doctor'
      : 'Staff member');
const typeOf = (r: Row) => TYPE_LABELS[r.user_type] ?? 'Staff';
const roleLineOf = (r: Row) =>
  [filled(r.user_role) ?? typeOf(r), filled(r.department)].filter(Boolean).join(' · ');
const shiftOf = (r: Row) =>
  r.shift
    ? `${r.shift.name} · ${r.shift.start_time.slice(0, 5)}–${r.shift.end_time.slice(0, 5)}`
    : undefined;
const breakSecondsOf = (r: Row) =>
  computeBreakSecondsFromPunches(r.punches, r.total_break_minutes ?? 0);
const sessionsOf = (r: Row) => computeSessionsFromRecord(r);
const workSessionCount = (r: Row) => sessionsOf(r).filter((s) => s.type === 'WORK').length;
const isOpenToday = (r: Row) => Boolean(r.check_in_time) && !r.check_out_time && isToday(r);
const checkOutOf = (r: Row) =>
  clock(r.check_out_time) ?? (isOpenToday(r) ? 'On duty' : 'Not checked out');
const sessionsLabel = (r: Row) => {
  const n = workSessionCount(r);
  return n ? `${n} ${n === 1 ? 'session' : 'sessions'}` : 'No sessions';
};

const COLUMN_GROUPS = [
  { id: 'member', label: 'Member', description: 'Who, their role and shift.' },
  { id: 'time', label: 'Time', description: 'Day, check in, check out, breaks and work.' },
];

function columns(openSessions: (r: Row) => void): Column<Row>[] {
  return [
    {
      id: 'member',
      header: 'Member',
      group: 'member',
      hideable: false,
      sort: (r) => memberOf(r).toLowerCase(),
      exportAs: [
        { header: 'Member', value: memberOf },
        { header: 'Role', value: roleLineOf },
      ],
      cell: (r) => <PrimaryCell name={memberOf(r)} sub={roleLineOf(r)} />,
    },
    {
      id: 'type',
      header: 'Type & shift',
      group: 'member',
      hideBelow: '2xl',
      sort: typeOf,
      exportAs: [
        { header: 'Type', value: typeOf },
        { header: 'Shift', value: (r) => shiftOf(r) ?? '' },
      ],
      cell: (r) => <TwoLineCell main={typeOf(r)} sub={shiftOf(r) ?? 'No shift set'} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'member',
      sort: statusOf,
      exportValue: statusOf,
      cell: (r) => <AttendanceStatusPill record={r} />,
    },
    {
      id: 'date',
      header: 'Date',
      group: 'time',
      exportValue: (r) => r.date.slice(0, 10),
      cell: (r) => (
        <TwoLineCell main={dateLabel(r)} sub={weekdayLabel(r)} className="whitespace-nowrap" />
      ),
    },
    {
      id: 'check_in',
      header: 'Clock in',
      group: 'time',
      exportValue: (r) => clock(r.check_in_time),
      cell: (r) => (
        <TwoLineCell
          main={clock(r.check_in_time)}
          empty="Not checked in"
          sub={r.is_manual_entry ? 'Manual entry' : undefined}
          className="whitespace-nowrap"
        />
      ),
    },
    {
      id: 'check_out',
      header: 'Clock out',
      group: 'time',
      exportValue: (r) => clock(r.check_out_time),
      cell: (r) =>
        r.check_out_time ? (
          <span className="font-medium whitespace-nowrap text-slate-900">
            {clock(r.check_out_time)}
          </span>
        ) : isOpenToday(r) ? (
          <span className="text-xs font-semibold text-emerald-600">On duty</span>
        ) : (
          <span className="ui-muted">Not checked out</span>
        ),
    },
    {
      id: 'break',
      header: 'Break',
      group: 'time',
      hideBelow: 'xl',
      exportValue: (r) => Math.round(breakSecondsOf(r) / 60),
      cell: (r) => {
        const seconds = breakSecondsOf(r);
        return seconds > 0 ? (
          <span className="rounded border border-amber-200/70 bg-amber-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-700">
            {breakLabel(seconds)}
          </span>
        ) : (
          <span className="ui-muted">No break</span>
        );
      },
    },
    {
      id: 'work',
      header: 'Work hours',
      group: 'time',
      sort: (r) => r.total_working_minutes || 0,
      exportValue: (r) => r.total_working_minutes || 0,
      cell: (r) => (
        <span className="font-semibold whitespace-nowrap text-slate-900">
          {formatMinutes(r.total_working_minutes)}
        </span>
      ),
    },
    {
      id: 'sessions',
      header: 'Sessions',
      group: 'time',
      hideBelow: 'xl',
      exportValue: workSessionCount,
      cell: (r) =>
        sessionsOf(r).length ? (
          <button
            type="button"
            className="ui-tap cursor-pointer text-left font-medium whitespace-nowrap text-blue-700 hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              openSessions(r);
            }}
            aria-label={`Sessions of ${memberOf(r)}`}
          >
            {sessionsLabel(r)}
          </button>
        ) : (
          <span className="ui-muted">No sessions</span>
        ),
    },
  ];
}

function RecordCardView({
  record: r,
  actions,
  onOpen,
}: {
  record: Row;
  actions: ReactNode;
  onOpen: () => void;
}) {
  return (
    <RecordCard
      testId={`attendance-record-${r.id}`}
      icon={UserCheck}
      name={memberOf(r)}
      sub={roleLineOf(r)}
      badge={<AttendanceStatusPill record={r} />}
      details={[
        {
          label: 'Clock in',
          value: clock(r.check_in_time) ?? 'Not checked in',
          sub: r.is_manual_entry ? 'Manual entry' : undefined,
        },
        { label: 'Clock out', value: checkOutOf(r) },
        { label: 'Break', value: breakLabel(breakSecondsOf(r)) },
        { label: 'Work hours', value: formatMinutes(r.total_working_minutes) },
      ]}
      footer={[dateLabel(r), shiftOf(r), sessionsLabel(r)].filter(Boolean).join(' · ')}
      actions={actions}
      onOpen={onOpen}
    />
  );
}

/** The Manage Attendance tab: every member's record on the chosen days, paged by the server. */
const METHOD_LABELS: Record<string, string> = {
  APP: 'Mobile app',
  MOBILE: 'Mobile app',
  WEB: 'Web',
  MANUAL: 'Manual entry',
  BIOMETRIC: 'Biometric',
  QR: 'QR code',
};
const methodOf = (r: Row) =>
  r.is_manual_entry
    ? 'Manual entry'
    : (METHOD_LABELS[r.check_in_method?.toUpperCase()] ?? filled(r.check_in_method));

/** One member's day in the section drawer: details, hours, then sessions, with edit and delete. */
function AttendanceRecordDrawer({
  record: r,
  onClose,
  onEdit,
  onDelete,
}: {
  record: Row;
  onClose: () => void;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => Promise<unknown>) | undefined;
}) {
  const { message } = App.useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sessions = sessionsOf(r);
  const openToday = isOpenToday(r);
  const edit = onEdit && { label: 'Edit record', onClick: onEdit };
  const attention: AttentionItem[] = [];
  if (r.check_in_time && !r.check_out_time && !isToday(r))
    attention.push({
      label: 'No clock out recorded',
      action: edit && { ...edit, label: 'Add clock out' },
    });
  if (r.is_manual_entry && !filled(r.manual_reason))
    attention.push({
      label: 'Manual entry without a reason',
      action: edit && { ...edit, label: 'Add reason' },
    });
  if (r.check_in_time && sessions.length === 0)
    attention.push({ label: 'No session punches recorded' });
  if (!r.shift) attention.push({ label: 'No shift set' });
  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Attendance record"
        name={memberOf(r)}
        status={{ label: statusOf(r), active: Boolean(r.check_in_time) }}
        facts={[roleLineOf(r), `${dateLabel(r)}, ${weekdayLabel(r)}`, sessionsLabel(r)]}
        actions={
          <>
            {onEdit && (
              <button type="button" className="sd-btn is-primary" onClick={onEdit}>
                <Pencil size={15} aria-hidden="true" />
                Edit record
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="sd-btn is-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                Delete
              </button>
            )}
          </>
        }
        summary={{
          title: memberOf(r),
          lines: [roleLineOf(r), `${dateLabel(r)} · ${statusOf(r)}`],
        }}
        attention={attention}
        sections={[
          {
            id: 'overview',
            nav: 'Overview',
            title: 'Attendance',
            icon: CalendarDays,
            rows: [
              { label: 'Status', value: <AttendanceStatusPill record={r} /> },
              { label: 'Date', value: dateLabel(r), sub: weekdayLabel(r) },
              { label: 'Member type', value: typeOf(r) },
              { label: 'Shift', value: shiftOf(r), empty: 'No shift set' },
              {
                label: 'Check-in method',
                value: methodOf(r),
                sub: r.is_manual_entry && filled(r.manual_reason),
              },
            ],
          },
          {
            id: 'hours',
            nav: 'Hours',
            title: 'Clock times & hours',
            icon: Clock,
            rows: [
              { label: 'Clock in', value: clock(r.check_in_time), empty: 'Not checked in' },
              { label: 'Clock out', value: checkOutOf(r) },
              { label: 'Work hours', value: formatMinutes(r.total_working_minutes) },
              { label: 'Break', value: breakLabel(breakSecondsOf(r)) },
              {
                label: 'Overtime',
                value: r.overtime_minutes > 0 ? formatMinutes(r.overtime_minutes) : 'None',
              },
            ],
          },
          {
            id: 'sessions',
            nav: 'Sessions',
            title: `Sessions & breaks (${sessions.length})`,
            icon: ListTree,
            count: sessions.length,
            children: sessions.length ? (
              <ol className="sd-sessions" aria-label="Sessions">
                {sessions.map((s) => (
                  <SessionLine key={s.id} session={s} openToday={openToday} />
                ))}
              </ol>
            ) : (
              <p className="m-0">No individual session punches recorded for this date.</p>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete attendance record?"
        message={
          <>
            The record of <strong>{memberOf(r)}</strong> on {dateLabel(r)} and its sessions are
            deleted for good.
          </>
        }
        onConfirm={async () => {
          try {
            await onDelete?.();
            void message.success('Attendance record deleted');
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            void message.error(getErrorMessage(err, 'Failed to delete the attendance record.'));
            setConfirmDelete(false);
          }
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}

export function AttendanceRecordsList({
  resource,
  title,
  summary,
  range,
  scope,
  onScopeChange,
  extraActions,
  onExport,
  onCreate,
  onEdit,
  onDelete,
  canCreate,
  canUpdate,
  canDelete,
}: {
  resource: ServerResource<Row>;
  title: string;
  /** Tabs and cards, under the title. */
  summary: ReactNode;
  /** The chosen days. */
  range: AttendanceRange;
  scope: AttendanceScope;
  onScopeChange: (scope: AttendanceScope) => void;
  extraActions: ReactNode;
  onExport: () => void;
  onCreate: () => void;
  onEdit: (r: Row) => void;
  onDelete: (r: Row) => Promise<unknown>;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = resource.items.find((r) => r.id === openId) ?? null;
  const cols = useMemo(() => columns((r) => setOpenId(r.id)), []);
  const statusSelect = {
    label: 'Attendance status',
    allLabel: 'All statuses',
    labels: STATUS_FILTER_LABELS,
    value: scope.status,
    onChange: (status: AttendanceScope['status']) => onScopeChange({ ...scope, status }),
  };
  const roleSelect = {
    label: 'Member role',
    allLabel: 'All roles',
    labels: ROLE_LABELS,
    value: scope.role,
    onChange: (role: MemberRole | '') => onScopeChange({ ...scope, role }),
  };
  const sessionsButton = (r: Row) =>
    sessionsOf(r).length ? (
      <RecordAction
        icon={ListTree}
        label={`View the sessions of ${memberOf(r)}`}
        onClick={() => setOpenId(r.id)}
      />
    ) : null;

  return (
    <>
      <DataView<Row>
        moduleSlug="ATTENDANCE"
        fallbackSlugs={['STAFF', 'USERS']}
        prefsKey="ADMIN_ATTENDANCE_RECORDS"
        layout="workspace"
        accent="teal"
        title={title}
        subtitle="Every member's attendance on the chosen days: check in and out, breaks, sessions and status."
        icon={UserCheck}
        noun="record"
        nounPlural="records"
        resource={resource}
        summary={
          <>
            {summary}
            <QuickSelect placement="phone" {...statusSelect} />
            <QuickSelect placement="phone" {...roleSelect} />
          </>
        }
        searchPlaceholder="Search member name or email…"
        searchFields={(r) => [memberOf(r), r.department, r.user_role]}
        facets={[]}
        activeTab={joinScope(scope)}
        onTabChange={() => onScopeChange(NO_SCOPE)}
        scope={`${range.from}|${range.to}|${joinScope(scope)}`}
        toolbarExtra={
          <>
            <QuickSelect placement="toolbar" {...statusSelect} />
            <QuickSelect placement="toolbar" {...roleSelect} />
          </>
        }
        columnGroups={COLUMN_GROUPS}
        columns={cols}
        onRowClick={(r) => setOpenId(r.id)}
        activeId={openId}
        onEdit={onEdit}
        onDelete={onDelete}
        nameOf={(r) => `the record of ${memberOf(r)} on ${dateLabel(r)}`}
        deleteWarning="The record and its sessions are deleted for good."
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
        createLabel="Add Record"
        onCreate={onCreate}
        onExport={onExport}
        exportLabel="Export CSV"
        extraActions={extraActions}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(
          r,
          { onEdit: edit, onDelete: remove, isUpdateAllowed, isDeleteAllowed },
        ) => (
          <RecordCardView
            key={r.id}
            record={r}
            onOpen={() => setOpenId(r.id)}
            actions={
              <div className="flex items-center gap-1">
                {sessionsButton(r)}
                {isUpdateAllowed && edit && (
                  <RecordAction
                    icon={Pencil}
                    label={`Edit the record of ${memberOf(r)}`}
                    text="Edit"
                    onClick={edit}
                  />
                )}
                {isDeleteAllowed && remove && (
                  <RecordAction
                    icon={Trash2}
                    label={`Delete the record of ${memberOf(r)}`}
                    text="Delete"
                    onClick={remove}
                  />
                )}
              </div>
            }
          />
        )}
        emptyTitle={isOneDay(range) ? 'No attendance on this day' : 'No attendance on these days'}
        emptyHint="Records appear as members clock in, or add one with Add Record."
      />
      {open && (
        <AttendanceRecordDrawer
          record={open}
          onClose={() => setOpenId(null)}
          onEdit={canUpdate ? () => onEdit(open) : undefined}
          onDelete={
            canDelete
              ? async () => {
                  await onDelete(open);
                  await resource.refresh();
                }
              : undefined
          }
        />
      )}
    </>
  );
}
