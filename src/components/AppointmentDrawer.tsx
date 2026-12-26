import { CalendarClock, CalendarX2, CheckCircle, FileText, Pencil, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { usePermission } from '../context/PermissionContext';
import {
  type Prescription,
  prescriptionsApi,
} from '../features/prescriptions/api/prescriptionsApi';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { filled, titleCase } from '../lib/format';
import type { Appointment } from '../types/appointment';
import { CopyableCode } from './ui/CopyableCode';
import {
  emailRow,
  phoneRow,
  ProfileDrawer,
  type ProfileRowData,
  ProfileSection,
} from './ui/ProfileDrawer';

interface AppointmentDrawerProps {
  appointment: Appointment | null;
  onClose: () => void;
  onReschedule: (appointment: Appointment) => void;
  onCancel: (appointment: Appointment) => void;
  onEdit?: (appointment: Appointment) => void;
  onComplete?: (appointment: Appointment) => void;
  onCreatePrescription?: (appointment: Appointment) => void;
}

/** Still to happen, so it can be rescheduled, cancelled or completed. */
const isOpen = (a: Appointment) =>
  a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'rescheduled';

const tokenOf = (a: Appointment) => {
  const raw = a.tokenNumber ? String(a.tokenNumber).trim() : '01';
  return raw.startsWith('#') ? raw : `#${raw}`;
};

/** The prescriptions of the appointment, else those of the patient. */
function usePrescriptions(appointment: Appointment | null) {
  const [loaded, setLoaded] = useState<{ key: string; items: Prescription[] } | null>(null);
  const id = appointment?.id;
  const patientId = appointment?.patientId;
  const key = id ? `${id}|${patientId ?? ''}` : null;

  useEffect(() => {
    if (!id || !key) return undefined;
    let current = true;
    const keep = (list: Prescription[]) => {
      if (current) setLoaded({ key, items: list });
    };
    prescriptionsApi
      .getByAppointment(id)
      .then((own) =>
        own.length > 0 || !patientId
          ? keep(own)
          : prescriptionsApi.getByPatient(patientId).then(keep),
      )
      .catch(() => keep([]));
    return () => {
      current = false;
    };
  }, [id, patientId, key]);

  // A list loaded for another appointment is never shown: it may be another patient's.
  const ready = key !== null && loaded?.key === key ? loaded : null;
  return { items: ready?.items ?? [], loading: key !== null && !ready };
}

/** The appointment's view drawer: the Web App's profile drawer, as on every other module. */
export default function AppointmentDrawer({
  appointment,
  onClose,
  onReschedule,
  onCancel,
  onEdit,
  onComplete,
  onCreatePrescription,
}: AppointmentDrawerProps) {
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isApptUpdatable = canUpdate('APPOINTMENTS', ['TODAYS_SCHEDULE']);
  const isApptDeletable = canDelete('APPOINTMENTS', ['TODAYS_SCHEDULE']);
  const canPrescribe = Boolean(onCreatePrescription) && canCreate('PRESCRIPTIONS');
  const prescriptions = usePrescriptions(appointment);
  const [viewing, setViewing] = useState<{ appointmentId: string; rx: Prescription } | null>(null);

  if (!appointment) return null;
  const a = appointment;
  const open = isOpen(a);
  const viewingRx = viewing?.appointmentId === a.id ? viewing.rx : null;

  const prescriptionRows: ProfileRowData[] = prescriptions.items.map((rx) => ({
    label: filled(rx.diagnosis) ?? filled(rx.additional_notes) ?? 'General Consultation',
    mark: 'Rx',
    value: `${rx.medicines?.length || rx.medicines_count || 0} medicine(s)`,
    sub: (
      <>
        {rx.prescription_date} ·{' '}
        <button
          type="button"
          className="cursor-pointer font-semibold text-teal-700 hover:underline"
          onClick={() => {
            void prescriptionsApi.downloadPdf(rx.id);
          }}
          aria-label={`Download PDF of prescription ${rx.diagnosis ?? rx.prescription_date}`}
        >
          PDF
        </button>
      </>
    ),
    action: {
      label: 'View',
      name: `View prescription ${rx.diagnosis ?? rx.prescription_date}`,
      onClick: () => setViewing({ appointmentId: a.id, rx }),
    },
  }));

  return (
    <ProfileDrawer
      open
      onClose={onClose}
      label="Appointment Details"
      profile={{
        name: a.patientName,
        sub: `Token ${tokenOf(a)} · ${a.date} at ${a.time}`,
        status: { label: titleCase(a.status.replace('_', ' ')), active: open },
      }}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
            Close
          </button>
          {onEdit && isApptUpdatable && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={() => onEdit(a)}>
              <Pencil size={13} aria-hidden="true" />
              Edit
            </button>
          )}
          {open && isApptUpdatable && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={() => onReschedule(a)}>
              <CalendarClock size={13} aria-hidden="true" />
              Reschedule
            </button>
          )}
          {open && isApptDeletable && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={() => onCancel(a)}>
              <CalendarX2 size={13} aria-hidden="true" />
              Cancel Appointment
            </button>
          )}
          {open && onComplete && isApptUpdatable && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={() => onComplete(a)}>
              <CheckCircle size={13} aria-hidden="true" />
              Mark Completed
            </button>
          )}
          {canPrescribe && (
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              onClick={() => onCreatePrescription?.(a)}
            >
              <FileText size={13} aria-hidden="true" />
              Create Prescription
            </button>
          )}
        </>
      }
    >
      <ProfileSection
        title="Reach out"
        rows={[
          phoneRow(a.patientPhone, 'Patient phone'),
          emailRow(a.patientEmail, 'Patient email'),
        ]}
      />
      <ProfileSection
        title="Consultation"
        rows={[
          { label: 'Date & time', value: `${a.date} at ${a.time}` },
          { label: 'Token number', mark: '#', value: tokenOf(a) },
          { label: 'Purpose', value: a.purpose, empty: 'Not given' },
          {
            label: 'Notes / chief complaint',
            mark: 'No',
            empty: 'No notes',
            value: a.patientNote && <span className="profile-row-note">{a.patientNote}</span>,
          },
        ]}
      />
      <ProfileSection
        title="Attending physician"
        rows={[
          { label: 'Doctor', value: a.doctorName, sub: a.doctorSpecialty },
          {
            label: 'Hospital & branch',
            mark: 'Hb',
            value: [a.branchName, a.hospitalName].filter(Boolean).join(' · '),
            empty: 'Main Clinic',
          },
          phoneRow(a.doctorPhone, 'Doctor phone'),
          emailRow(a.doctorEmail, 'Doctor email'),
        ]}
      />
      <ProfileSection
        title="Patient"
        rows={[
          { label: 'Patient name', value: a.patientName },
          {
            label: 'Gender & date of birth',
            mark: 'GD',
            empty: 'Not recorded',
            value: [a.patientGender && titleCase(a.patientGender), a.patientDob]
              .filter(Boolean)
              .join(' · '),
          },
        ]}
      />
      <ProfileSection
        title="Prescriptions"
        extra={
          canPrescribe && (
            <button
              type="button"
              className="profile-row-action"
              onClick={() => onCreatePrescription?.(a)}
            >
              <Plus size={12} aria-hidden="true" />
              {prescriptions.items.length > 0 ? 'Add another' : 'Create'}
            </button>
          )
        }
        rows={prescriptionRows}
      >
        {prescriptions.loading ? (
          <span className="profile-row-empty">Checking prescription records…</span>
        ) : (
          prescriptions.items.length === 0 && (
            <span className="profile-row-empty">
              No prescription created for this consultation yet.
            </span>
          )
        )}
      </ProfileSection>
      <ProfileSection
        title="Changes"
        rows={[
          ...(a.rescheduleReason
            ? [
                {
                  label: 'Reschedule reason',
                  mark: 'Re',
                  value: <span className="profile-row-note">{a.rescheduleReason}</span>,
                },
              ]
            : []),
          ...(a.cancellationReason
            ? [
                {
                  label: 'Cancellation reason',
                  mark: 'Ca',
                  value: <span className="profile-row-note">{a.cancellationReason}</span>,
                },
              ]
            : []),
          { label: 'Created', value: new Date(a.createdAt).toLocaleString() },
          {
            label: 'Appointment ID',
            mark: 'ID',
            value: <CopyableCode code={a.id} label="appointment ID" />,
          },
        ]}
      />
      <ViewPrescriptionModal
        prescription={viewingRx}
        open={Boolean(viewingRx)}
        onClose={() => setViewing(null)}
      />
    </ProfileDrawer>
  );
}
