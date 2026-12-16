import { doctorDisplayName, visitStage } from '../../lib/schedule';
import type {
  Appointment,
  DoctorScheduleAppointmentItem,
  DoctorScheduleSummary,
} from '../../types/appointment';

/** An appointment of the day with its doctor and how far the visit has come. */
export type ScheduleVisit = Appointment &
  Pick<
    DoctorScheduleAppointmentItem,
    'patientRecordId' | 'checkedInAt' | 'consultationStartedAt' | 'staffNote'
  >;

const startOf = (v: { scheduledStart: string }) => new Date(v.scheduledStart).getTime();

/** Every doctor's appointments as one list in the order of the day. */
export function visitsOf(doctors: DoctorScheduleSummary[]): ScheduleVisit[] {
  return doctors
    .flatMap((d) =>
      d.appointments.map((item): ScheduleVisit => ({
        ...item,
        doctorId: d.id,
        doctorName: doctorDisplayName(d.name),
        ...(d.specialization && { doctorSpecialty: d.specialization }),
        ...(d.phone && { doctorPhone: d.phone }),
        ...(d.email && { doctorEmail: d.email }),
        ...(d.hospitalName && { hospitalName: d.hospitalName }),
        ...(d.branchName && { branchName: d.branchName }),
        created_at: item.createdAt,
        updatedAt: item.createdAt,
      })),
    )
    .sort((a, b) => startOf(a) - startOf(b));
}

/** What to show first: whoever is being seen or waiting, else the next one still to come. */
export function firstVisit(visits: ScheduleVisit[], now: number): ScheduleVisit | undefined {
  const inStage = (stage: string) => visits.find((v) => visitStage(v) === stage);
  return (
    inStage('in_consultation') ??
    inStage('checked_in') ??
    visits.find(
      (v) => startOf(v) >= now && !['completed', 'cancelled', 'no_show'].includes(v.status),
    ) ??
    visits[0]
  );
}

export function matchesSearch(v: ScheduleVisit, search: string): boolean {
  const text = [
    v.patientName,
    v.patientPhone,
    v.patientEmail,
    v.tokenNumber,
    v.purpose,
    v.doctorName,
    v.doctorSpecialty,
    v.branchName,
    v.hospitalName,
  ]
    .join(' ')
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
