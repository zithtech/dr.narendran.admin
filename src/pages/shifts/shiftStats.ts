import {
  Ban,
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  CalendarPlus,
  CircleCheck,
  CircleDashed,
  Clock,
  Infinity as Ongoing,
  Moon,
  Timer,
  TriangleAlert,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';

import type { StatItem } from '../../components/ui/StatStrip';
import { monthKey } from '../../lib/format';
import { distinct, percent, plural } from '../networkStats';
import {
  type AssignmentRecord,
  type CalendarData,
  hhmm,
  minutesLabel,
  type PersonWithShift,
  type Shift,
} from './shiftTypes';

/** The figures above each Shift Management tab. They cover every record, whatever is filtered. */

export const isOvernight = (
  s: Pick<Shift, 'crosses_midnight' | 'start_time' | 'end_time'>,
): boolean => s.crosses_midnight ?? hhmm(s.end_time) <= hhmm(s.start_time);

export function shiftStats(shifts: Shift[]): StatItem[] {
  const active = shifts.filter((s) => s.is_active);
  const uses = (s: Shift) => s.active_assignments ?? 0;
  const timed = active.map((s) => s.working_minutes ?? 0).filter((m) => m > 0);
  return [
    {
      id: 'total',
      label: 'Total shifts',
      value: shifts.length,
      note: plural(distinct(shifts.map((s) => s.shift_type)), 'category', 'categories'),
      icon: Clock,
    },
    {
      id: 'active',
      label: 'Active shifts',
      value: active.length,
      note: `${shifts.length - active.length} inactive`,
      icon: CircleCheck,
    },
    {
      id: 'overnight',
      label: 'Overnight shifts',
      value: active.filter(isOvernight).length,
      note: 'Active, end the next day',
      icon: Moon,
    },
    {
      id: 'working',
      label: 'Average working time',
      value: timed.length ? Math.round(timed.reduce((sum, m) => sum + m, 0) / timed.length) : null,
      note: 'Per active shift, without breaks',
      icon: Timer,
      format: minutesLabel,
    },
    {
      id: 'assignments',
      label: 'Active assignments',
      value: shifts.reduce((sum, s) => sum + uses(s), 0),
      note: `${plural(shifts.filter((s) => uses(s) > 0).length, 'shift')} in use`,
      icon: CalendarCheck,
    },
    {
      id: 'unused',
      label: 'Not in use',
      value: active.filter((s) => uses(s) === 0).length,
      note: 'Active, without assignments',
      icon: CircleDashed,
      tone: 'attention',
    },
  ];
}

/** What the cards of the Assignments tab filter by. ACTIVE is everyone who can work. */
export type PeopleScope =
  'ACTIVE' | 'ASSIGNED' | 'UNASSIGNED' | 'WEEK_OFF' | 'CONFLICT' | 'INACTIVE';

export function inScope(p: Pick<PersonWithShift, 'active' | 'today'>, scope: string): boolean {
  if (scope === 'INACTIVE') return !p.active;
  if (!p.active) return false;
  if (scope === 'CONFLICT') return p.today.conflict;
  return scope === 'ACTIVE' || p.today.status === scope;
}

export function peopleStats(
  people: PersonWithShift[],
  scope: PeopleScope,
  onScope: (scope: PeopleScope) => void,
): StatItem[] {
  const count = (id: PeopleScope) => people.filter((p) => inScope(p, id)).length;
  const total = count('ACTIVE');
  const card = (id: PeopleScope, item: Omit<StatItem, 'id' | 'value'>): StatItem => ({
    ...item,
    id,
    value: count(id),
    selected: scope === id,
    // A second click on a filter shows everyone again.
    onSelect: () => onScope(scope === id ? 'ACTIVE' : id),
  });
  return [
    card('ACTIVE', { label: 'Active people', note: 'On the chosen date', icon: Users }),
    card('ASSIGNED', {
      label: 'Assigned',
      note: `${percent(count('ASSIGNED'), total)}% of active people`,
      icon: UserCheck,
    }),
    card('UNASSIGNED', {
      label: 'Unassigned',
      note: 'No shift on this date',
      icon: CircleDashed,
      tone: 'attention',
    }),
    card('WEEK_OFF', { label: 'Weekly off', note: 'Rest day', icon: CalendarOff }),
    card('CONFLICT', {
      label: 'Conflicts',
      note: 'Overlapping assignments',
      icon: TriangleAlert,
      tone: 'attention',
    }),
    card('INACTIVE', { label: 'Inactive people', note: 'Cannot be assigned', icon: UserX }),
  ];
}

export function calendarStats(summary: CalendarData['summary'] | undefined): StatItem[] {
  return [
    {
      id: 'people',
      label: 'People',
      value: summary?.users ?? null,
      note: 'Matching the filters',
      icon: Users,
    },
    {
      id: 'unassigned',
      label: 'Unassigned days',
      value: summary?.unassignedCells ?? null,
      note: 'In this period',
      icon: CircleDashed,
      tone: 'attention',
    },
    {
      id: 'conflicts',
      label: 'Conflicts',
      value: summary?.conflictCells ?? null,
      note: 'Days with overlapping shifts',
      icon: TriangleAlert,
      tone: 'attention',
    },
  ];
}

export function historyStats(records: AssignmentRecord[], now: Date): StatItem[] {
  const active = records.filter((a) => a.status === 'ACTIVE');
  const repeating = active.filter((a) => !a.specific_date);
  const thisMonth = monthKey(now.toISOString());
  return [
    {
      id: 'total',
      label: 'Total assignments',
      value: records.length,
      note: plural(distinct(records.map((a) => a.user_id)), 'person', 'people'),
      icon: CalendarClock,
    },
    {
      id: 'active',
      label: 'Active',
      value: active.length,
      note: `${percent(active.length, records.length)}% of all assignments`,
      icon: CalendarCheck,
    },
    {
      id: 'ongoing',
      label: 'Ongoing',
      value: repeating.filter((a) => !a.effective_to).length,
      note: 'Active, no end date',
      icon: Ongoing,
    },
    {
      id: 'week-off',
      label: 'Weekly offs',
      value: active.filter((a) => a.is_week_off).length,
      note: 'Active rest days',
      icon: CalendarOff,
    },
    {
      id: 'new',
      label: 'Added this month',
      value: records.filter((a) => monthKey(a.created_at) === thisMonth).length,
      note: 'Including cancelled ones',
      icon: CalendarPlus,
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      value: records.length - active.length,
      note: 'Cancelled or replaced',
      icon: Ban,
      tone: 'attention',
    },
  ];
}
