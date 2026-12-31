import { App, Dropdown, type MenuProps } from 'antd';
import {
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Eye,
  FileText,
  MoreVertical,
  Pencil,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import AppointmentDrawer from '../components/AppointmentDrawer';
import {
  AppointmentCard,
  AppointmentStatusPill,
  TwoLineCell,
} from '../components/AppointmentListParts';
import type { AppointmentSend } from '../components/appointmentSend';
import CancelAppointmentModal from '../components/CancelAppointmentModal';
import EditAppointmentModal from '../components/EditAppointmentModal';
import {
  PatientAgeGenderCell,
  PatientContactCell,
  PatientNameCell,
} from '../components/PatientListParts';
import RescheduleAppointmentModal from '../components/RescheduleAppointmentModal';
import ScheduleAppointmentModal from '../components/ScheduleAppointmentModal';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet } from '../components/ui/facets';
import { StatStrip } from '../components/ui/StatStrip';
import { isDoctorRole, usePermission } from '../context/PermissionContext';
import { type Prescription, prescriptionsApi } from '../features/prescriptions/api/prescriptionsApi';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { fetchPagedRow, saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { splitPatientName } from '../lib/appointmentPatient';
import { ageFrom, titleCase } from '../lib/format';
import type { Appointment } from '../types/appointment';
import api from '../utils/api';
import { appointmentStats } from './appointmentStats';
import DoctorTodayAppointments from './DoctorTodayAppointments';

const FACETS: Facet<Appointment>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (a) => a.status,
    optionLabel: (v) => titleCase(v.replace('_', ' ')),
    order: ['scheduled', 'confirmed', 'rescheduled', 'completed', 'cancelled', 'no_show'],
  },
  {
    id: 'doctor',
    label: 'Doctor',
    allLabel: 'All doctors',
    quick: true,
    value: (a) => a.doctorName || 'Unknown Doctor',
  },
  {
    id: 'branch',
    label: 'Branch & Hospital',
    allLabel: 'All locations',
    quick: true,
    value: (a) => a.branchName || a.hospitalName || 'Main Clinic',
    inPanel: false,
  },
  addedFacet<Appointment>(),
];
// Doctors only ever get their own appointments (enforced by the API), so a
// doctor filter has nothing to choose between.
const DOCTOR_FACETS = FACETS.filter((f) => f.id !== 'doctor');

const COLUMN_GROUPS = [
  { id: 'patient', label: 'Patient details', description: 'Who the patient is and how to reach them.' },
  { id: 'visit', label: 'Visit details', description: 'When, where and with whom the visit is.' },
];

const noteOf = (a: Appointment): string | undefined =>
  [a.patientNote, a.rescheduleReason, a.cancellationReason].find(Boolean);

export default function Appointments() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') === 'today' ? 'today' : 'all';

  const resource = usePagedResource<Appointment>('appointments', 'appointments');
  const stats = useMemo(() => appointmentStats(resource.server), [resource.server]);
  // An edit, reschedule or cancel answers with its row as the table shows it and the list's
  // figures: shown in place, with no second request (the list loads only without them).
  const sendInView: AppointmentSend = (id, method, url, body) =>
    saveWithView(resource, id, (view) => api[method](url, body, view ? { params: view } : undefined));
  const { canCreate, canView, canUpdate, canDelete, roleName } = usePermission();
  const isDoctorUser = isDoctorRole(roleName);

  const isApptCreatable =
    canCreate('APPOINTMENTS', ['TODAYS_SCHEDULE']) ||
    canCreate('TODAYS_SCHEDULE', ['APPOINTMENTS']);
  const isApptUpdatable =
    canUpdate('APPOINTMENTS', ['TODAYS_SCHEDULE']) ||
    canUpdate('TODAYS_SCHEDULE', ['APPOINTMENTS']);
  const isApptDeletable =
    canDelete('APPOINTMENTS', ['TODAYS_SCHEDULE']) ||
    canDelete('TODAYS_SCHEDULE', ['APPOINTMENTS']);
  const isRxViewable = canView('PRESCRIPTIONS');
  const isRxCreatable = canCreate('PRESCRIPTIONS');
  const isRxUpdatable = canUpdate('PRESCRIPTIONS');

  // Modal / Drawer state
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);
  const [viewingAppointment, setViewingAppointment] = useState<Appointment | null>(null);
  const [reschedulingAppointment, setReschedulingAppointment] = useState<Appointment | null>(null);
  const [cancellingAppointment, setCancellingAppointment] = useState<Appointment | null>(null);
  const [prescriptionAppt, setPrescriptionAppt] = useState<Appointment | null>(null);
  const [viewingPrescription, setViewingPrescription] = useState<Prescription | null>(null);
  const [isViewRxOpen, setIsViewRxOpen] = useState(false);
  const [editingPrescription, setEditingPrescription] = useState<Prescription | null>(null);

  const { message, modal } = App.useApp();

  const handleViewPrescription = async (appt: Appointment) => {
    const hideLoading = message.loading(`Fetching prescription for ${appt.patientName}...`, 0);
    try {
      let rxList = await prescriptionsApi.getByAppointment(appt.id);
      if ((!rxList || rxList.length === 0) && appt.patientId) {
        const patientRx = await prescriptionsApi.getByPatient(appt.patientId);
        if (patientRx && patientRx.length > 0) {
          rxList = patientRx;
        }
      }
      hideLoading();

      if (rxList && rxList.length > 0 && rxList[0]) {
        setViewingPrescription(rxList[0]);
        setIsViewRxOpen(true);
      } else if (isRxCreatable) {
        modal.confirm({
          title: 'No Prescription Found',
          content: `No prescription has been recorded yet for ${appt.patientName || 'this consultation'}. Would you like to create one now?`,
          okText: 'Create Prescription',
          cancelText: 'Cancel',
          okButtonProps: { style: { background: '#7c3aed' } },
          onOk: () => {
            setPrescriptionAppt(appt);
          },
        });
      } else {
        message.info(`No prescription has been recorded yet for ${appt.patientName || 'this consultation'}.`);
      }
    } catch {
      hideLoading();
      message.error('Failed to load prescription.');
    }
  };

  const getActionMenuItems = (a: Appointment): NonNullable<MenuProps['items']> => {
    const isActive =
      a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'rescheduled';

    const items: NonNullable<MenuProps['items']> = [];

    if (isRxViewable) {
      items.push({
        key: 'view-prescription',
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#16a34a' }}>
            <FileText size={14} style={{ color: '#16a34a' }} />
            <span>View Prescription</span>
          </span>
        ),
        onClick: () => void handleViewPrescription(a),
      });
    }

    if (isRxCreatable) {
      items.push({
        key: 'prescription',
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#1e293b' }}>
            <FileText size={14} style={{ color: '#0f766e' }} />
            <span>Create Prescription</span>
          </span>
        ),
        onClick: () => setPrescriptionAppt(a),
      });
    }

    if (isApptUpdatable) {
      items.push({
        key: 'edit',
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#1e293b' }}>
            <Pencil size={14} style={{ color: '#64748b' }} />
            <span>Edit</span>
          </span>
        ),
        onClick: () => openEdit(a),
      });
    }

    items.push({
      key: 'view',
      label: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#475569' }}>
          <Eye size={14} style={{ color: '#64748b' }} />
          <span>View Details</span>
        </span>
      ),
      onClick: () => openDetails(a),
    });

    if (isActive && (isApptUpdatable || isApptDeletable)) {
      items.push({ type: 'divider' });
      if (isApptUpdatable) {
        items.push({
          key: 'reschedule',
          label: (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#1e293b' }}>
              <CalendarClock size={14} style={{ color: '#64748b' }} />
              <span>Reschedule</span>
            </span>
          ),
          onClick: () => openReschedule(a),
        });
      }
      if (isApptDeletable) {
        items.push({
          key: 'cancel',
          label: (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#dc2626' }}>
              <CalendarX2 size={14} style={{ color: '#dc2626' }} />
              <span>Cancel Appointment</span>
            </span>
          ),
          danger: true,
          onClick: () => openCancel(a),
        });
      }
    }

    return items;
  };

  const openDetails = (appt: Appointment) => {
    setViewingAppointment(appt);
  };

  // Deep link from a notification: /appointments?appointmentId=<id> opens that appointment.
  const linkedAppointmentId = searchParams.get('appointmentId');
  useEffect(() => {
    if (!linkedAppointmentId) return undefined;
    let stale = false;
    const open = (appointment: Appointment | null) => {
      if (stale) return;
      if (appointment) setViewingAppointment(appointment);
      else void message.info('That appointment is not in your current list.');
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('appointmentId');
          return next;
        },
        { replace: true },
      );
    };
    fetchPagedRow<Appointment>('appointments', linkedAppointmentId).then(open, () => open(null));
    return () => {
      stale = true;
    };
  }, [linkedAppointmentId, message, setSearchParams]);

  const openEdit = (appt: Appointment) => {
    if (!isApptUpdatable) return;
    setEditingAppointment(appt);
  };

  const openReschedule = (appt: Appointment) => {
    if (!isApptUpdatable) return;
    setReschedulingAppointment(appt);
  };

  const openCancel = (appt: Appointment) => {
    if (!isApptDeletable) return;
    setCancellingAppointment(appt);
  };

  const columns: Column<Appointment>[] = [
    {
      id: 'patient',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      sort: (a) => a.patientName.toLowerCase(),
      exportAs: [
        { header: 'Patient Name', value: (a) => splitPatientName(a.patientName).name },
        { header: 'Patient Code', value: (a) => splitPatientName(a.patientName).code },
      ],
      cell: (a) => (
        <PatientNameCell {...splitPatientName(a.patientName)} onOpen={() => openDetails(a)} />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'patient',
      sort: (a) => [a.patientPhone, a.patientEmail].find(Boolean) ?? '',
      exportAs: [
        { header: 'Mobile Number', value: (a) => a.patientPhone },
        { header: 'Email', value: (a) => a.patientEmail },
      ],
      cell: (a) => <PatientContactCell phone={a.patientPhone} email={a.patientEmail} />,
    },
    {
      id: 'doctor',
      header: 'Doctor & department',
      group: 'visit',
      sort: (a) => a.doctorName.toLowerCase(),
      exportAs: [
        { header: 'Doctor', value: (a) => a.doctorName },
        { header: 'Department', value: (a) => a.doctorSpecialty },
      ],
      cell: (a) => (
        <TwoLineCell main={a.doctorName} sub={a.doctorSpecialty || 'General Practitioner'} />
      ),
    },
    {
      id: 'schedule',
      header: 'Date & time',
      group: 'visit',
      sort: (a) => new Date(a.scheduledStart).getTime(),
      exportAs: [
        { header: 'Date', value: (a) => a.date },
        { header: 'Time', value: (a) => a.time },
      ],
      cell: (a) => <TwoLineCell main={a.date} sub={a.time} />,
    },
    {
      id: 'token',
      header: 'Token',
      group: 'visit',
      sort: (a) => a.tokenNumber,
      cell: (a) => (
        <span className="text-xs font-semibold text-slate-700 tabular-nums">{a.tokenNumber}</span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'visit',
      sort: (a) => a.status,
      cell: (a) => <AppointmentStatusPill status={a.status} />,
    },
    {
      id: 'location',
      header: 'Hospital & branch',
      group: 'visit',
      hideBelow: 'lg',
      sort: (a) => (a.hospitalName || a.branchName || '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (a) => a.hospitalName },
        { header: 'Branch', value: (a) => a.branchName },
      ],
      cell: (a) => (
        <TwoLineCell
          main={a.hospitalName || a.branchName || 'Main Clinic'}
          sub={a.hospitalName ? a.branchName || 'No specific branch' : undefined}
        />
      ),
    },
    {
      id: 'purpose',
      header: 'Purpose / reason',
      group: 'visit',
      hideBelow: 'lg',
      sort: (a) => a.purpose.toLowerCase(),
      exportAs: [
        { header: 'Purpose', value: (a) => a.purpose },
        { header: 'Note', value: noteOf },
      ],
      cell: (a) => <TwoLineCell main={a.purpose} sub={noteOf(a)} className="max-w-48" />,
    },
    {
      id: 'profile',
      header: 'Age & gender',
      group: 'patient',
      hideBelow: 'xl',
      sort: (a) => ageFrom(a.patientDob) ?? -1,
      cell: (a) => <PatientAgeGenderCell dateOfBirth={a.patientDob} gender={a.patientGender} />,
    },
  ];

  const actionMenu = (a: Appointment, label: string) => (
    <Dropdown menu={{ items: getActionMenuItems(a) }} trigger={['click']} placement="bottomRight">
      <button
        type="button"
        className="ui-tap inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600"
        title="Actions"
        aria-label={`${label} ${a.patientName}`}
      >
        <MoreVertical size={15} aria-hidden="true" />
      </button>
    </Dropdown>
  );

  if (currentTab === 'today') {
    return <DoctorTodayAppointments />;
  }

  return (
    <>
      <DataView
        moduleSlug="APPOINTMENTS"
        fallbackSlugs={['TODAYS_SCHEDULE']}
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Appointment summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        canCreate={isApptCreatable}
        canUpdate={isApptUpdatable}
        canDelete={isApptDeletable}
        title="Appointments"
        subtitle="Schedule and track patient consultations, check doctor availability, and manage appointments."
        icon={CalendarDays}
        noun="appointment"
        nounPlural="appointments"
        resource={resource}
        searchPlaceholder="Search patient, doctor, token…"
        facets={isDoctorUser ? DOCTOR_FACETS : FACETS}
        dateOf={(a) => a.scheduledStart}
        dateLabel="Appointment"
        columns={columns}
        createLabel="Schedule Appointment"
        onCreate={() => setIsScheduleOpen(true)}
        onDelete={(a) => api.delete(`appointments/${a.id}`)}
        nameOf={(a) => `${a.patientName} (${a.tokenNumber})`}
        onRowClick={(a) => openDetails(a)}
        activeId={viewingAppointment?.id ?? null}
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(a) => (
          <AppointmentCard
            key={a.id}
            appointment={a}
            {...splitPatientName(a.patientName)}
            location={
              [a.hospitalName, a.branchName].filter(Boolean).join(' · ') || 'Main Clinic'
            }
            note={noteOf(a)}
            menu={actionMenu(a, 'Card actions for')}
            onOpen={() => openDetails(a)}
          />
        )}
        rowActions={(a) => (
          <div role="presentation" onClick={(e) => e.stopPropagation()}>
            {actionMenu(a, 'Actions for')}
          </div>
        )}
      />

      {/* Schedule New Appointment Modal */}
      <ScheduleAppointmentModal
        isOpen={isScheduleOpen}
        onClose={() => setIsScheduleOpen(false)}
        onSuccess={() => void resource.refresh()}
      />

      {/* Edit Appointment Modal */}
      <EditAppointmentModal
        isOpen={Boolean(editingAppointment)}
        appointment={editingAppointment}
        onClose={() => setEditingAppointment(null)}
        send={sendInView}
        onSuccess={() => {
          if (viewingAppointment && editingAppointment && viewingAppointment.id === editingAppointment.id) {
            setViewingAppointment(null);
          }
        }}
      />

      {/* Reschedule Appointment Modal */}
      <RescheduleAppointmentModal
        isOpen={Boolean(reschedulingAppointment)}
        appointment={reschedulingAppointment}
        onClose={() => setReschedulingAppointment(null)}
        send={sendInView}
        onSuccess={() => {
          if (viewingAppointment && reschedulingAppointment && viewingAppointment.id === reschedulingAppointment.id) {
            setViewingAppointment(null);
          }
        }}
      />

      {/* Cancel Appointment Modal */}
      <CancelAppointmentModal
        isOpen={Boolean(cancellingAppointment)}
        appointment={cancellingAppointment}
        onClose={() => setCancellingAppointment(null)}
        send={sendInView}
        onSuccess={() => {
          if (viewingAppointment && cancellingAppointment && viewingAppointment.id === cancellingAppointment.id) {
            setViewingAppointment(null);
          }
        }}
      />

      {/* View Appointment Details Drawer */}
      <AppointmentDrawer
        appointment={viewingAppointment}
        onClose={() => setViewingAppointment(null)}
        {...(isApptUpdatable
          ? {
            onEdit: (appt: Appointment) => {
              setViewingAppointment(null);
              openEdit(appt);
            },
          }
          : {})}
        onReschedule={(appt) => {
          openReschedule(appt);
        }}
        onCancel={(appt) => {
          openCancel(appt);
        }}
        {...(isRxCreatable
          ? {
            onCreatePrescription: (appt: Appointment) => {
              setPrescriptionAppt(appt);
            },
          }
          : {})}
      />

      {/* Create Prescription Modal */}
      {prescriptionAppt && (
        <CreatePrescriptionModal
          open={Boolean(prescriptionAppt)}
          appointmentId={prescriptionAppt.id}
          appointmentToken={prescriptionAppt.tokenNumber}
          appointmentDoctorId={prescriptionAppt.doctorId}
          preselectedPatient={{
            id: prescriptionAppt.patientId,
            name: prescriptionAppt.patientName,
            phone: prescriptionAppt.patientPhone ?? undefined,
          }}
          onClose={() => setPrescriptionAppt(null)}
          onSuccess={(createdRx) => {
            setPrescriptionAppt(null);
            void resource.refresh();
            if (createdRx) {
              setViewingPrescription(createdRx);
              setIsViewRxOpen(true);
            }
          }}
        />
      )}

      {/* View Prescription Modal */}
      <ViewPrescriptionModal
        prescription={viewingPrescription}
        open={isViewRxOpen}
        onClose={() => {
          setIsViewRxOpen(false);
          setViewingPrescription(null);
        }}
        {...(isRxUpdatable
          ? {
            onEdit: (rx: Prescription) => {
              setIsViewRxOpen(false);
              setEditingPrescription(rx);
            },
          }
          : {})}
      />

      {/* Edit Prescription Modal */}
      {editingPrescription && (
        <CreatePrescriptionModal
          open={Boolean(editingPrescription)}
          editingPrescription={editingPrescription}
          onClose={() => setEditingPrescription(null)}
          onSuccess={() => {
            setEditingPrescription(null);
            void resource.refresh();
            message.success('Prescription updated successfully!');
          }}
        />
      )}
    </>
  );
}
