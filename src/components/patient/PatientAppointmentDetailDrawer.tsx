import { CalendarClock, FileText } from 'lucide-react';

import type { PatientAppointmentItem } from '../../api/patientPortalApi';
import { titleCase } from '../../lib/format';
import { Badge, type BadgeTone } from '../ui/primitives';
import { ProfileDrawer, ProfileSection } from '../ui/ProfileDrawer';

const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: 'blue',
  confirmed: 'green',
  rescheduled: 'amber',
  completed: 'neutral',
  cancelled: 'red',
  no_show: 'red',
};

const ACTIVE_STATUSES = ['scheduled', 'confirmed', 'rescheduled'];

interface PatientAppointmentDetailDrawerProps {
  appointment: PatientAppointmentItem | null;
  open: boolean;
  onClose: () => void;
  onReschedule?: (appointment: PatientAppointmentItem) => void;
  onViewPrescription?: (appointment: PatientAppointmentItem) => void;
}

/**
 * One appointment of the signed-in patient, in the profile look of every HMS view drawer
 * (as on Client Portals): the doctor on a teal header, then cards of labelled rows.
 */
export default function PatientAppointmentDetailDrawer({
  appointment,
  open,
  onClose,
  onReschedule,
  onViewPrescription,
}: PatientAppointmentDetailDrawerProps) {
  if (!open || !appointment) return null;

  const status = (appointment.status || '').toLowerCase();
  const canReschedule = Boolean(onReschedule) && ACTIVE_STATUSES.includes(status);
  const doctor = [appointment.doctor?.fullName, appointment.doctorName].find(Boolean) ?? 'Doctor';
  const specialty =
    [appointment.doctor?.specialty, appointment.doctorSpecialty].find(Boolean) ??
    'Consultation Visit';
  const place = [appointment.clinicName, appointment.branchName].filter(Boolean).join(' · ');

  return (
    <ProfileDrawer
      open
      onClose={onClose}
      label="Appointment details"
      profile={{
        name: doctor,
        sub: specialty,
        status: {
          label: titleCase(appointment.status.replace('_', ' ')),
          active: ACTIVE_STATUSES.includes(status) || status === 'completed',
        },
      }}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
            Close
          </button>
          {appointment.prescriptionId && onViewPrescription && (
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              onClick={() => {
                onClose();
                onViewPrescription(appointment);
              }}
            >
              <FileText size={13} aria-hidden="true" /> View Prescription
            </button>
          )}
          {canReschedule && onReschedule && (
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              onClick={() => {
                onClose();
                onReschedule(appointment);
              }}
            >
              <CalendarClock size={13} aria-hidden="true" /> Reschedule
            </button>
          )}
        </>
      }
    >
      <ProfileSection
        title="Visit"
        rows={[
          {
            label: 'Status',
            value: (
              <Badge tone={STATUS_TONE[status] ?? 'neutral'}>
                {titleCase(appointment.status.replace('_', ' '))}
              </Badge>
            ),
          },
          { label: 'Token', mark: '#', value: appointment.tokenNumber },
          { label: 'Date', value: appointment.date },
          { label: 'Time', value: appointment.time },
        ]}
      />
      <ProfileSection
        title="Consultation details"
        rows={[
          { label: 'Purpose', value: appointment.purpose },
          { label: 'Clinic / Branch', value: place, empty: 'Not recorded' },
          { label: 'Your Notes', value: appointment.patientNote, empty: 'No notes added' },
          ...(appointment.prescriptionNumber
            ? [{ label: 'Prescription', mark: 'Rx', value: `#${appointment.prescriptionNumber}` }]
            : []),
        ]}
      />
      {[appointment.rescheduleReason, appointment.cancellationReason].some(Boolean) && (
        <ProfileSection
          title="Status history & notes"
          rows={[
            ...(appointment.rescheduleReason
              ? [{ label: 'Reschedule Note', value: appointment.rescheduleReason }]
              : []),
            ...(appointment.cancellationReason
              ? [{ label: 'Cancellation Reason', value: appointment.cancellationReason }]
              : []),
          ]}
        />
      )}
    </ProfileDrawer>
  );
}
