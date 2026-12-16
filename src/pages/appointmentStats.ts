import { CalendarCheck, CalendarClock, CalendarDays, CalendarX2, Clock, Sun } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { ListFigures } from '../hooks/useServerResource';
import { readFigures } from './networkStats';

/** The six figures above the Appointments list. They cover every appointment, whatever is filtered. */
export function appointmentStats(list: ListFigures): StatItem[] {
  const { total, count, stat } = readFigures(list);
  return [
    {
      id: 'total',
      label: 'Total appointments',
      value: total,
      note: `${stat('thisMonth')} this month`,
      icon: CalendarDays,
    },
    {
      id: 'today',
      label: 'Today',
      value: stat('today'),
      note: `${stat('todayAhead')} still to come`,
      icon: Sun,
    },
    {
      id: 'upcoming',
      label: 'Upcoming',
      value: stat('upcoming'),
      note: `${stat('nextWeek')} in the next 7 days`,
      icon: CalendarClock,
    },
    {
      id: 'completed',
      label: 'Completed',
      value: count('status', 'completed'),
      note: `${stat('completedThisMonth')} this month`,
      icon: CalendarCheck,
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      value: count('status', 'cancelled'),
      note: `${count('status', 'no_show')} no-show`,
      icon: CalendarX2,
      tone: 'attention',
    },
    {
      id: 'overdue',
      label: 'Status not updated',
      value: stat('overdue'),
      note: 'Time passed, still open',
      icon: Clock,
      tone: 'attention',
    },
  ];
}
