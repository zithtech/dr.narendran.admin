import { CalendarCheck, CalendarClock, CalendarDays, CalendarX2, Clock, Sun } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { Appointment } from '../types/appointment';

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD in the clinic's time zone, the one the API uses for the dates it sends. */
const clinicDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

/** The six figures above the Appointments list. They cover every appointment, whatever is filtered. */
export function appointmentStats(
  appointments: Pick<Appointment, 'status' | 'scheduledStart'>[],
  now: Date,
): StatItem[] {
  const today = clinicDay.format(now);
  const month = today.slice(0, 7);
  const list = appointments.map((a) => {
    const time = new Date(a.scheduledStart).getTime();
    return {
      status: a.status,
      time,
      day: Number.isNaN(time) ? '' : clinicDay.format(time),
      open: ['scheduled', 'confirmed', 'rescheduled'].includes(a.status),
    };
  });

  const ahead = list.filter((a) => a.open && a.time >= now.getTime());
  const completed = list.filter((a) => a.status === 'completed');
  const todays = list.filter((a) => a.day === today && a.status !== 'cancelled');
  const thisMonth = (items: typeof list) => items.filter((a) => a.day.startsWith(month)).length;

  return [
    {
      id: 'total',
      label: 'Total appointments',
      value: list.length,
      note: `${thisMonth(list)} this month`,
      icon: CalendarDays,
    },
    {
      id: 'today',
      label: 'Today',
      value: todays.length,
      note: `${ahead.filter((a) => a.day === today).length} still to come`,
      icon: Sun,
    },
    {
      id: 'upcoming',
      label: 'Upcoming',
      value: ahead.length,
      note: `${ahead.filter((a) => a.time < now.getTime() + 7 * DAY_MS).length} in the next 7 days`,
      icon: CalendarClock,
    },
    {
      id: 'completed',
      label: 'Completed',
      value: completed.length,
      note: `${thisMonth(completed)} this month`,
      icon: CalendarCheck,
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      value: list.filter((a) => a.status === 'cancelled').length,
      note: `${list.filter((a) => a.status === 'no_show').length} no-show`,
      icon: CalendarX2,
      tone: 'attention',
    },
    {
      id: 'overdue',
      label: 'Status not updated',
      value: list.filter((a) => a.open && a.time < now.getTime()).length,
      note: 'Time passed, still open',
      icon: Clock,
      tone: 'attention',
    },
  ];
}
