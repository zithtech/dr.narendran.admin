import { CalendarX, Percent, Plane, Stethoscope, TriangleAlert, Users } from 'lucide-react';

import type { StatItem } from '../../components/ui/StatStrip';
import type { AttendanceStatusFilter } from './attendanceStats';

/** `GET attendance/admin/dashboard?date=`: the hospital's attendance on one day. */
export interface DashboardStats {
  date: string;
  total_doctors: number;
  active_doctors_on_duty: number;
  total_staff: number;
  active_staff_on_duty: number;
  late_arrivals_today: number;
  absent_today: number;
  on_leave_today: number;
  department_breakdown: {
    department: string;
    total: number;
    present: number;
    percentage: number;
  }[];
  recent_punches: {
    user_id: string;
    user_name: string;
    user_type: string;
    role: string;
    punch_type: string;
    punched_at: string;
    shift_name: string;
    status: string;
  }[];
}

export type MemberRole = 'ADMIN' | 'DOCTOR' | 'STAFF';

export const ROLE_LABELS: Record<MemberRole, string> = {
  DOCTOR: 'Doctors',
  STAFF: 'Staff',
  ADMIN: 'Admins',
};

/** The filters the cards set: status and role, either may be empty. */
export interface AttendanceScope {
  status: AttendanceStatusFilter | '';
  role: MemberRole | '';
}

export const NO_SCOPE: AttendanceScope = { status: '', role: '' };

/** The scope travels to the list as one tab value: "status|role". */
export const joinScope = ({ status, role }: AttendanceScope) =>
  status || role ? `${status}|${role}` : '';

export function splitScope(tab: string | undefined): AttendanceScope {
  const [status = '', role = ''] = (tab ?? '').split('|');
  return {
    status: status as AttendanceStatusFilter | '',
    role: role as MemberRole | '',
  };
}

/**
 * The cards of the Attendance & Shifts page for one day. Clicking a card narrows the
 * records to it; `stats` is null while the day's summary loads.
 */
export function adminAttendanceStats(
  stats: DashboardStats | null,
  scope: AttendanceScope,
  onScopeChange: (scope: AttendanceScope) => void,
): StatItem[] {
  const known = stats !== null;
  const value = (of: (s: DashboardStats) => number) => (stats ? (of(stats) ?? 0) : null);
  const pick = (next: AttendanceScope) => {
    const selected = scope.status === next.status && scope.role === next.role;
    return { selected, onSelect: () => onScopeChange(selected ? NO_SCOPE : next) };
  };
  const members = stats ? (stats.total_doctors || 0) + (stats.total_staff || 0) : 0;
  const onDuty = stats
    ? (stats.active_doctors_on_duty || 0) + (stats.active_staff_on_duty || 0)
    : 0;

  return [
    {
      id: 'doctors',
      label: 'Doctors on duty',
      value: value((s) => s.active_doctors_on_duty),
      note: known ? `of ${stats.total_doctors || 0} doctors` : 'Loading',
      icon: Stethoscope,
      ...pick({ status: '', role: 'DOCTOR' }),
    },
    {
      id: 'staff',
      label: 'Staff on duty',
      value: value((s) => s.active_staff_on_duty),
      note: known ? `of ${stats.total_staff || 0} staff` : 'Loading',
      icon: Users,
      ...pick({ status: '', role: 'STAFF' }),
    },
    {
      id: 'late',
      label: 'Late arrivals',
      value: value((s) => s.late_arrivals_today),
      note: 'After the shift start',
      icon: TriangleAlert,
      tone: 'attention',
      ...pick({ status: 'LATE', role: '' }),
    },
    {
      id: 'absent',
      label: 'Absent',
      value: value((s) => s.absent_today),
      note: 'No check in',
      icon: CalendarX,
      tone: 'attention',
      ...pick({ status: 'ABSENT', role: '' }),
    },
    {
      id: 'leave',
      label: 'On leave',
      value: value((s) => s.on_leave_today),
      note: 'Approved leave',
      icon: Plane,
      ...pick({ status: 'ON_LEAVE', role: '' }),
    },
    {
      id: 'rate',
      label: 'Attendance rate',
      value: known && members ? Math.round((onDuty / members) * 100) : null,
      format: (v) => `${v}%`,
      note: known ? `${onDuty} of ${members} on duty` : 'Loading',
      icon: Percent,
    },
  ];
}
