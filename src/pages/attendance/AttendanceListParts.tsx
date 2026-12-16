import { Clock, LayoutDashboard, type LucideIcon, UserCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { StatusPill, type StatusTone } from '../../components/ui/CommonTable';
import { cx } from '../../components/ui/primitives';
import { filled } from '../../lib/format';
import { ATTENDANCE_STATUS_LABELS, type MyAttendanceRecord } from './attendanceStats';

/** Parts shared by the tabs of the attendance pages. */

type Row = Pick<MyAttendanceRecord, 'date' | 'status'>;

const STATUS_TONES: Record<string, StatusTone> = {
  PRESENT: 'green',
  LATE: 'amber',
  HALF_DAY: 'amber',
  ABSENT: 'red',
  ON_LEAVE: 'blue',
};

export const statusOf = (r: Row) =>
  ATTENDANCE_STATUS_LABELS[r.status] ?? filled(r.status) ?? 'Unknown';

export const AttendanceStatusPill = ({ record: r }: { record: Row }) => (
  <StatusPill label={statusOf(r)} tone={STATUS_TONES[r.status] ?? 'gray'} />
);

/** A YYYY-MM-DD day read as a local date, so it never shifts by a time zone. */
export const dayOf = (r: Row) => {
  const [y, m, d] = r.date.slice(0, 10).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};
export const isToday = (r: Row) => dayOf(r).toDateString() === new Date().toDateString();
export const dateLabel = (r: Row) =>
  dayOf(r).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const weekdayLabel = (r: Row) =>
  isToday(r) ? 'Today' : dayOf(r).toLocaleDateString('en-IN', { weekday: 'long' });

export const clock = (iso: string | null | undefined) =>
  iso
    ? new Date(iso)
        .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
        .toLowerCase()
    : undefined;

export type AttendanceTab = 'check-in' | 'dashboard' | 'manage';

const TABS: { id: AttendanceTab; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'check-in', label: 'Check In / Out', icon: Clock },
  { id: 'manage', label: 'Manage Attendance', icon: UserCheck },
];

/** The tabs of the doctor's and staff member's own attendance. */
export const PERSONAL_TABS: AttendanceTab[] = ['dashboard', 'check-in'];

/** The tabs of the attendance page, in the row under the title. */
export function AttendanceTabs({
  active,
  onChange,
  tabs = PERSONAL_TABS,
}: {
  active: AttendanceTab;
  onChange: (tab: AttendanceTab) => void;
  /** The tabs this user may open, in this order of TABS. */
  tabs?: AttendanceTab[] | undefined;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  // Coming back from the other tab: keep the keyboard focus on the tabs.
  useEffect(() => {
    if (document.activeElement === document.body) activeButton.current?.focus();
  }, []);
  return (
    <div
      role="group"
      aria-label="Attendance sections"
      className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-100 px-2.5"
    >
      {TABS.filter((t) => tabs.includes(t.id)).map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          ref={active === id ? activeButton : undefined}
          type="button"
          aria-pressed={active === id}
          onClick={() => onChange(id)}
          className={cx(
            'ui-tap inline-flex h-9 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
            active === id
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <Icon size={13} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
