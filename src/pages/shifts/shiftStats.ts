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
import type { ListFigures } from '../../hooks/useServerResource';
import { percent, plural, readFigures } from '../networkStats';
import { type CalendarData, minutesLabel } from './shiftTypes';

/** The figures above each Shift Management tab. They cover every record, whatever is filtered. */

export function shiftStats(list: ListFigures): StatItem[] {
  const { total, count, stat } = readFigures(list);
  const active = count('status', 'ACTIVE');
  const categories = Object.keys(list.facetCounts?.category ?? {}).length;
  return [
    {
      id: 'total',
      label: 'Total shifts',
      value: total,
      note: plural(categories, 'category', 'categories'),
      icon: Clock,
    },
    {
      id: 'active',
      label: 'Active shifts',
      value: active,
      note: `${total - active} inactive`,
      icon: CircleCheck,
    },
    {
      id: 'overnight',
      label: 'Overnight shifts',
      value: stat('overnight'),
      note: 'Active, end the next day',
      icon: Moon,
    },
    {
      id: 'working',
      label: 'Average working time',
      value: stat('averageMinutes') || null,
      note: 'Per active shift, without breaks',
      icon: Timer,
      format: minutesLabel,
    },
    {
      id: 'assignments',
      label: 'Active assignments',
      value: stat('assignments'),
      note: `${plural(stat('inUse'), 'shift')} in use`,
      icon: CalendarCheck,
    },
    {
      id: 'unused',
      label: 'Not in use',
      value: stat('unused'),
      note: 'Active, without assignments',
      icon: CircleDashed,
      tone: 'attention',
    },
  ];
}

/** What the cards of the Assignments tab filter by. ACTIVE is everyone who can work. */
export type PeopleScope =
  'ACTIVE' | 'ASSIGNED' | 'UNASSIGNED' | 'WEEK_OFF' | 'CONFLICT' | 'INACTIVE';

export function peopleStats(
  list: ListFigures,
  scope: PeopleScope,
  onScope: (scope: PeopleScope) => void,
): StatItem[] {
  const { count: countOf } = readFigures(list);
  const count = (id: PeopleScope) => countOf('tab', id);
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

export function historyStats(list: ListFigures): StatItem[] {
  const { total, count, stat } = readFigures(list);
  const active = count('status', 'ACTIVE');
  return [
    {
      id: 'total',
      label: 'Total assignments',
      value: total,
      note: plural(stat('people'), 'person', 'people'),
      icon: CalendarClock,
    },
    {
      id: 'active',
      label: 'Active',
      value: active,
      note: `${percent(active, total)}% of all assignments`,
      icon: CalendarCheck,
    },
    {
      id: 'ongoing',
      label: 'Ongoing',
      value: stat('ongoing'),
      note: 'Active, no end date',
      icon: Ongoing,
    },
    {
      id: 'week-off',
      label: 'Weekly offs',
      value: stat('weekOff'),
      note: 'Active rest days',
      icon: CalendarOff,
    },
    {
      id: 'new',
      label: 'Added this month',
      value: stat('thisMonth'),
      note: 'Including cancelled ones',
      icon: CalendarPlus,
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      value: total - active,
      note: 'Cancelled or replaced',
      icon: Ban,
      tone: 'attention',
    },
  ];
}
