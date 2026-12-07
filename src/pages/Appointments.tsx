import { App, Dropdown, type MenuProps } from 'antd';
import {
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Clock,
  Eye,
  FileText,
  MoreVertical,
  Pencil,
  Phone,
  Stethoscope,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import AppointmentDrawer from '../components/AppointmentDrawer';
import CancelAppointmentModal from '../components/CancelAppointmentModal';
import EditAppointmentModal from '../components/EditAppointmentModal';
import RescheduleAppointmentModal from '../components/RescheduleAppointmentModal';
import ScheduleAppointmentModal from '../components/ScheduleAppointmentModal';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet } from '../components/ui/facets';
import { useResource } from '../hooks/useResource';
import { isDoctorRole, usePermission } from '../context/PermissionContext';
import { initials, titleCase } from '../lib/format';
import type { Appointment } from '../types/appointment';
import DoctorTodayAppointments from './DoctorTodayAppointments';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { type Prescription, prescriptionsApi } from '../features/prescriptions/api/prescriptionsApi';
import api from '../utils/api';
import { resolveImageUrl } from '../utils/doctorAvatar';
import { ProfilePhoto } from '../components/ui/ProfilePhoto';

const FACETS: Facet<Appointment>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (a) => a.status,
    optionLabel: (v) => titleCase(v.replace('_', ' ')),
    order: ['scheduled', 'confirmed', 'rescheduled', 'completed', 'cancelled', 'no_show'],
  },
  {
    id: 'doctor',
    label: 'Doctor',
    allLabel: 'All doctors',
    value: (a) => a.doctorName || 'Unknown Doctor',
  },
  {
    id: 'branch',
    label: 'Branch & Hospital',
    allLabel: 'All locations',
    value: (a) => a.branchName || a.hospitalName || 'Main Clinic',
    inPanel: false,
  },
  addedFacet<Appointment>(),
];
// Doctors only ever get their own appointments (enforced by the API), so a
// doctor filter has nothing to choose between.
const DOCTOR_FACETS = FACETS.filter((f) => f.id !== 'doctor');

export default function Appointments() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') === 'today' ? 'today' : 'all';

  const resource = useResource<Appointment>('appointments', 'appointments');
  const { canCreate, canView, canUpdate, canDelete, roleName, hasRole } = usePermission();
  const isDoctorUser = isDoctorRole(roleName) || hasRole('DOCTOR', 'Doctor');

  const isApptCreatable =
    canCreate('APPOINTMENTS', ['TODAYS_SCHEDULE']) ||
    canCreate('TODAYS_SCHEDULE', ['APPOINTMENTS']) ||
    isDoctorUser;
  const isApptUpdatable =
    canUpdate('APPOINTMENTS', ['TODAYS_SCHEDULE']) ||
    canUpdate('TODAYS_SCHEDULE', ['APPOINTMENTS']) ||
    isDoctorUser;
  const isApptDeletable =
    canDelete('APPOINTMENTS', ['TODAYS_SCHEDULE']) ||
    canDelete('TODAYS_SCHEDULE', ['APPOINTMENTS']);
  const isRxViewable = canView('PRESCRIPTIONS') || isDoctorUser;
  const isRxCreatable = canCreate('PRESCRIPTIONS') || isDoctorUser;
  const isRxUpdatable = canUpdate('PRESCRIPTIONS') || isDoctorUser;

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

  const renderStatus = (status: string) => {
    const s = status.toLowerCase();
    let bg = '#f8fafc';
    let fg = '#475569';
    let border = '#e2e8f0';
    let dot = '#94a3b8';

    if (s === 'scheduled' || s === 'confirmed') {
      bg = '#f0fdf4';
      fg = '#15803d';
      border = '#bbf7d0';
      dot = '#16a34a';
    } else if (s === 'completed') {
      bg = '#f8fafc';
      fg = '#475569';
      border = '#e2e8f0';
      dot = '#94a3b8';
    } else if (s === 'rescheduled') {
      bg = '#fffbeb';
      fg = '#92400e';
      border = '#fef3c7';
      dot = '#d97706';
    } else if (s === 'cancelled') {
      bg = '#fef2f2';
      fg = '#991b1b';
      border = '#fee2e2';
      dot = '#ef4444';
    }

    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '2.5px 8px',
          borderRadius: 6,
          fontSize: 11.5,
          fontWeight: 600,
          background: bg,
          color: fg,
          border: `1px solid ${border}`,
          whiteSpace: 'nowrap',
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: dot,
            flexShrink: 0,
          }}
        />
        <span>{titleCase(status.replace('_', ' '))}</span>
      </span>
    );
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
            <FileText size={14} style={{ color: '#2563eb' }} />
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

  // Deep link from a notification: /appointments?appointmentId=<id> opens that appointment once the list is loaded.
  const linkedAppointmentId = searchParams.get('appointmentId');
  const [handledLink, setHandledLink] = useState<{ id: string; found: boolean } | null>(null);
  if (linkedAppointmentId && !resource.loading && handledLink?.id !== linkedAppointmentId) {
    const match = resource.items.find((a) => a.id === linkedAppointmentId);
    setHandledLink({ id: linkedAppointmentId, found: Boolean(match) });
    if (match) setViewingAppointment(match);
  } else if (!linkedAppointmentId && handledLink) {
    // Link consumed: forget it so the same link opens again next time.
    setHandledLink(null);
  }
  useEffect(() => {
    if (!handledLink) return;
    if (!handledLink.found) void message.info('That appointment is not in your current list.');
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('appointmentId');
        return next;
      },
      { replace: true },
    );
  }, [handledLink, message, setSearchParams]);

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
      width: '26%',
      sort: (a) => a.patientName.toLowerCase(),
      cell: (a) => {
        const patientInitials = initials(a.patientName || 'Patient');
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: '#f1f5f9',
                color: '#334155',
                border: '1px solid #e2e8f0',
                fontSize: 11.5,
                fontWeight: 650,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {patientInitials}
            </span>
            <div style={{ minWidth: 0, overflow: 'hidden' }}>
              <button
                type="button"
                className="appt-patient-name"
                onClick={(e) => {
                  e.stopPropagation();
                  openDetails(a);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  font: 'inherit',
                  fontWeight: 600,
                  fontSize: 13,
                  color: '#0f172a',
                  cursor: 'pointer',
                  textAlign: 'left',
                  display: 'block',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 200,
                }}
              >
                {a.patientName}
              </button>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11.5,
                  color: '#64748b',
                  marginTop: 2,
                }}
              >
                {a.patientPhone ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Phone size={11} style={{ color: '#94a3b8' }} />
                    <span>{a.patientPhone}</span>
                  </span>
                ) : a.patientEmail ? (
                  <span
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: 160,
                    }}
                  >
                    {a.patientEmail}
                  </span>
                ) : (
                  <span style={{ color: '#94a3b8' }}>No contact info</span>
                )}
                {a.patientGender && (
                  <>
                    <span style={{ color: '#cbd5e1' }}>•</span>
                    <span>{titleCase(a.patientGender)}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      id: 'doctor',
      header: 'Doctor & Department',
      width: '22%',
      sort: (a) => a.doctorName.toLowerCase(),
      cell: (a) => (
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: 13,
              color: '#0f172a',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: 220,
            }}
          >
            {a.doctorName}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginTop: 2,
              flexWrap: 'nowrap',
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 500,
                color: '#475569',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 5,
                padding: '1.5px 7px',
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3.5,
              }}
            >
              <Stethoscope size={10.5} style={{ color: '#64748b' }} />
              <span>{a.doctorSpecialty || 'General Practitioner'}</span>
            </span>
            {a.branchName && (
              <span
                style={{
                  fontSize: 11,
                  color: '#64748b',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                title={a.branchName}
              >
                • {a.branchName}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'schedule',
      header: 'Schedule & Token',
      width: '18%',
      sort: (a) => new Date(a.scheduledStart).getTime(),
      cell: (a) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontWeight: 600, fontSize: 12.5, color: '#0f172a', whiteSpace: 'nowrap' }}>
              {a.date}
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: '#334155',
                background: '#f1f5f9',
                border: '1px solid #e2e8f0',
                padding: '1.5px 7px',
                borderRadius: 5,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              {a.tokenNumber}
            </span>
          </div>
          <div
            style={{
              fontSize: 11.5,
              color: '#64748b',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              marginTop: 2,
            }}
          >
            <Clock size={11} style={{ color: '#94a3b8' }} />
            <span>{a.time}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      width: '14%',
      sort: (a) => a.status,
      cell: (a) => renderStatus(a.status),
    },
    {
      id: 'purpose',
      header: 'Purpose / Reason',
      hideBelow: 'lg',
      width: '20%',
      sort: (a) => a.purpose.toLowerCase(),
      cell: (a) => (
        <div style={{ minWidth: 0, maxWidth: 220 }}>
          <div
            style={{
              fontWeight: 500,
              fontSize: 12.5,
              color: '#1e293b',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
            title={a.purpose}
          >
            {a.purpose}
          </div>
          {(a.patientNote || a.rescheduleReason || a.cancellationReason) && (
            <div
              style={{
                fontSize: 11,
                color: '#64748b',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: 1,
              }}
              title={a.patientNote || a.rescheduleReason || a.cancellationReason}
            >
              {a.patientNote || a.rescheduleReason || a.cancellationReason}
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="appointments-tab-container" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {currentTab === 'today' ? (
        <DoctorTodayAppointments />
      ) : (
        <div className="appointments-all-view">
          <DataView
            moduleSlug="APPOINTMENTS"
            fallbackSlugs={['TODAYS_SCHEDULE']}
            canCreate={isApptCreatable}
            canUpdate={isApptUpdatable}
            canDelete={isApptDeletable}
            title="Appointments"
            subtitle="Schedule and track patient consultations, check doctor availability, and manage appointments."
            icon={CalendarDays}
            noun="appointment"
            nounPlural="appointments"
            resource={resource}
            searchPlaceholder="Search by patient name, phone, doctor, token..."
            searchFields={(a) => [a.patientName, a.patientPhone, a.doctorName, a.tokenNumber, a.purpose]}
            facets={isDoctorUser ? DOCTOR_FACETS : FACETS}
            dateOf={(a) => a.scheduledStart}
            dateLabel="Date"
            columns={columns}
            createLabel="Schedule Appointment"
            onCreate={() => setIsScheduleOpen(true)}
            onDelete={(a) => api.delete(`appointments/${a.id}`)}
            nameOf={(a) => `${a.patientName} (${a.tokenNumber})`}
            onRowClick={(a) => openDetails(a)}
            activeId={viewingAppointment?.id ?? null}
            minTableWidth={800}
            enableDesktopCardView
            desktopViewModePlacement="header"
            renderMobileCard={(appt) => {
              const patientInitials = initials(appt.patientName || 'Patient');
              const apptExtras = appt as Appointment & {
                patientCode?: string;
                patient_code?: string;
                patientImageUrl?: string;
                profile_image_url?: string;
              };
              const patientAvatarUrl = resolveImageUrl(
                apptExtras.patientImageUrl || apptExtras.profile_image_url,
              );
              const patientCode = apptExtras.patientCode || apptExtras.patient_code;
              const locationLabel = [appt.hospitalName, appt.branchName].filter(Boolean).join(' • ');
              const reasonNote = appt.patientNote || appt.rescheduleReason || appt.cancellationReason;

              return (
                <div
                  key={appt.id}
                  data-testid={`appointment-card-${appt.id}`}
                  className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-2xs space-y-3 cursor-pointer hover:border-slate-300 transition-colors flex flex-col justify-between w-full min-w-0"
                  onClick={() => openDetails(appt)}
                >
                  <div className="space-y-3 min-w-0">
                    {/* Header: Patient, Token, Status */}
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 font-bold text-xs grid place-items-center shrink-0 overflow-hidden border border-slate-200">
                          <ProfilePhoto
                            src={patientAvatarUrl}
                            alt={appt.patientName}
                            className="w-full h-full object-cover"
                            fallback={patientInitials}
                          />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {appt.patientName}
                            {patientCode && !appt.patientName.includes(patientCode) ? ` (${patientCode})` : ''}
                          </h4>
                          <div className="text-[11px] text-slate-500 truncate">
                            {appt.patientPhone || appt.patientEmail || 'No contact info'}{' '}
                            {appt.patientGender ? `• ${titleCase(appt.patientGender)}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5 flex-wrap justify-end">
                        <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {appt.tokenNumber}
                        </span>
                        {renderStatus(appt.status)}
                      </div>
                    </div>

                    {/* Doctor & Schedule Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
                      <div className="min-w-0">
                        <span className="text-slate-400 block text-[10px] font-semibold">Doctor & Specialty</span>
                        <span className="font-semibold text-slate-800 truncate block">
                          {appt.doctorName}
                        </span>
                        <span className="text-[10.5px] text-slate-500 truncate block">
                          {appt.doctorSpecialty || 'General Practitioner'}
                          {locationLabel ? ` • ${locationLabel}` : ''}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-slate-400 block text-[10px] font-semibold">Date & Time</span>
                        <span className="font-semibold text-slate-800 flex items-center gap-1">
                          <Clock size={11} className="text-blue-600 shrink-0" />
                          <span className="truncate">{appt.date} at {appt.time}</span>
                        </span>
                      </div>
                    </div>

                    {/* Purpose / Remarks */}
                    {(appt.purpose || reasonNote) && (
                      <div className="text-[11px] text-slate-700 bg-white p-2 rounded border border-slate-100 min-w-0">
                        <span className="font-semibold text-slate-500 text-[10px] block">Purpose / Reason</span>
                        {appt.purpose && <p className="line-clamp-2 font-medium text-slate-800">{appt.purpose}</p>}
                        {reasonNote && (
                          <p className="text-[10.5px] text-slate-500 mt-0.5 line-clamp-2" title={reasonNote}>
                            {reasonNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div
                    className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 min-w-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-md border border-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                        onClick={() => openDetails(appt)}
                        aria-label={`View details for ${appt.patientName}`}
                      >
                        <Eye size={12} />
                        <span>Details</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <Dropdown
                        menu={{ items: getActionMenuItems(appt) }}
                        trigger={['click']}
                        placement="bottomRight"
                      >
                        <button
                          type="button"
                          className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                          title="Actions"
                          aria-label={`Card actions for ${appt.patientName}`}
                        >
                          <MoreVertical size={14} />
                        </button>
                      </Dropdown>
                    </div>
                  </div>
                </div>
              );
            }}
            rowActions={(a) => (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}
              >
                <Dropdown
                  menu={{ items: getActionMenuItems(a) }}
                  trigger={['click']}
                  placement="bottomRight"
                >
                  <button
                    type="button"
                    className="appt-action-btn appt-action-menu"
                    title="Actions"
                    aria-label={`Actions for ${a.patientName}`}
                  >
                    <MoreVertical size={15} />
                  </button>
                </Dropdown>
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
            onSuccess={() => {
              void resource.refresh();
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
            onSuccess={() => {
              void resource.refresh();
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
            onSuccess={() => {
              void resource.refresh();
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

          <style>{`
            .appointments-all-view {
              flex: 1;
              min-height: 0;
              display: flex;
              flex-direction: column;
              overflow: hidden;
            }
            .appointments-all-view .ui-page {
              gap: 8px;
              padding: 0 4px;
            }
            /* The wrappers above clip (overflow: hidden) from 1025px up, so the
               list page must shrink to their height for its card list / table to
               scroll inside and keep pagination on screen, as on the Patients
               page. (.ui-page alone never shrinks, which clipped the list.) */
            @media (min-width: 1025px) {
              .appointments-all-view > .ui-page {
                flex: 1 1 0%;
                min-height: 0;
              }
            }
            .appointments-all-view .ui-header {
              padding: 4px 6px;
            }
            .appointments-all-view .ui-table-card {
              border: 1px solid #e2e8f0;
              border-radius: 12px;
              box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
              background: #ffffff;
            }
            .appointments-all-view .ui-table th {
              height: 38px;
              padding: 0 12px;
              background: #f8fafc;
              border-bottom: 1px solid #e2e8f0;
              color: #475569;
              font-size: 11px;
              font-weight: 650;
              letter-spacing: 0.05em;
            }
            .appointments-all-view .ui-table td {
              height: 52px;
              padding: 6px 12px;
              border-bottom: 1px solid #f1f5f9;
              color: #334155;
              font-size: 12.5px;
            }
            .appointments-all-view .ui-table tbody tr:hover td {
              background: #fafafa;
            }
            .appointments-all-view .ui-table tbody tr.is-selected td {
              background: #f8fafc;
            }
            .appointments-all-view .ui-table tbody tr.is-open td {
              background: #f8fafc;
            }
            .appointments-all-view .ui-table td.ui-col-actions {
              background: #ffffff;
              box-shadow: -8px 0 8px -8px rgba(16, 24, 40, 0.06);
            }
            .appointments-all-view .ui-table tbody tr:hover td.ui-col-actions {
              background: #fafafa;
            }
            .appointments-all-view .ui-table tbody tr.is-selected td.ui-col-actions,
            .appointments-all-view .ui-table tbody tr.is-open td.ui-col-actions {
              background: #f8fafc;
            }
            .appointments-all-view .appt-patient-name:hover {
              color: #2563eb !important;
            }
            .appointments-all-view .appt-action-btn {
              width: 28px;
              height: 28px;
              border-radius: 6px;
              border: none !important;
              background: transparent !important;
              box-shadow: none !important;
              color: #64748b;
              display: inline-grid;
              place-items: center;
              cursor: pointer;
              transition: all 0.15s ease;
            }
            .appointments-all-view .appt-action-menu:hover,
            .appointments-all-view .appt-action-menu:focus-visible {
              background: #f1f5f9 !important;
              border: none !important;
              color: #0f172a;
            }
            .appointments-all-view .ui-checkbox {
              width: 16px;
              height: 16px;
              cursor: pointer;
              accent-color: #2563eb;
              border-radius: 4px;
              transition: transform 0.12s ease, filter 0.12s ease;
              vertical-align: middle;
            }
            .appointments-all-view .ui-checkbox:hover {
              transform: scale(1.08);
              filter: brightness(0.95);
            }
            .appointments-all-view .ui-checkbox:focus-visible {
              outline: 2px solid #2563eb;
              outline-offset: 2px;
            }
            .appointments-all-view .ui-bulkbar {
              background: #0f172a;
              border: 1px solid #334155;
              border-radius: 9999px;
              padding: 6px 14px;
              box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.35);
            }
            .appointments-all-view .ui-bulkbar .ui-btn {
              border-radius: 9999px;
            }
            .appointments-all-view .ui-btn-primary.ui-btn-pill {
              background: #2563eb !important;
              box-shadow: 0 1px 3px rgba(37, 99, 235, 0.25) !important;
            }
            .appointments-all-view .ui-btn-primary.ui-btn-pill:hover {
              background: #1d4ed8 !important;
              box-shadow: 0 2px 6px rgba(37, 99, 235, 0.3) !important;
            }
            .appointments-all-view .ui-hub-btn {
              color: #2563eb;
            }
            .appointments-all-view .ui-hub-icon {
              color: #2563eb;
            }
            .appointments-all-view table {
              min-width: 800px !important;
            }
            @media (max-width: 1024px) {
              .appointments-tab-container,
              .appointments-all-view {
                height: auto !important;
                min-height: 100% !important;
                overflow: visible !important;
              }
            }
            @media (max-width: 640px) {
              .appointments-all-view .ui-page {
                padding: 0 !important;
                gap: 6px !important;
              }
              .appointments-all-view .ui-header {
                padding: 2px 0 !important;
              }
            }
          `}</style>
        </div>
      )}
    </div>
  );
}
