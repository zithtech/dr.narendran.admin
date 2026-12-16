import type { DoctorAvailabilitySlot, DoctorBlockedDate } from '../../api/doctorAvailabilityApi';

/** Figures and helpers of the Availability & Slots page. */

export const DAYS_OF_WEEK = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export const DEFAULT_SLOT_LENGTH = 30;

export type SlotStatus = 'ACTIVE' | 'INACTIVE';
export const SLOT_STATUS_LABELS: Record<SlotStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
};

export type BlockStatus = 'UPCOMING' | 'TODAY' | 'PAST';
export const BLOCK_STATUS_LABELS: Record<BlockStatus, string> = {
  TODAY: 'Today',
  UPCOMING: 'Upcoming',
  PAST: 'Past',
};

/** Minutes since midnight of "HH:mm" or "HH:mm:ss". */
export function minutesOf(time: string | null | undefined): number {
  const [h = '0', m = '0'] = (time ?? '').split(':');
  const total = Number(h) * 60 + Number(m);
  return Number.isFinite(total) ? total : 0;
}

/** "9:00 AM" from "09:00" or "09:00:00". */
export function formatTime12(time: string | null | undefined): string {
  if (!time) return '';
  const minutes = minutesOf(time);
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** "8h 30m", "45m", "8h". */
export function formatSpan(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

export const slotLengthOf = (s: DoctorAvailabilitySlot) => s.slot_length || DEFAULT_SLOT_LENGTH;
export const sessionMinutesOf = (s: DoctorAvailabilitySlot) =>
  Math.max(0, minutesOf(s.end_time) - minutesOf(s.start_time));
/** Appointments that fit in one session. */
export const bookableOf = (s: DoctorAvailabilitySlot) =>
  Math.floor(sessionMinutesOf(s) / slotLengthOf(s));

export const dayIndexOf = (day: string) => DAYS_OF_WEEK.indexOf(day as DayOfWeek);

/** Slots in week order: Monday first, then by start time. */
export function weekOrder(slots: DoctorAvailabilitySlot[]): DoctorAvailabilitySlot[] {
  return [...slots].sort(
    (a, b) =>
      dayIndexOf(a.day_of_week) - dayIndexOf(b.day_of_week) ||
      minutesOf(a.start_time) - minutesOf(b.start_time),
  );
}

/** The same session saved twice is listed once. */
export function uniqueSlots(slots: DoctorAvailabilitySlot[]): DoctorAvailabilitySlot[] {
  const seen = new Set<string>();
  return slots.filter((s) => {
    const key = [
      s.doctor_id,
      s.branch_id,
      s.day_of_week,
      s.start_time.slice(0, 5),
      s.end_time.slice(0, 5),
      s.status,
    ].join('_');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function uniqueBlocks(blocks: DoctorBlockedDate[]): DoctorBlockedDate[] {
  const seen = new Set<string>();
  return blocks.filter((b) => {
    const key = `${b.blocked_date}_${b.start_time.slice(0, 5)}_${b.end_time.slice(0, 5)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const blockStatusOf = (b: DoctorBlockedDate): BlockStatus => b.status ?? 'UPCOMING';
export const isAllDay = (b: DoctorBlockedDate) =>
  Boolean(b.is_all_day) || (minutesOf(b.start_time) === 0 && minutesOf(b.end_time) >= 23 * 60 + 59);

/** Working time and bookable appointments of the active sessions in `slots`. */
export function totalsOf(slots: DoctorAvailabilitySlot[]) {
  const active = slots.filter((s) => s.status === 'ACTIVE');
  return {
    sessions: active.length,
    minutes: active.reduce((sum, s) => sum + sessionMinutesOf(s), 0),
    bookable: active.reduce((sum, s) => sum + bookableOf(s), 0),
  };
}

/** One line about a weekday: its hours and how many appointments fit. */
export function daySummary(daySlots: DoctorAvailabilitySlot[]): string {
  const active = weekOrder(daySlots.filter((s) => s.status === 'ACTIVE'));
  const [first] = active;
  if (!first) return daySlots.length ? 'Inactive hours only' : 'Day off';
  const end = active.reduce(
    (last, s) => (minutesOf(s.end_time) > minutesOf(last) ? s.end_time : last),
    first.end_time,
  );
  const { bookable } = totalsOf(active);
  return [
    `${formatTime12(first.start_time)} – ${formatTime12(end)}`,
    active.length > 1 ? `${active.length} sessions` : '',
    `${bookable} ${bookable === 1 ? 'appt' : 'appts'}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
