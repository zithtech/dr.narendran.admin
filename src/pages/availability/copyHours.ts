import type { DoctorAvailabilitySlot } from '../../api/doctorAvailabilityApi';
import { findAvailabilityConflict } from '../../utils/availabilityConflict';
import type { DayOfWeek } from './availabilityStats';

/** Hours being edited, before they are saved. Times are "HH:mm". */
export interface SessionHours {
  branch_id: string;
  start_time: string;
  end_time: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** What copying the edited hours to another weekday would do there. */
export type CopyPlan =
  | { kind: 'add' }
  | { kind: 'replace'; slot: DoctorAvailabilitySlot }
  | { kind: 'blocked'; reason: string };

/**
 * A day with one session takes over the new hours when the edited day also has just
 * one: both then simply have "the day's hours". In every other case the session is
 * added next to what the day already has, unless the two would clash.
 */
export function planCopy(
  slots: DoctorAvailabilitySlot[],
  source: { day: DayOfWeek; slotId: string | null },
  hours: SessionHours,
  target: DayOfWeek,
): CopyPlan {
  const onTarget = slots.filter((s) => s.day_of_week === target);
  const identical = onTarget.find(
    (s) =>
      s.branch_id === hours.branch_id &&
      s.start_time.slice(0, 5) === hours.start_time &&
      s.end_time.slice(0, 5) === hours.end_time,
  );
  const [only] = onTarget;
  const sourceHasOthers = slots.some((s) => s.day_of_week === source.day && s.id !== source.slotId);
  const replaced =
    only && onTarget.length === 1 && (identical || !sourceHasOthers) ? only : identical;

  const conflict = findAvailabilityConflict(
    slots,
    { ...hours, day_of_week: target },
    replaced?.id ?? null,
  );
  if (conflict) return { kind: 'blocked', reason: conflict };
  return replaced ? { kind: 'replace', slot: replaced } : { kind: 'add' };
}
