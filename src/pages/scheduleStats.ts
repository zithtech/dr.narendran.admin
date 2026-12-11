import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Clock,
  Stethoscope,
} from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import { countByStatus, scheduleStatus } from '../lib/schedule';
import type { DoctorScheduleSummary } from '../types/appointment';

/** The six figures above Today's Schedule. They cover the whole day, whatever is filtered. */
export function scheduleStats(
  doctors: Pick<DoctorScheduleSummary, 'appointments'>[],
  now: Date,
): StatItem[] {
  const day = doctors.flatMap((d) => d.appointments);
  const counts = countByStatus(day);
  const busy = doctors.filter((d) => d.appointments.length > 0).length;
  const open = day.filter((a) => scheduleStatus(a.status) === 'scheduled');
  const passed = open.filter((a) => new Date(a.scheduledStart).getTime() < now.getTime()).length;
  const patients = new Set(day.map((a) => a.patientId || a.patientName)).size;
  const share = day.length > 0 ? Math.round((counts.completed / day.length) * 100) : 0;

  return [
    {
      id: 'total',
      label: 'Appointments',
      value: day.length,
      note: `${patients} ${patients === 1 ? 'patient' : 'patients'}`,
      icon: CalendarDays,
    },
    {
      id: 'doctors',
      label: 'Doctors booked',
      value: busy,
      note: `${doctors.length - busy} without appointments`,
      icon: Stethoscope,
    },
    {
      id: 'scheduled',
      label: 'Scheduled / active',
      value: counts.scheduled,
      note: `${open.length - passed} still to come`,
      icon: CalendarClock,
    },
    {
      id: 'completed',
      label: 'Completed',
      value: counts.completed,
      note: `${share}% of the day`,
      icon: CalendarCheck,
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      value: counts.cancelled,
      note: `${counts.no_show} no-show`,
      icon: CalendarX2,
      tone: 'attention',
    },
    {
      id: 'overdue',
      label: 'Status not updated',
      value: passed,
      note: 'Time passed, still open',
      icon: Clock,
      tone: 'attention',
    },
  ];
}
