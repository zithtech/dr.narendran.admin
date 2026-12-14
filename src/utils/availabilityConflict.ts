import { titleCase } from '../lib/format';

interface ScheduleWindow {
  branch_id?: string | null | undefined;
  day_of_week: string;
  start_time: string;
  end_time: string;
  status?: string | undefined;
}

const hhmm = (time: string) => time.slice(0, 5);

/**
 * Why `entry` cannot be saved next to the doctor's existing schedules, or null
 * when it can. Same rules as the server: an identical day, time and branch is
 * refused even when one of the two is inactive, and active hours may not
 * overlap at any branch. Pass `editingId` when editing an existing entry; if its
 * schedule is unchanged (only the slot length differs) nothing can conflict.
 */
export function findAvailabilityConflict(
  existing: readonly (ScheduleWindow & { id: string })[],
  entry: ScheduleWindow,
  editingId?: string | null,
): string | null {
  const isActive = (s: ScheduleWindow) => (s.status ?? 'ACTIVE').toUpperCase() === 'ACTIVE';
  const start = hhmm(entry.start_time);
  const end = hhmm(entry.end_time);
  const day = titleCase(entry.day_of_week);
  const isSame = (s: ScheduleWindow) =>
    s.branch_id === entry.branch_id &&
    s.day_of_week === entry.day_of_week &&
    hhmm(s.start_time) === start &&
    hhmm(s.end_time) === end;

  const current = editingId ? existing.find((s) => s.id === editingId) : undefined;
  if (current && isSame(current) && isActive(current) === isActive(entry)) return null;

  const others = existing.filter((s) => s.id !== editingId);
  const duplicate = others.find(isSame);
  if (duplicate) {
    return `A schedule for ${day} (${start} - ${end}) already exists at this branch${
      isActive(duplicate) ? '.' : ' and is inactive. Edit that schedule instead.'
    }`;
  }

  if (!isActive(entry)) return null;
  const overlapping = others.find(
    (s) =>
      s.day_of_week === entry.day_of_week &&
      isActive(s) &&
      start < hhmm(s.end_time) &&
      end > hhmm(s.start_time),
  );
  return overlapping
    ? `Schedule overlaps with an existing ${day} schedule (${hhmm(overlapping.start_time)} - ${hhmm(overlapping.end_time)}).`
    : null;
}
