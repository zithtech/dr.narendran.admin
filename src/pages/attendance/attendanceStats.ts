import {
  CalendarCheck,
  CalendarX,
  Clock,
  Coffee,
  Hourglass,
  Timer,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';

import type { StatItem } from '../../components/ui/StatStrip';

/** One day of the signed-in user's attendance, as `GET attendance/my-history` lists it. */
export interface MyAttendanceRecord {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  shift_name?: string | null;
  shift_start?: string | null;
  shift_end?: string | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
  total_working_minutes: number;
  total_break_minutes?: number | null;
  overtime_minutes?: number | null;
  status: string;
  check_in_method?: string | null;
  is_manual_entry?: boolean;
  manual_reason?: string | null;
  remarks?: string | null;
}

export const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  HALF_DAY: 'Half day',
  ABSENT: 'Absent',
  ON_LEAVE: 'On leave',
  HOLIDAY: 'Holiday',
  WEEK_OFF: 'Week off',
  ON_DUTY_ROUNDS: 'On duty rounds',
};

/** The cards and the toolbar select narrow the list to one status. */
export type AttendanceStatusFilter = 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'ON_LEAVE';

export const STATUS_FILTER_LABELS: Record<AttendanceStatusFilter, string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  HALF_DAY: 'Half day',
  ABSENT: 'Absent',
  ON_LEAVE: 'On leave',
};

/** "8h 05m", or "45m" under an hour. */
export function formatMinutes(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(minutes ?? 0));
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  return hours ? `${hours}h ${String(rest).padStart(2, '0')}m` : `${rest}m`;
}

const SHIFT_MINUTES = 9 * 60;

/**
 * The cards of the doctor's own attendance this month. `todayMinutes` is the work logged
 * today, counting a shift still running; null while it is not known.
 */
export function attendanceStats(
  history: MyAttendanceRecord[],
  todayMinutes: number | null,
  status: AttendanceStatusFilter | '',
  onStatusChange: (status: AttendanceStatusFilter | '') => void,
): StatItem[] {
  const count = (own: string) => history.filter((r) => r.status === own).length;
  const filter = (own: AttendanceStatusFilter) => ({
    selected: status === own,
    onSelect: () => onStatusChange(status === own ? '' : own),
  });
  const late = count('LATE');
  // Late days count as present, as in the monthly figures of the API.
  const present = count('PRESENT') + late;
  const worked = history.reduce((sum, r) => sum + (r.total_working_minutes || 0), 0);
  const overtime = history.reduce((sum, r) => sum + (r.overtime_minutes ?? 0), 0);
  return [
    {
      id: 'today',
      label: "Today's duty",
      value: todayMinutes,
      format: formatMinutes,
      note:
        todayMinutes === null
          ? 'Not available'
          : `${Math.min(100, Math.round((todayMinutes / SHIFT_MINUTES) * 100))}% of a 9h shift`,
      icon: Clock,
    },
    {
      id: 'present',
      label: 'Days present',
      value: present,
      note: `${history.length} days recorded`,
      icon: CalendarCheck,
      ...filter('PRESENT'),
    },
    {
      id: 'late',
      label: 'Late arrivals',
      value: late,
      note: present ? `${Math.round((late / present) * 100)}% of days present` : 'This month',
      icon: TriangleAlert,
      tone: 'attention',
      ...filter('LATE'),
    },
    {
      id: 'half-day',
      label: 'Half days',
      value: count('HALF_DAY'),
      note: 'This month',
      icon: Hourglass,
      ...filter('HALF_DAY'),
    },
    {
      id: 'absent',
      label: 'Absent',
      value: count('ABSENT'),
      note: `${count('ON_LEAVE')} on leave`,
      icon: CalendarX,
      tone: 'attention',
      ...filter('ABSENT'),
    },
    {
      id: 'hours',
      label: 'Hours this month',
      value: worked,
      format: formatMinutes,
      note: overtime ? `${formatMinutes(overtime)} overtime` : 'No overtime',
      icon: Timer,
    },
  ];
}

const WEEK_TARGET_MINUTES = 40 * 60;

/** Sunday 00:00 of this week, as on the old cards. */
const startOfWeek = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());

/**
 * The cards of the Check In / Out tab: this week's and month's hours. `todayMinutes` is the work
 * logged today, counted when today has no record yet; `breakMinutesOf` gives each day's breaks.
 */
export function clockStats(
  history: MyAttendanceRecord[],
  todayMinutes: number | null,
  breakMinutesOf: (record: MyAttendanceRecord) => number,
  now = new Date(),
): StatItem[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = startOfWeek(now);
  const dayOf = (r: MyAttendanceRecord) => {
    const [y, m, d] = r.date.slice(0, 10).split('-').map(Number);
    return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  };
  const upToToday = history.filter((r) => dayOf(r) <= today);
  const thisMonth = upToToday.filter(
    (r) =>
      dayOf(r).getFullYear() === today.getFullYear() && dayOf(r).getMonth() === today.getMonth(),
  );
  const thisWeek = upToToday.filter((r) => dayOf(r) >= weekStart);
  const sum = (rows: MyAttendanceRecord[], of: (r: MyAttendanceRecord) => number) =>
    rows.reduce((total, r) => total + of(r), 0);
  const worked = (r: MyAttendanceRecord) => r.total_working_minutes || 0;

  const untracked =
    todayMinutes && !history.some((r) => dayOf(r).getTime() === today.getTime()) ? todayMinutes : 0;
  const week = sum(thisWeek, worked) + untracked;
  const month = sum(thisMonth, worked) + untracked;
  const daysWorked = thisMonth.filter((r) => worked(r) > 0).length + (untracked ? 1 : 0);
  const weekOvertime = sum(thisWeek, (r) => r.overtime_minutes ?? 0);
  const weekBreaks = sum(thisWeek, breakMinutesOf);
  const weekDays = thisWeek.filter((r) => worked(r) > 0).length + (untracked ? 1 : 0);

  return [
    {
      id: 'week',
      label: 'Hours this week',
      value: week,
      format: formatMinutes,
      note: `${Math.min(100, Math.round((week / WEEK_TARGET_MINUTES) * 100))}% of 40h`,
      icon: Clock,
    },
    {
      id: 'month',
      label: 'Hours this month',
      value: month,
      format: formatMinutes,
      note: `${daysWorked} ${daysWorked === 1 ? 'day' : 'days'} worked`,
      icon: Timer,
    },
    {
      id: 'average',
      label: 'Daily average',
      value: daysWorked ? Math.round(month / daysWorked) : 0,
      format: formatMinutes,
      note: 'Per day worked this month',
      icon: Hourglass,
    },
    {
      id: 'overtime',
      label: 'Overtime this week',
      value: weekOvertime,
      format: formatMinutes,
      note: weekOvertime ? 'Beyond shift hours' : 'No overtime',
      icon: TrendingUp,
    },
    {
      id: 'breaks',
      label: 'Breaks this week',
      value: weekBreaks,
      format: formatMinutes,
      note: weekDays ? `${formatMinutes(weekBreaks / weekDays)} a day` : 'No days worked',
      icon: Coffee,
    },
    {
      id: 'days',
      label: 'Days worked',
      value: daysWorked,
      note: `${weekDays} this week`,
      icon: CalendarCheck,
    },
  ];
}
