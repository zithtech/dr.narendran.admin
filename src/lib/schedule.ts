import type { AppointmentStatus, DoctorScheduleAppointmentItem } from '../types/appointment';

/** Statuses as Today's Schedule groups them: everything still to be seen counts as scheduled. */
export type ScheduleStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show';

export function scheduleStatus(status: AppointmentStatus): ScheduleStatus {
  return status === 'confirmed' || status === 'rescheduled' ? 'scheduled' : status;
}

export function countByStatus(
  appointments: { status: AppointmentStatus }[],
): Record<ScheduleStatus, number> {
  const counts = { scheduled: 0, completed: 0, cancelled: 0, no_show: 0 };
  for (const a of appointments) counts[scheduleStatus(a.status)] += 1;
  return counts;
}

export type VisitRemarks = Pick<
  DoctorScheduleAppointmentItem,
  'purpose' | 'patientNote' | 'cancellationReason' | 'rescheduleReason'
>;

/** Why the visit was cancelled or moved, and what the patient wrote. */
export function remarksOf(a: VisitRemarks): { text: string; className: string }[] {
  return [
    a.cancellationReason && {
      text: `Cancelled: ${a.cancellationReason}`,
      className: 'text-red-700!',
    },
    a.rescheduleReason && {
      text: `Rescheduled: ${a.rescheduleReason}`,
      className: 'text-amber-700!',
    },
    a.patientNote && { text: a.patientNote, className: '' },
  ].filter((line) => typeof line === 'object');
}
