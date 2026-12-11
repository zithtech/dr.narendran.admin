import type { AppointmentSlot } from '../types/appointment';

const DEFAULT_SLOT_MINUTES = 30;

export const PAST_SLOT_MESSAGE = 'This time slot has already passed. Please choose a current or upcoming slot.';

type SlotTimes = Pick<AppointmentSlot, 'slotTime' | 'start_time' | 'end_time' | 'isPast'>;

const toMinutes = (time: string | undefined): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** Today (or the day of `date`) as YYYY-MM-DD in clinic time (IST). */
export function istDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * A slot is past once it has ended; the slot in progress is still bookable.
 * Same rule as the backend (appointments/slotTime.ts), which has the final say.
 * Slot times are clinic time (IST), whatever the browser's timezone.
 */
export function isPastSlot(slot: SlotTimes, nowMs: number): boolean {
  if (slot.isPast) return true;
  const start = toMinutes(slot.start_time);
  const end = toMinutes(slot.end_time);
  let minutes = start === null || end === null ? DEFAULT_SLOT_MINUTES : end - start;
  if (minutes <= 0) minutes += 24 * 60;
  return new Date(`${slot.slotTime}+05:30`).getTime() + minutes * 60_000 <= nowMs;
}

/** Same rule for a date plus a "02:30 PM" label, when there is no slot record. */
export function isPastTimeLabel(date: string, label: string, nowMs: number): boolean {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(label.trim());
  if (!match) return false;
  const hour = (Number(match[1]) % 12) + (match[3]?.toUpperCase() === 'PM' ? 12 : 0);
  return isPastSlot({ slotTime: `${date}T${String(hour).padStart(2, '0')}:${match[2]}:00` }, nowMs);
}
