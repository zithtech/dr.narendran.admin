import { App, Dropdown, type MenuProps } from 'antd';
import {
  CalendarClock,
  CalendarX2,
  Eye,
  FileText,
  type LucideIcon,
  MoreVertical,
  Pencil,
  UserX,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import AppointmentDrawer from '../components/AppointmentDrawer';
import {
  AppointmentCard,
  AppointmentStatusPill,
  TwoLineCell,
} from '../components/AppointmentListParts';
import CancelAppointmentModal from '../components/CancelAppointmentModal';
import { DayPicker, DoctorGroupHeading, PurposeCell } from '../components/DoctorScheduleParts';
import { PatientContactCell, PatientNameCell } from '../components/PatientListParts';
import RescheduleAppointmentModal from '../components/RescheduleAppointmentModal';
import ScheduleAppointmentModal from '../components/ScheduleAppointmentModal';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { cx } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { isDoctorRole, usePermission } from '../context/PermissionContext';
import {
  type Prescription,
  prescriptionsApi,
} from '../features/prescriptions/api/prescriptionsApi';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { useDoctorSchedules } from '../hooks/useDoctorSchedules';
import { splitPatientName } from '../lib/appointmentPatient';
import { remarksOf, scheduleStatus } from '../lib/schedule';
import { useIsBelow } from '../shared/layout/breakpoints';
import type {
  Appointment,
  DoctorScheduleAppointmentItem,
  DoctorScheduleSummary,
} from '../types/appointment';
import { scheduleStats } from './scheduleStats';

function getTodayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function shiftDate(dateStr: string, deltaDays: number): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    const date = new Date(y, m - 1, d + deltaDays);
    const nextY = date.getFullYear();
    const nextM = String(date.getMonth() + 1).padStart(2, '0');
    const nextD = String(date.getDate()).padStart(2, '0');
    return `${nextY}-${nextM}-${nextD}`;
  } catch {
    return dateStr;
  }
}

function toFullAppointment(
  item: DoctorScheduleAppointmentItem,
  doc: DoctorScheduleSummary,
): Appointment {
  const appt: Appointment = {
    id: item.id,
    patientId: item.patientId,
    patientName: item.patientName,
    patientPhone: item.patientPhone,
    doctorId: doc.id,
    doctorName: doc.name,
    scheduledStart: item.scheduledStart,
    scheduledEnd: item.scheduledEnd,
    date: item.date,
    time: item.time,
    tokenNumber: item.tokenNumber,
    purpose: item.purpose,
    status: item.status,
    createdAt: item.createdAt,
    created_at: item.createdAt,
    updatedAt: item.createdAt,
  };
  if (item.patientEmail) appt.patientEmail = item.patientEmail;
  if (doc.specialization) appt.doctorSpecialty = doc.specialization;
  if (doc.phone) appt.doctorPhone = doc.phone;
  if (doc.email) appt.doctorEmail = doc.email;
  if (doc.hospitalName) appt.hospitalName = doc.hospitalName;
  if (doc.branchName) appt.branchName = doc.branchName;
  if (item.patientNote) appt.patientNote = item.patientNote;
  if (item.rescheduleReason) appt.rescheduleReason = item.rescheduleReason;
  if (item.cancellationReason) appt.cancellationReason = item.cancellationReason;
  return appt;
}

const STATUS_FACET: Facet<Appointment> = {
  id: 'status',
  label: 'Status',
  allLabel: 'All statuses',
  quick: true,
  value: (a) => scheduleStatus(a.status),
  optionLabel: (v) =>
    ({
      scheduled: 'Scheduled / active',
      completed: 'Completed',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    })[v] ?? v,
  order: ['scheduled', 'completed', 'cancelled', 'no_show'],
};
const SPECIALIZATION_FACET: Facet<Appointment> = {
  id: 'specialization',
  label: 'Specialization',
  allLabel: 'All specializations',
  value: (a) => a.doctorSpecialty,
};
const BRANCH_FACET: Facet<Appointment> = {
  id: 'branch',
  label: 'Branch & Hospital',
  allLabel: 'All locations',
  value: (a) => [a.branchName, a.hospitalName].find(Boolean),
};

const COLUMN_GROUPS = [
  {
    id: 'patient',
    label: 'Patient details',
    description: 'Who the patient is and how to reach them.',
  },
  {
    id: 'visit',
    label: 'Visit details',
    description: 'When the visit is, why, and how far it has come.',
  },
];

const doctorIdOf = (a: Appointment) => a.doctorId;

function MenuLabel({
  icon: Icon,
  iconColor,
  color,
  weight,
  text,
}: {
  icon: LucideIcon;
  iconColor: string;
  color: string;
  weight: number;
  text: string;
}) {
  return (
    <span
      className="inline-flex items-center gap-2 text-[13px]"
      style={{ color, fontWeight: weight }}
    >
      <Icon size={14} style={{ color: iconColor }} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

export default function DoctorTodayAppointments() {
  const [todayStr] = useState(getTodayString);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [showFreeDoctors, setShowFreeDoctors] = useState(false);
  const schedules = useDoctorSchedules(selectedDate);
  const { doctors } = schedules;
  // The date controls need the room in the title row on narrower screens.
  const isBelowXl = useIsBelow('xl');
  const isBelow2xl = useIsBelow('2xl');

  // Modals and Drawer states
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [preselectedDoctorId, setPreselectedDoctorId] = useState<string | undefined>(undefined);
  const [viewingAppointment, setViewingAppointment] = useState<Appointment | null>(null);
  const [reschedulingAppointment, setReschedulingAppointment] = useState<Appointment | null>(null);
  const [cancellingAppointment, setCancellingAppointment] = useState<Appointment | null>(null);
  const [prescriptionAppt, setPrescriptionAppt] = useState<Appointment | null>(null);
  const [viewingPrescription, setViewingPrescription] = useState<Prescription | null>(null);
  const [isViewRxOpen, setIsViewRxOpen] = useState(false);

  const { message } = App.useApp();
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

  // One row per appointment, doctor after doctor, each in the order of the day.
  const resource = {
    ...schedules,
    items: useMemo(
      () => doctors.flatMap((d) => d.appointments.map((a) => toFullAppointment(a, d))),
      [doctors],
    ),
  };
  const stats = useMemo(
    () => scheduleStats(doctors, new Date(schedules.syncedAt ?? 0)),
    [doctors, schedules.syncedAt],
  );
  const doctorsById = useMemo(() => new Map(doctors.map((d) => [d.id, d])), [doctors]);
  const freeDoctorIds = doctors.filter((d) => d.appointments.length === 0).map((d) => d.id);

  const facets = useMemo<Facet<Appointment>[]>(
    () =>
      // Doctors only see their own day, so they have no doctor to choose.
      isDoctorUser
        ? [STATUS_FACET]
        : [
            {
              id: 'doctor',
              label: 'Doctor',
              allLabel: 'All doctors',
              quick: true,
              value: doctorIdOf,
              optionLabel: (id) => doctorsById.get(id)?.name ?? 'Doctor',
            },
            STATUS_FACET,
            SPECIALIZATION_FACET,
            BRANCH_FACET,
          ],
    [doctorsById, isDoctorUser],
  );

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
      } else {
        message.info(`No prescription created yet for ${appt.patientName || 'this consultation'}.`);
      }
    } catch {
      hideLoading();
      message.error('Failed to load prescription.');
    }
  };

  const openBooking = (doctorId?: string) => {
    setPreselectedDoctorId(doctorId);
    setIsScheduleModalOpen(true);
  };

  const menuItems = (a: Appointment): NonNullable<MenuProps['items']> => {
    const isActive =
      a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'rescheduled';

    const items: NonNullable<MenuProps['items']> = [];

    if (isRxViewable) {
      items.push({
        key: 'view-prescription',
        label: (
          <MenuLabel
            icon={FileText}
            iconColor="#16a34a"
            color="#16a34a"
            weight={600}
            text="View Prescription"
          />
        ),
        onClick: () => {
          void handleViewPrescription(a);
        },
      });
    }

    if (isRxCreatable) {
      items.push({
        key: 'prescription',
        label: (
          <MenuLabel
            icon={FileText}
            iconColor="#0f766e"
            color="#1e293b"
            weight={500}
            text="Create Prescription"
          />
        ),
        onClick: () => setPrescriptionAppt(a),
      });
    }

    items.push({
      key: 'view',
      label: (
        <MenuLabel
          icon={Eye}
          iconColor="#64748b"
          color="#475569"
          weight={500}
          text="View Details"
        />
      ),
      onClick: () => setViewingAppointment(a),
    });

    if (isApptUpdatable) {
      items.push({
        key: 'edit',
        label: (
          <MenuLabel icon={Pencil} iconColor="#64748b" color="#1e293b" weight={500} text="Edit" />
        ),
        onClick: () => setViewingAppointment(a),
      });
    }

    if (isActive && (isApptUpdatable || isApptDeletable)) {
      items.push({ type: 'divider' });
      if (isApptUpdatable) {
        items.push({
          key: 'reschedule',
          label: (
            <MenuLabel
              icon={CalendarClock}
              iconColor="#64748b"
              color="#1e293b"
              weight={500}
              text="Reschedule"
            />
          ),
          onClick: () => setReschedulingAppointment(a),
        });
      }
      if (isApptDeletable) {
        items.push({
          key: 'cancel',
          label: (
            <MenuLabel
              icon={CalendarX2}
              iconColor="#dc2626"
              color="#dc2626"
              weight={500}
              text="Cancel Appointment"
            />
          ),
          danger: true,
          onClick: () => setCancellingAppointment(a),
        });
      }
    }

    return items;
  };

  const actionMenu = (a: Appointment, label: string) => (
    <Dropdown menu={{ items: menuItems(a) }} trigger={['click']} placement="bottomRight">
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

  const prescriptionButton = (a: Appointment) =>
    isRxCreatable && (
      <button
        type="button"
        className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
        onClick={() => setPrescriptionAppt(a)}
        title="Create Prescription"
        aria-label={`Create prescription for ${a.patientName}`}
      >
        <FileText size={12} aria-hidden="true" />
        <span className="hidden xl:inline">Prescription</span>
      </button>
    );

  const columns: Column<Appointment>[] = [
    {
      id: 'schedule',
      header: 'Time & token',
      group: 'visit',
      sort: (a) => new Date(a.scheduledStart).getTime(),
      exportAs: [
        { header: 'Doctor', value: (a) => a.doctorName },
        { header: 'Department', value: (a) => a.doctorSpecialty },
        { header: 'Date', value: (a) => a.date },
        { header: 'Time', value: (a) => a.time },
        { header: 'Token', value: (a) => a.tokenNumber },
      ],
      cell: (a) => <TwoLineCell main={a.time} sub={`Token ${a.tokenNumber}`} />,
    },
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
        <PatientNameCell
          {...splitPatientName(a.patientName)}
          onOpen={() => setViewingAppointment(a)}
        />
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
      id: 'purpose',
      header: 'Purpose / remarks',
      group: 'visit',
      sort: (a) => a.purpose.toLowerCase(),
      exportAs: [
        { header: 'Purpose', value: (a) => a.purpose },
        {
          header: 'Remarks',
          value: (a) =>
            remarksOf(a)
              .map((r) => r.text)
              .join('; '),
        },
      ],
      cell: (a) => <PurposeCell appointment={a} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'visit',
      sort: (a) => a.status,
      cell: (a) => <AppointmentStatusPill status={a.status} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="TODAYS_SCHEDULE"
        fallbackSlugs={['APPOINTMENTS']}
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the day itself failed to load; the table shows the error.
          schedules.error && !schedules.syncedAt ? null : (
            <StatStrip label="Schedule summary" items={stats} loading={!schedules.syncedAt} />
          )
        }
        canCreate={isApptCreatable}
        canUpdate={isApptUpdatable}
        canDelete={isApptDeletable}
        title="Today's Schedule"
        titleTag={isBelowXl ? undefined : formatDisplayDate(selectedDate)}
        subtitle="Daily doctor-wise consultation schedules, patient queues, and appointment statuses."
        icon={CalendarClock}
        noun="appointment"
        nounPlural="appointments"
        emptyTitle={`No appointments on ${formatDisplayDate(selectedDate)}`}
        emptyHint={
          isApptCreatable
            ? 'Pick another day, or schedule an appointment.'
            : 'Pick another day to see its appointments.'
        }
        resource={resource}
        scope={selectedDate}
        searchPlaceholder="Search patient, doctor, token…"
        searchFields={(a) => [
          a.patientName,
          a.patientPhone,
          a.patientEmail,
          a.tokenNumber,
          a.purpose,
          a.doctorName,
          a.doctorSpecialty,
        ]}
        facets={facets}
        extraActions={
          <DayPicker
            date={selectedDate}
            isToday={selectedDate === todayStr}
            onShift={(days) => setSelectedDate((prev) => shiftDate(prev, days))}
            onToday={() => setSelectedDate(todayStr)}
            onChange={setSelectedDate}
          />
        }
        toolbarExtra={
          freeDoctorIds.length > 0 && (
            <button
              type="button"
              className={cx(
                'ui-tap inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
                showFreeDoctors
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
              )}
              onClick={() => setShowFreeDoctors((prev) => !prev)}
              aria-pressed={showFreeDoctors}
              title="Also list doctors without appointments on this day"
            >
              <UserX size={13} aria-hidden="true" />
              <span className="max-lg:sr-only">Doctors without appointments</span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] leading-none font-bold text-slate-600 tabular-nums">
                {freeDoctorIds.length}
              </span>
            </button>
          )
        }
        grouping={{
          idOf: doctorIdOf,
          emptyGroupIds: showFreeDoctors ? freeDoctorIds : [],
          collapsible: true,
          headerPerGroup: true,
          labelOf: (id) => doctorsById.get(id)?.name ?? 'doctor',
          heading: (id) => {
            const doctor = doctorsById.get(id);
            return (
              doctor && (
                <DoctorGroupHeading
                  doctor={doctor}
                  onBook={isApptCreatable ? () => openBooking(id) : undefined}
                />
              )
            );
          },
        }}
        columns={columns}
        createLabel={isBelow2xl ? 'Schedule' : 'Schedule Appointment'}
        onCreate={() => openBooking()}
        nameOf={(a) => `${a.patientName} (${a.tokenNumber})`}
        onRowClick={setViewingAppointment}
        activeId={viewingAppointment?.id ?? null}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(a) => (
          <AppointmentCard
            key={a.id}
            appointment={a}
            {...splitPatientName(a.patientName)}
            location={[a.hospitalName, a.branchName].filter(Boolean).join(' · ') || 'Main Clinic'}
            note={
              remarksOf(a)
                .map((r) => r.text)
                .join(' · ') || undefined
            }
            menu={
              <>
                {prescriptionButton(a)}
                {actionMenu(a, 'Card actions for')}
              </>
            }
            onOpen={() => setViewingAppointment(a)}
          />
        )}
        rowActions={(a) => (
          <div
            role="presentation"
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {prescriptionButton(a)}
            {actionMenu(a, 'Actions for')}
          </div>
        )}
      />

      {/* Schedule Appointment Modal */}
      <ScheduleAppointmentModal
        isOpen={isScheduleModalOpen}
        preselectedDoctorId={preselectedDoctorId}
        onClose={() => {
          setIsScheduleModalOpen(false);
          setPreselectedDoctorId(undefined);
        }}
        onSuccess={() => {
          void schedules.refresh();
        }}
      />

      {/* Reschedule Modal */}
      <RescheduleAppointmentModal
        isOpen={Boolean(reschedulingAppointment)}
        appointment={reschedulingAppointment}
        onClose={() => setReschedulingAppointment(null)}
        onSuccess={() => {
          void schedules.refresh();
          if (viewingAppointment?.id === reschedulingAppointment?.id) {
            setViewingAppointment(null);
          }
        }}
      />

      {/* Cancel Modal */}
      <CancelAppointmentModal
        isOpen={Boolean(cancellingAppointment)}
        appointment={cancellingAppointment}
        onClose={() => setCancellingAppointment(null)}
        onSuccess={() => {
          void schedules.refresh();
          if (viewingAppointment?.id === cancellingAppointment?.id) {
            setViewingAppointment(null);
          }
        }}
      />

      {/* View Appointment Details Drawer */}
      <AppointmentDrawer
        appointment={viewingAppointment}
        onClose={() => setViewingAppointment(null)}
        onReschedule={(appt) => {
          setReschedulingAppointment(appt);
        }}
        onCancel={(appt) => {
          setCancellingAppointment(appt);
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
            phone: prescriptionAppt.patientPhone,
          }}
          onClose={() => setPrescriptionAppt(null)}
          onSuccess={(createdRx) => {
            setPrescriptionAppt(null);
            void schedules.refresh();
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
      />
    </>
  );
}
