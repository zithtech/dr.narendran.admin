import { CalendarClock, CalendarDays, Clock, FileText, Hash } from 'lucide-react';

import type { PatientAppointmentItem } from '../../api/patientPortalApi';
import { titleCase } from '../../lib/format';
import { DetailList, Drawer, DrawerSection } from '../ui/Drawer';
import { Badge, type BadgeTone } from '../ui/primitives';

const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: 'blue',
  confirmed: 'green',
  rescheduled: 'amber',
  completed: 'neutral',
  cancelled: 'red',
  no_show: 'red',
};

interface PatientAppointmentDetailDrawerProps {
  appointment: PatientAppointmentItem | null;
  open: boolean;
  onClose: () => void;
  onReschedule?: (appointment: PatientAppointmentItem) => void;
  onViewPrescription?: (appointment: PatientAppointmentItem) => void;
}

/**
 * Standardized slide-over Drawer displaying consultation visit details for a patient appointment.
 * Reuses HMS common Drawer, DetailList, DrawerSection, and Badge components.
 */
export default function PatientAppointmentDetailDrawer({
  appointment,
  open,
  onClose,
  onReschedule,
  onViewPrescription,
}: PatientAppointmentDetailDrawerProps) {
  const canReschedule = Boolean(
    appointment &&
      onReschedule &&
      ['scheduled', 'confirmed', 'rescheduled'].includes((appointment.status || '').toLowerCase()),
  );

  return (
    <Drawer
      open={open && appointment !== null}
      onClose={onClose}
      size="md"
      label="Appointment Details"
      title={appointment?.doctor?.fullName || appointment?.doctorName || 'Doctor'}
      subtitle={
        appointment?.doctor?.specialty || appointment?.doctorSpecialty || 'Consultation Visit'
      }
      icon={<CalendarDays size={22} />}
      tags={
        appointment && (
          <>
            <Badge tone="blue">{appointment.tokenNumber}</Badge>
            <Badge tone={STATUS_TONE[appointment.status] ?? 'neutral'}>
              {titleCase(appointment.status.replace('_', ' '))}
            </Badge>
          </>
        )
      }
      stats={
        appointment
          ? [
              { label: 'Date', value: appointment.date, icon: <CalendarDays size={12} /> },
              { label: 'Time', value: appointment.time, icon: <Clock size={12} /> },
              { label: 'Token', value: appointment.tokenNumber, icon: <Hash size={12} /> },
            ]
          : undefined
      }
      footer={
        appointment ? (
          <div className="flex items-center justify-end gap-2 w-full">
            <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose}>
              Close
            </button>
            {appointment.prescriptionId && onViewPrescription && (
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={() => {
                  const target = appointment;
                  onClose();
                  onViewPrescription(target);
                }}
              >
                <FileText size={13} /> View Prescription
              </button>
            )}
            {canReschedule && appointment && onReschedule && (
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={() => {
                  const target = appointment;
                  onClose();
                  onReschedule(target);
                }}
              >
                <CalendarClock size={13} /> Reschedule
              </button>
            )}
          </div>
        ) : undefined
      }
    >
      {appointment && (
        <div className="space-y-4">
          <DetailList
            title="Consultation Details"
            items={[
              { label: 'Purpose', value: appointment.purpose },
              {
                label: 'Clinic / Branch',
                value: [appointment.clinicName, appointment.branchName].filter(Boolean).join(' · '),
              },
              { label: 'Your Notes', value: appointment.patientNote },
            ]}
          />

          {(appointment.rescheduleReason || appointment.cancellationReason) && (
            <DrawerSection title="Status History & Notes">
              <div className="space-y-2 text-xs">
                {appointment.rescheduleReason && (
                  <div>
                    <div className="text-slate-500 font-medium">Reschedule Note</div>
                    <div className="text-slate-800 mt-0.5">{appointment.rescheduleReason}</div>
                  </div>
                )}
                {appointment.cancellationReason && (
                  <div>
                    <div className="text-slate-500 font-medium">Cancellation Reason</div>
                    <div className="text-rose-700 mt-0.5">{appointment.cancellationReason}</div>
                  </div>
                )}
              </div>
            </DrawerSection>
          )}
        </div>
      )}
    </Drawer>
  );
}

