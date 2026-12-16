/**
 * Shapes returned by the backend `/api/shifts` module. Every shift a person
 * works is resolved centrally on the server; the UI never invents a default.
 */

export const SHIFT_CATEGORIES = ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'CUSTOM'] as const;
export type ShiftCategory = (typeof SHIFT_CATEGORIES)[number];

export const ASSIGNMENT_TYPES = [
  'DAILY',
  'EXCEPTION',
  'WEEKLY',
  'MONTHLY',
  'DATE_RANGE',
  'ROTATIONAL',
] as const;
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];

export const ASSIGNMENT_TYPE_LABEL: Record<AssignmentType, string> = {
  DAILY: 'Daily (single date)',
  EXCEPTION: 'Exception (approved one-off)',
  WEEKLY: 'Weekly schedule',
  MONTHLY: 'Monthly',
  DATE_RANGE: 'Date range',
  ROTATIONAL: 'Rotational',
};

export const SHORT_TYPE_LABEL: Record<AssignmentType, string> = {
  DAILY: 'Daily',
  EXCEPTION: 'Exception',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  DATE_RANGE: 'Date range',
  ROTATIONAL: 'Rotational',
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export type ShiftResolutionStatus = 'ASSIGNED' | 'WEEK_OFF' | 'UNASSIGNED';

export interface Shift {
  id: string;
  name: string;
  code: string;
  shift_type: string;
  description: string | null;
  start_time: string;
  end_time: string;
  break_minutes: number;
  grace_period_minutes: number;
  applicable_roles: string[] | null;
  department: string | null;
  branch_id: string | null;
  branch_name?: string | null;
  color_code: string;
  is_active: boolean;
  /** Mirrors is_active so the shared status facet works. */
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at?: string;
  crosses_midnight?: boolean;
  duration_minutes?: number;
  working_minutes?: number;
  active_assignments?: number;
}

export interface ShiftMeta {
  roles: string[];
  departments: string[];
  branches: { id: string; name: string; hospital_id: string | null }[];
  categories: string[];
  assignmentTypes: string[];
  today: string;
}

export interface CellShift {
  id: string;
  name: string;
  code: string;
  start_time: string;
  end_time: string;
  color_code: string;
  crosses_midnight?: boolean;
  working_minutes?: number;
}

export interface Resolution {
  status: ShiftResolutionStatus;
  source: AssignmentType | null;
  conflict: boolean;
  assignment_id: string | null;
  shift: CellShift | null;
}

export interface DirectoryUser {
  user_id: string;
  doctor_id?: string | null;
  staff_id?: string | null;
  name: string;
  role: string | null;
  user_type: string;
  department: string | null;
  branch_id: string | null;
  branch_name: string | null;
  status: string | null;
  email: string | null;
  active: boolean;
}

export interface PersonWithShift extends DirectoryUser {
  today: Resolution;
}

export interface CalendarUser extends DirectoryUser {
  days: Record<string, Resolution>;
}

export interface CalendarData {
  from: string;
  to: string;
  dates: string[];
  users: CalendarUser[];
  summary: { users: number; unassignedCells: number; conflictCells: number };
}

export interface AssignmentRecord {
  id: string;
  user_id: string;
  user_name: string;
  user_role: string | null;
  branch_name: string | null;
  shift_id: string | null;
  shift_name: string | null;
  shift_code: string | null;
  color_code: string | null;
  assignment_type: AssignmentType;
  day_of_week: number | null;
  specific_date: string | null;
  effective_from: string;
  effective_to: string | null;
  is_week_off: boolean;
  rotation_steps: { shift_id: string | null; days: number; shift_name: string | null }[];
  status: 'ACTIVE' | 'CANCELLED';
  approval_status: string;
  notes: string | null;
  batch_id: string | null;
  assigned_by_name: string | null;
  cancelled_by_name: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
}

export interface AssignmentConflict {
  assignment_id: string;
  user_id: string;
  user_name: string;
  existing: string;
  incoming: string;
}

export interface AssignmentResult {
  dryRun: boolean;
  batchId?: string;
  users: number;
  assignments: number;
  replaced?: number;
  conflicts: AssignmentConflict[];
}

/** "21:00:00" → "21:00". */
export const hhmm = (t: string | null | undefined): string => (t ? t.slice(0, 5) : '');

export function shiftWindow(s: {
  start_time: string;
  end_time: string;
  crosses_midnight?: boolean | undefined;
}): string {
  const overnight = s.crosses_midnight ?? hhmm(s.end_time) <= hhmm(s.start_time);
  return `${hhmm(s.start_time)} – ${hhmm(s.end_time)}${overnight ? ' (+1 day)' : ''}`;
}

export function minutesLabel(mins: number | null | undefined): string {
  if (mins == null || !Number.isFinite(mins)) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export const titleCase = (v: string | null | undefined): string =>
  (v ?? '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

/** Local-date helpers on YYYY-MM-DD strings (no timezone drift). */
export function addDaysStr(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function dayOfWeekStr(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

export function describeAssignment(a: AssignmentRecord): string {
  const what = a.is_week_off || !a.shift_id ? 'Weekly off' : (a.shift_name ?? 'Unknown shift');
  switch (a.assignment_type) {
    case 'DAILY':
    case 'EXCEPTION':
      return `${what} on ${a.specific_date ?? a.effective_from}`;
    case 'WEEKLY':
      return `${what} every ${WEEKDAYS[a.day_of_week ?? 0]}`;
    case 'ROTATIONAL':
      return a.rotation_steps.map((s) => `${s.days}× ${s.shift_name ?? 'Off'}`).join(' → ');
    default:
      return what;
  }
}

export interface PeopleFilterState {
  role?: string | undefined;
  department?: string | undefined;
  branchId?: string | undefined;
  search?: string | undefined;
}

export function filterQuery(f: PeopleFilterState): string {
  const p = new URLSearchParams();
  if (f.role) p.set('role', f.role);
  if (f.department) p.set('department', f.department);
  if (f.branchId) p.set('branchId', f.branchId);
  if (f.search?.trim()) p.set('search', f.search.trim());
  return p.toString();
}
