import { CalendarClock, CalendarOff, CalendarX, Clock, Coffee, Users } from 'lucide-react';

import type { DoctorAvailabilitySlot, DoctorBlockedDate } from '../../api/doctorAvailabilityApi';
import type { StatItem } from '../../components/ui/StatStrip';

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

export interface StatFilters {
  slotStatus: SlotStatus | '';
  blockStatus: BlockStatus | '';
  onSlotStatus: (status: SlotStatus | '') => void;
  onBlockStatus: (status: BlockStatus | '') => void;
}

/** Six cards: the doctor's working week, then their blocked dates. */
export function availabilityStats(
  slots: DoctorAvailabilitySlot[],
  blocks: DoctorBlockedDate[],
  slotLength: number,
  { slotStatus, blockStatus, onSlotStatus, onBlockStatus }: StatFilters,
): StatItem[] {
  const active = slots.filter((s) => s.status === 'ACTIVE');
  const workingDays = DAYS_OF_WEEK.filter((d) => active.some((s) => s.day_of_week === d));
  const daysOff = DAYS_OF_WEEK.filter((d) => !workingDays.includes(d));
  const weeklyMinutes = active.reduce((sum, s) => sum + sessionMinutesOf(s), 0);
  const bookable = active.reduce((sum, s) => sum + bookableOf(s), 0);
  const count = (status: BlockStatus) => blocks.filter((b) => blockStatusOf(b) === status).length;
  const blockedToday = count('TODAY');
  const toggleSlot = (status: SlotStatus) => () =>
    onSlotStatus(slotStatus === status ? '' : status);
  const toggleBlock = (status: BlockStatus) => () =>
    onBlockStatus(blockStatus === status ? '' : status);

  return [
    {
      id: 'hours',
      label: 'Weekly hours',
      value: Math.round(weeklyMinutes / 6) / 10,
      format: (v) => `${v}h`,
      note: `${workingDays.length} working ${workingDays.length === 1 ? 'day' : 'days'}`,
      icon: Clock,
    },
    {
      id: 'active',
      label: 'Active sessions',
      value: active.length,
      note: `${slots.length - active.length} inactive`,
      icon: CalendarClock,
      onSelect: toggleSlot('ACTIVE'),
      selected: slotStatus === 'ACTIVE',
    },
    {
      id: 'bookable',
      label: 'Appointments a week',
      value: bookable,
      note: `${slotLength}-minute slots`,
      icon: Users,
    },
    {
      id: 'off',
      label: 'Days off',
      value: daysOff.length,
      note: daysOff.length
        ? daysOff.map((d) => d.slice(0, 1) + d.slice(1, 3).toLowerCase()).join(', ')
        : 'Works every day',
      icon: Coffee,
    },
    {
      id: 'today',
      label: 'Blocked today',
      value: blockedToday,
      note: blockedToday ? 'Bookings paused' : 'Open as scheduled',
      icon: CalendarOff,
      ...(blockedToday ? { tone: 'attention' as const } : {}),
      onSelect: toggleBlock('TODAY'),
      selected: blockStatus === 'TODAY',
    },
    {
      id: 'upcoming',
      label: 'Upcoming blocks',
      value: count('UPCOMING'),
      note: `${count('PAST')} past`,
      icon: CalendarX,
      onSelect: toggleBlock('UPCOMING'),
      selected: blockStatus === 'UPCOMING',
    },
  ];
}
