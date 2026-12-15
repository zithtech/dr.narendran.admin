import type { AppointmentStatus, DoctorScheduleAppointmentItem } from '../types/appointment';

/** Where a visit stands on the day: its status, or how far it has come while still open. */
export type VisitStage = AppointmentStatus | 'checked_in' | 'in_consultation';

/** The order of the filter chips. */
export const VISIT_STAGES: VisitStage[] = [
  'scheduled',
  'confirmed',
  'rescheduled',
  'checked_in',
  'in_consultation',
  'completed',
  'cancelled',
  'no_show',
];

export const VISIT_STAGE_LABELS: Record<VisitStage, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  rescheduled: 'Rescheduled',
  checked_in: 'Checked in',
  in_consultation: 'In consultation',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

/** Still to be seen. */
export const isOpenVisit = (status: AppointmentStatus) =>
  status === 'scheduled' || status === 'confirmed' || status === 'rescheduled';

export function visitStage(
  a: Pick<DoctorScheduleAppointmentItem, 'status' | 'checkedInAt' | 'consultationStartedAt'>,
): VisitStage {
  if (!isOpenVisit(a.status)) return a.status;
  if (a.consultationStartedAt) return 'in_consultation';
  return a.checkedInAt ? 'checked_in' : a.status;
}

export type VisitRemarks = Pick<
  DoctorScheduleAppointmentItem,
  'patientNote' | 'cancellationReason' | 'rescheduleReason'
>;

/** Why the visit was cancelled or moved, and what the patient wrote. */
export function remarksOf(a: VisitRemarks): { label: string; text: string }[] {
  return [
    { label: 'Cancellation reason', text: a.cancellationReason ?? '' },
    { label: 'Reschedule reason', text: a.rescheduleReason ?? '' },
    { label: 'Note from the patient', text: a.patientNote ?? '' },
  ].filter((r) => r.text);
}

/** "Dr. John Doe" from "Dr. Dr John Doe": some names are stored with the title already. */
export const doctorDisplayName = (name: string) => name.replace(/^(?:dr\b\.?\s*)+/i, 'Dr. ');
