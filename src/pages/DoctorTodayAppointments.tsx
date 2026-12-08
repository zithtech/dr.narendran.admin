import { App, Dropdown, type MenuProps } from 'antd';
import {
  Calendar,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  FileText,
  Filter,
  Loader2,
  Mail,
  MapPin,
  MoreVertical,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Stethoscope,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import AppointmentDrawer from '../components/AppointmentDrawer';
import CancelAppointmentModal from '../components/CancelAppointmentModal';
import RescheduleAppointmentModal from '../components/RescheduleAppointmentModal';
import ScheduleAppointmentModal from '../components/ScheduleAppointmentModal';
import { Badge, type BadgeTone } from '../components/ui/primitives';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { ViewModeSwitcher } from '../components/ui/ViewModeSwitcher';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { type Prescription, prescriptionsApi } from '../features/prescriptions/api/prescriptionsApi';
import { isDoctorRole, usePermission } from '../context/PermissionContext';
import type {
  Appointment,
  AppointmentStatus,
  DoctorDailyScheduleResult,
  DoctorScheduleAppointmentItem,
  DoctorScheduleSummary,
} from '../types/appointment';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';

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
      weekday: 'long',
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

function toFullAppointment(item: DoctorScheduleAppointmentItem, doc: DoctorScheduleSummary): Appointment {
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

const getStatusBadgeTone = (status: AppointmentStatus): BadgeTone => {
  switch (status.toLowerCase()) {
    case 'completed':
      return 'green';
    case 'scheduled':
    case 'confirmed':
      return 'green';
    case 'rescheduled':
      return 'amber';
    case 'cancelled':
      return 'red';
    case 'no_show':
      return 'neutral';
    default:
      return 'neutral';
  }
};

export default function DoctorTodayAppointments() {
  const todayStr = useMemo(() => getTodayString(), []);

  // Filter & Search states
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyWithAppointments, setOnlyWithAppointments] = useState<boolean>(true);
  const [appointmentsViewMode, setAppointmentsViewMode] = useState<'cards' | 'table'>('table');

  // Data fetching states
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [scheduleData, setScheduleData] = useState<DoctorDailyScheduleResult | null>(null);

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

  const fetchDoctorSchedules = useCallback(async (date: string, docId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { date };
      if (docId && docId !== 'all') {
        params['doctorId'] = docId;
      }
      const res = await api.get<{ status: string; data: DoctorDailyScheduleResult }>(
        'appointments/doctor-schedules',
        { params },
      );
      if (res.data?.data) {
        setScheduleData(res.data.data);
      } else {
        setScheduleData({ date, totalAppointments: 0, doctors: [] });
      }
    } catch (err: unknown) {
      console.error('Failed to load doctor schedules:', err);
      setError(getErrorMessage(err, 'Failed to load doctor appointment schedules.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDoctorSchedules(selectedDate, selectedDoctorId);
  }, [fetchDoctorSchedules, selectedDate, selectedDoctorId]);

  // Overall metrics across all fetched doctors
  const metrics = useMemo(() => {
    if (!scheduleData) {
      return {
        totalDoctors: 0,
        doctorsWithAppointments: 0,
        totalAppointments: 0,
        scheduled: 0,
        completed: 0,
        cancelled: 0,
      };
    }
    const totalDoctors = scheduleData.doctors.length;
    let doctorsWithAppointments = 0;
    let totalAppointments = 0;
    let scheduled = 0;
    let completed = 0;
    let cancelled = 0;

    for (const doc of scheduleData.doctors) {
      if (doc.stats.total > 0 || doc.appointments.length > 0) {
        doctorsWithAppointments += 1;
      }
      totalAppointments += doc.stats.total;
      scheduled += doc.stats.scheduled;
      completed += doc.stats.completed;
      cancelled += doc.stats.cancelled;
    }

    return {
      totalDoctors,
      doctorsWithAppointments,
      totalAppointments,
      scheduled,
      completed,
      cancelled,
    };
  }, [scheduleData]);

  // Filtered doctors based on doctor search, status filter, and onlyWithAppointments
  const displayedDoctors = useMemo(() => {
    if (!scheduleData) return [];

    const query = searchQuery.trim().toLowerCase();

    return scheduleData.doctors
      .map((doc) => {
        // Filter appointments by status and search query
        const filteredAppointments = doc.appointments.filter((appt) => {
          if (statusFilter !== 'all') {
            if (statusFilter === 'scheduled') {
              if (
                appt.status !== 'scheduled' &&
                appt.status !== 'confirmed' &&
                appt.status !== 'rescheduled'
              ) {
                return false;
              }
            } else if (appt.status !== statusFilter) {
              return false;
            }
          }

          if (query) {
            const matchesPatient =
              appt.patientName.toLowerCase().includes(query) ||
              appt.patientPhone.toLowerCase().includes(query) ||
              (appt.patientEmail && appt.patientEmail.toLowerCase().includes(query)) ||
              appt.tokenNumber.toLowerCase().includes(query) ||
              appt.purpose.toLowerCase().includes(query);

            const matchesDoctor =
              doc.name.toLowerCase().includes(query) ||
              doc.specialization.toLowerCase().includes(query);

            return matchesPatient || matchesDoctor;
          }

          return true;
        });

        return {
          ...doc,
          filteredAppointments,
        };
      })
      .filter((doc) => {
        // 1. Doctor dropdown filter
        if (selectedDoctorId !== 'all') {
          if (doc.id !== selectedDoctorId) return false;
          if (query || statusFilter !== 'all') {
            return doc.filteredAppointments.length > 0;
          }
          return true;
        }

        // 2. If search query or status filter is active
        if (query || statusFilter !== 'all') {
          return doc.filteredAppointments.length > 0;
        }

        // 3. User requirement: "list the the docter who has appoinment current date"
        if (onlyWithAppointments) {
          return doc.appointments.length > 0;
        }

        return true;
      });
  }, [scheduleData, searchQuery, statusFilter, selectedDoctorId, onlyWithAppointments]);

  const isToday = selectedDate === todayStr;
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const isFiltered = useMemo(() => {
    return (
      selectedDate !== todayStr ||
      selectedDoctorId !== 'all' ||
      statusFilter !== 'all' ||
      searchQuery.trim() !== '' ||
      !onlyWithAppointments
    );
  }, [selectedDate, todayStr, selectedDoctorId, statusFilter, searchQuery, onlyWithAppointments]);

  const handleResetFilters = () => {
    setSelectedDate(todayStr);
    setSelectedDoctorId('all');
    setStatusFilter('all');
    setSearchQuery('');
    setOnlyWithAppointments(true);
  };

  const handleOpenBooking = (docId?: string) => {
    if (!isApptCreatable) {
      void message.warning('You do not have permission to schedule appointments.');
      return;
    }
    setPreselectedDoctorId(docId);
    setIsScheduleModalOpen(true);
  };

  const handleOpenDetails = (appt: DoctorScheduleAppointmentItem, doc: DoctorScheduleSummary) => {
    setViewingAppointment(toFullAppointment(appt, doc));
  };

  const handleOpenReschedule = (appt: DoctorScheduleAppointmentItem, doc: DoctorScheduleSummary) => {
    if (!isApptUpdatable) return;
    setReschedulingAppointment(toFullAppointment(appt, doc));
  };

  const handleOpenCancel = (appt: DoctorScheduleAppointmentItem, doc: DoctorScheduleSummary) => {
    if (!isApptDeletable) return;
    setCancellingAppointment(toFullAppointment(appt, doc));
  };

  const handleOpenCreatePrescription = (appt: DoctorScheduleAppointmentItem, doc: DoctorScheduleSummary) => {
    if (!isRxCreatable) return;
    setPrescriptionAppt(toFullAppointment(appt, doc));
  };

  const getTodayActionMenuItems = (
    appt: DoctorScheduleAppointmentItem,
    doc: DoctorScheduleSummary,
  ): NonNullable<MenuProps['items']> => {
    const isActive =
      appt.status === 'scheduled' || appt.status === 'confirmed' || appt.status === 'rescheduled';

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
        onClick: () => void handleViewPrescription(toFullAppointment(appt, doc)),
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
        onClick: () => handleOpenCreatePrescription(appt, doc),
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
      onClick: () => handleOpenDetails(appt, doc),
    });

    if (isApptUpdatable) {
      items.push({
        key: 'edit',
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#1e293b' }}>
            <Pencil size={14} style={{ color: '#64748b' }} />
            <span>Edit</span>
          </span>
        ),
        onClick: () => handleOpenDetails(appt, doc),
      });
    }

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
          onClick: () => handleOpenReschedule(appt, doc),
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
          onClick: () => handleOpenCancel(appt, doc),
        });
      }
    }

    return items;
  };

  return (
    <div className={`dta-page-container${appointmentsViewMode === 'cards' ? ' is-cards' : ''}`} style={{ padding: '6px 12px 14px 12px', width: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <style>{`
        .dta-layout {
          display: flex;
          gap: 12px;
          align-items: flex-start;
          width: 100%;
          flex: 1;
          min-height: 0;
        }
        .dta-filters-panel {
          width: 260px;
          flex: 0 0 260px;
          min-width: 250px;
          max-width: 270px;
          box-sizing: border-box;
        }
        .dta-filters-card {
          background: #ffffff;
          border: 1px solid rgba(226, 232, 240, 0.9);
          border-radius: 8px;
          padding: 12px 14px;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
          display: flex;
          flex-direction: column;
          gap: 10px;
          max-height: calc(100vh - 120px);
          overflow-y: auto;
          overflow-x: hidden;
          box-sizing: border-box;
          scrollbar-width: thin;
          scrollbar-color: #cbd5e1 transparent;
          overscroll-behavior: contain;
          transition: padding 0.15s ease, gap 0.15s ease;
        }
        .dta-filters-card::-webkit-scrollbar {
          width: 5px;
        }
        .dta-filters-card::-webkit-scrollbar-track {
          background: transparent;
        }
        .dta-filters-card::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 4px;
        }
        .dta-filters-card::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
        /*
         * Card View: the same scrolling as the Patients page (see
         * src/components/ui/cardScrollLayout.ts). Below lg (1024px) the page
         * scrolls as a document; from lg up the page fills the viewport and the
         * appointment cards scroll inside the content panel, which takes all the
         * height left, instead of a fixed calc(100vh - 120px). Table View keeps
         * its existing rules.
         */
        @media (max-width: 1023.98px) {
          .dta-page-container.is-cards {
            flex: 1 0 auto !important;
            min-height: auto !important;
          }
          .dta-page-container.is-cards .dta-content-panel {
            max-height: none !important;
            overflow: visible !important;
          }
        }
        @media (min-width: 1024px) {
          .dta-page-container.is-cards {
            min-height: 480px !important;
          }
          .dta-page-container.is-cards .dta-content-panel {
            align-self: stretch;
            max-height: none;
            min-height: 0;
          }
        }
        .dta-content-panel {
          flex: 1 1 0%;
          min-width: 0;
          box-sizing: border-box;
          max-height: calc(100vh - 120px);
          overflow-y: auto;
          overflow-x: hidden;
          scrollbar-width: thin;
          scrollbar-color: #cbd5e1 transparent;
          overscroll-behavior: contain;
          padding-right: 2px;
        }
        .dta-content-panel::-webkit-scrollbar {
          width: 6px;
        }
        .dta-content-panel::-webkit-scrollbar-track {
          background: transparent;
        }
        .dta-content-panel::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 4px;
        }
        .dta-content-panel::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
        .dta-btn-violet {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 32px;
          padding: 0 14px;
          font-size: 12.5px;
          font-weight: 600;
          background: #2563eb;
          color: #ffffff;
          border: none;
          border-radius: 8px;
          cursor: pointer;
          box-shadow: 0 1px 3px rgba(37, 99, 235, 0.25);
          transition: all 0.15s ease;
        }
        .dta-btn-violet:hover {
          background: #1d4ed8;
          box-shadow: 0 2px 6px rgba(37, 99, 235, 0.3);
        }
        .dta-status-btn {
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          height: 30px;
          padding: 0 10px;
          border-radius: 8px;
          border: 1px solid transparent;
          background: transparent;
          font-family: inherit;
          font-size: 12px;
          font-weight: 500;
          color: #475569;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .dta-status-btn:hover {
          background: #f8fafc;
          color: #0f172a;
        }
        .dta-status-btn.is-active {
          background: #f1f5f9;
          border-color: #e2e8f0;
          color: #0f172a;
          font-weight: 600;
        }
        .dta-input-field {
          width: 100%;
          height: 30px;
          padding: 0 10px;
          border-radius: 8px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #0f172a;
          font-family: inherit;
          font-size: 12px;
          outline: none;
          box-sizing: border-box;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .dta-input-field:focus {
          border-color: #2563eb;
          background: #ffffff;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.14);
        }
        .dta-table {
          width: 100%;
          min-width: 760px;
          border-collapse: separate;
          border-spacing: 0;
        }
        .dta-doctor-cards-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .dta-doctor-card {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
          background: #ffffff;
          border: 1px solid rgba(226, 232, 240, 0.9);
          border-radius: 8px;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
          overflow: hidden !important;
          display: block !important;
        }
        .dta-scroll-hint-bar {
          display: none;
        }
        .dta-table-scroll-container {
          width: 100% !important;
          max-width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
          display: block !important;
          overflow-x: auto !important;
          overflow-y: hidden !important;
          scrollbar-width: thin !important;
          scrollbar-color: #94a3b8 #f1f5f9 !important;
          -webkit-overflow-scrolling: touch !important;
          touch-action: pan-x pan-y !important;
        }
        .dta-table-scroll-container::-webkit-scrollbar {
          height: 8px !important;
          width: 8px !important;
          display: block !important;
        }
        .dta-table-scroll-container::-webkit-scrollbar-track {
          background: #f1f5f9 !important;
          border-radius: 4px !important;
        }
        .dta-table-scroll-container::-webkit-scrollbar-thumb {
          background: #94a3b8 !important;
          border-radius: 4px !important;
        }
        .dta-table-scroll-container::-webkit-scrollbar-thumb:hover {
          background: #64748b !important;
        }
        .dta-doctor-card-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          padding: 10px 14px;
          background: linear-gradient(180deg, #fafbfc 0%, #f8fafc 100%);
          border-bottom: 1px solid #e2e8f0;
          width: 100%;
          box-sizing: border-box;
        }
        .dta-doctor-info-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex-wrap: wrap;
        }
        .dta-doctor-stats-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          flex-shrink: 0;
        }
        .dta-table-row {
          transition: background-color 0.12s ease;
        }
        .dta-table-row:hover td {
          background-color: #f8fafc;
        }
        .dta-table-row:hover td.dta-actions-cell {
          background-color: #f8fafc !important;
        }
        .dta-action-icon-btn {
          width: 28px;
          height: 28px;
          border-radius: 6px;
          border: none !important;
          background: transparent !important;
          box-shadow: none !important;
          color: #64748b;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .dta-action-icon-btn:hover,
        .dta-action-icon-btn:focus-visible {
          background: #f1f5f9 !important;
          border: none !important;
          color: #0f172a;
        }
        .dta-action-icon-btn.is-danger:hover {
          background: #fef2f2;
          border-color: #fecaca;
          color: #dc2626;
        }
        .dta-filters-mobile-toggle {
          display: none;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          color: #2563eb;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          border-radius: 6px;
          padding: 3px 8px;
          cursor: pointer;
        }
        .dta-status-filters-group {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        @media (min-width: 961px) {
          .dta-filters-mobile-toggle {
            display: none !important;
          }
          .dta-filters-content-collapsible {
            display: contents !important;
          }
        }
        @media (max-width: 960px) {
          .dta-layout {
            flex-direction: column !important;
            overflow: visible !important;
            max-height: none !important;
            height: auto !important;
            flex: 0 0 auto !important;
            gap: 10px !important;
          }
          .dta-filters-panel {
            width: 100% !important;
            flex: 0 0 auto !important;
            min-width: 0 !important;
            max-width: none !important;
            height: auto !important;
          }
          .dta-filters-card {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
            gap: 12px;
            align-items: flex-start;
            max-height: none !important;
            overflow: visible !important;
            height: auto !important;
          }
          .dta-filters-card:not(:has(.dta-filters-content-collapsible.is-open)) {
            gap: 0 !important;
            padding-top: 10px !important;
            padding-bottom: 10px !important;
          }
          .dta-filters-card:not(:has(.dta-filters-content-collapsible.is-open)) .dta-filters-header {
            border-bottom: none !important;
            padding-bottom: 0 !important;
          }
          .dta-filters-header {
            grid-column: 1 / -1;
          }
          .dta-filters-footer {
            grid-column: 1 / -1;
          }
          .dta-filters-card.is-collapsed {
            padding: 8px 12px !important;
            gap: 0 !important;
          }
          .dta-filters-mobile-toggle {
            display: inline-flex !important;
          }
          .dta-filters-content-collapsible {
            display: none !important;
          }
          .dta-filters-content-collapsible.is-open {
            display: contents !important;
          }
          .dta-status-filters-group {
            display: grid !important;
            grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)) !important;
            gap: 6px !important;
          }
          .dta-status-btn {
            height: 28px !important;
            padding: 0 8px !important;
            border: 1px solid #e2e8f0 !important;
            background: #ffffff !important;
            border-radius: 6px !important;
          }
          .dta-content-panel {
            flex: 0 0 auto !important;
            max-height: none !important;
            overflow-x: hidden !important;
            overflow-y: visible !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
            height: auto !important;
            gap: 8px !important;
          }
          .dta-doctor-cards-list {
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
          }
          .dta-doctor-card {
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
            display: block !important;
          }
          .dta-scroll-hint-bar {
            display: flex !important;
          }
          .dta-table-scroll-container {
            max-height: none !important;
            overflow-y: hidden !important;
            overflow-x: auto !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            display: block !important;
            box-sizing: border-box !important;
            -webkit-overflow-scrolling: touch !important;
            touch-action: pan-x pan-y !important;
          }
          .dta-doctor-card-header {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 8px !important;
          }
          .dta-doctor-info-wrap {
            width: 100% !important;
          }
          .dta-doctor-stats-wrap {
            width: 100% !important;
            justify-content: space-between !important;
            align-items: center !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            gap: 6px !important;
          }
        }
        @media (max-width: 640px) {
          .dta-page-container {
            padding: 4px 8px 12px 8px !important;
            gap: 6px !important;
          }
          .dta-layout {
            gap: 6px !important;
          }
          .dta-filters-card {
            padding: 8px 10px !important;
            gap: 6px !important;
          }
          .dta-filters-card.is-collapsed {
            padding: 6px 10px !important;
            gap: 0 !important;
          }
          .dta-header-row {
            padding: 2px 0 !important;
            gap: 6px !important;
          }
          .dta-header-row > div:first-child {
            width: 100% !important;
          }
          .dta-header-row > div:last-child {
            width: 100% !important;
            justify-content: flex-start !important;
            flex-wrap: wrap !important;
            gap: 6px !important;
          }
          .dta-banner {
            padding: 6px 10px !important;
            gap: 4px !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: space-between !important;
          }
          .dta-banner-date {
            display: none !important;
          }
          .dta-status-filters-group {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 4px !important;
          }
          .dta-status-btn {
            font-size: 11px !important;
            height: 26px !important;
            padding: 0 6px !important;
          }
          .dta-doctor-cards-list {
            gap: 8px !important;
          }
          .dta-doctor-card-header {
            padding: 8px 10px !important;
            gap: 6px !important;
          }
          .dta-doctor-card-header > div:first-child {
            width: 100% !important;
          }
          .dta-doctor-stats-wrap {
            width: 100% !important;
            justify-content: space-between !important;
            align-items: center !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            gap: 6px !important;
          }
          .dta-doctor-stats {
            flex-wrap: wrap !important;
            gap: 3px !important;
          }
          .dta-book-doctor-btn {
            height: 26px !important;
            padding: 0 8px !important;
            font-size: 11px !important;
          }
        }
        @media (max-width: 480px) {
          .dta-header-row h1 {
            font-size: 15px !important;
          }
          .dta-header-icon {
            width: 28px !important;
            height: 28px !important;
          }
          .dta-header-icon svg {
            width: 15px !important;
            height: 15px !important;
          }
          .dta-doctor-avatar {
            width: 30px !important;
            height: 30px !important;
            font-size: 12px !important;
          }
          .dta-doctor-name {
            font-size: 13px !important;
          }
        }
      `}</style>

      {/* Top Header Bar (Compact & Sleek) */}
      <div
        className="dta-header-row"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          padding: '4px 2px 2px 2px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            className="dta-header-icon"
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: '#f1f5f9',
              color: '#0f172a',
              border: '1px solid #e2e8f0',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Stethoscope size={17} style={{ color: '#475569' }} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--ui-text, #0f172a)' }}>
              Doctors Today Appointments
            </h1>
            <p style={{ margin: '1px 0 0', fontSize: 12, color: 'var(--ui-muted, #64748b)' }} className="hidden sm:block">
              Daily doctor-wise consultation schedules, patient queues, and appointment statuses.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="ui-btn ui-btn-subtle"
            onClick={() => void fetchDoctorSchedules(selectedDate, selectedDoctorId)}
            disabled={loading}
            title="Refresh schedules"
            style={{ display: 'flex', alignItems: 'center', gap: 5, height: 32, padding: '0 10px', fontSize: 12 }}
          >
            <RefreshCw size={13} className={loading ? 'is-spinning' : ''} />
            <span>Refresh</span>
          </button>

          <ViewModeSwitcher
            viewMode={appointmentsViewMode}
            onViewModeChange={setAppointmentsViewMode}
          />

          {isApptCreatable && (
            <button
              type="button"
              className="dta-btn-violet"
              onClick={() => handleOpenBooking()}
              aria-label="Schedule Appointment"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Schedule Appointment</span>
              <span className="sm:hidden">Schedule</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Layout (Compact 260px Filters, Flexible Queue) */}
      <div className="dta-layout">
        {/* Left Column: 260px Scrollable Filters Panel */}
        <aside className="dta-filters-panel">
          <div className={`dta-filters-card ${!isMobileFilterOpen ? 'is-collapsed' : ''}`}>
            {/* Filter Header */}
            <div
              className="dta-filters-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: isMobileFilterOpen ? '1px solid #f1f5f9' : 'none',
                paddingBottom: isMobileFilterOpen ? 8 : 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    background: '#f1f5f9',
                    color: '#64748b',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Filter size={12} />
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>Filters</span>
                {isFiltered && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: '#0f172a',
                      background: '#f1f5f9',
                      padding: '1px 5px',
                      borderRadius: 10,
                    }}
                  >
                    Active
                  </span>
                )}
                {!isMobileFilterOpen && (
                  <span
                    className="sm:hidden"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: '#2563eb',
                      background: '#eff6ff',
                      padding: '1px 6px',
                      borderRadius: 6,
                    }}
                  >
                    {isToday ? 'Today' : selectedDate}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="dta-filters-mobile-toggle"
                  onClick={() => setIsMobileFilterOpen((prev) => !prev)}
                  aria-expanded={isMobileFilterOpen}
                  aria-label="Toggle filter controls"
                >
                  <span>{isMobileFilterOpen ? 'Hide' : 'Show'}</span>
                  {isMobileFilterOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                {isFiltered && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#64748b',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      padding: '2px 6px',
                      borderRadius: 4,
                    }}
                    title="Reset all filters"
                  >
                    <RotateCcw size={10} />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            <div className={`dta-filters-content-collapsible ${isMobileFilterOpen ? 'is-open' : ''}`}>
            {/* Date Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>
                  <CalendarDays size={13} style={{ color: '#64748b' }} />
                  <span>Date</span>
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#475569',
                    }}
                  >
                    {formatDisplayDate(selectedDate)}
                  </span>
                  {isToday && (
                    <span
                      style={{
                        fontSize: 9.5,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: '#15803d',
                        background: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        padding: '1px 5px',
                        borderRadius: 4,
                      }}
                    >
                      Today
                    </span>
                  )}
                </div>
              </div>

              {/* Date Navigation & Picker Bar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setSelectedDate((prev) => shiftDate(prev, -1))}
                  title="Previous Day"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 6,
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    color: '#475569',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  style={{
                    height: 28,
                    padding: '0 8px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    border: isToday ? '1px solid #cbd5e1' : '1px solid #e2e8f0',
                    background: isToday ? '#f1f5f9' : '#ffffff',
                    color: isToday ? '#0f172a' : '#475569',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    flexShrink: 0,
                  }}
                >
                  <Calendar size={11} />
                  <span>Today</span>
                </button>
                <input
                  id="doctor-today-date-input"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                    }
                  }}
                  className="dta-input-field"
                  style={{ height: 28, fontSize: 11.5, paddingLeft: 6, flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate((prev) => shiftDate(prev, 1))}
                  title="Next Day"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 6,
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    color: '#475569',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>

            {/* Search Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>
                Search
              </span>
              <div style={{ position: 'relative', width: '100%' }}>
                <Search
                  size={13}
                  style={{
                    position: 'absolute',
                    left: 9,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
                  }}
                />
                <input
                  id="doctor-today-search-input"
                  type="text"
                  placeholder="Patient, doctor, token..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="dta-input-field"
                  style={{
                    height: 28,
                    paddingLeft: 28,
                    paddingRight: searchQuery ? 24 : 8,
                    fontSize: 11.5,
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{
                      position: 'absolute',
                      right: 6,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      border: 'none',
                      background: 'none',
                      color: '#94a3b8',
                      cursor: 'pointer',
                      padding: 2,
                      display: 'flex',
                    }}
                    title="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Doctor Filter Dropdown (not for doctors: they only get their own schedule) */}
            {!isDoctorUser && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <label
                htmlFor="doctor-filter-select"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: '#64748b',
                }}
              >
                Doctor:
              </label>
              <SearchableSelect
                id="doctor-filter-select"
                size="sm"
                value={selectedDoctorId}
                onChange={(val) => setSelectedDoctorId(val)}
                searchable={true}
                placeholder={`All Doctors (${scheduleData?.doctors.length || 0})`}
                searchPlaceholder="Search doctor or specialty..."
                options={[
                  {
                    value: 'all',
                    label: `All Doctors (${scheduleData?.doctors.length || 0})`,
                  },
                  ...(scheduleData?.doctors || []).map((doc) => ({
                    value: doc.id,
                    label: doc.name,
                    sublabel: doc.specialization,
                    badge: `${doc.stats.total} appts`,
                    badgeTone: doc.stats.total > 0 ? ('blue' as const) : ('neutral' as const),
                  })),
                ]}
              />
            </div>
            )}

            {/* Status Filter (Styled like Sidebar Nav Items) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>
                Appointment Status
              </span>
              <div className="dta-status-filters-group">
                {[
                  { key: 'all', label: 'All Statuses', count: metrics.totalAppointments, dot: '#64748b' },
                  { key: 'scheduled', label: 'Scheduled / Active', count: metrics.scheduled, dot: '#6366f1' },
                  { key: 'completed', label: 'Completed', count: metrics.completed, dot: '#10b981' },
                  { key: 'cancelled', label: 'Cancelled', count: metrics.cancelled, dot: '#ef4444' },
                ].map((item) => {
                  const isSelected = statusFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setStatusFilter(item.key)}
                      className={`dta-status-btn ${isSelected ? 'is-active' : ''}`}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: item.dot,
                            flexShrink: 0,
                          }}
                        />
                        <span>{item.label}</span>
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 5px',
                          borderRadius: 6,
                          background: isSelected ? '#0f172a' : '#f1f5f9',
                          color: isSelected ? '#ffffff' : '#64748b',
                        }}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Toggle: Only show doctors with appointments */}
            <div className="dta-filters-footer" style={{ borderTop: '1px solid #f1f5f9', paddingTop: 8 }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 11.5,
                  fontWeight: 500,
                  color: '#334155',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                <input
                  type="checkbox"
                  checked={onlyWithAppointments}
                  onChange={(e) => setOnlyWithAppointments(e.target.checked)}
                  style={{ cursor: 'pointer', accentColor: '#2563eb', width: 14, height: 14 }}
                />
                <span>Only show doctors with appointments</span>
              </label>
            </div>
            </div>
          </div>
        </aside>

        {/* Right Column: Rest of Space (65% width) - Doctor Queue & Appointments Table */}
        <main className="dta-content-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Content Header Banner */}
          <div
            className="dta-banner"
            style={{
              background: '#ffffff',
              border: '1px solid rgba(226, 232, 240, 0.9)',
              borderRadius: 8,
              padding: '8px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                Doctors with Appointments
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: '#334155',
                  background: '#f1f5f9',
                  border: '1px solid #e2e8f0',
                  padding: '2px 8px',
                  borderRadius: 10,
                }}
              >
                {displayedDoctors.length} {displayedDoctors.length === 1 ? 'Doctor' : 'Doctors'}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: '#15803d',
                  background: '#dcfce7',
                  border: '1px solid #bbf7d0',
                  padding: '2px 8px',
                  borderRadius: 10,
                }}
              >
                {displayedDoctors.reduce((acc, d) => acc + d.filteredAppointments.length, 0)} Appointments
              </span>
            </div>

            <span className="dta-banner-date hidden sm:inline" style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>
              Consultations for {formatDisplayDate(selectedDate)}
            </span>
          </div>

          {/* Main List Area */}
          {loading ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid rgba(226, 232, 240, 0.9)',
                borderRadius: 8,
                padding: '40px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
              }}
            >
              <Loader2 size={24} className="is-spinning" style={{ color: '#2563eb' }} />
              <div style={{ fontSize: 13.5, fontWeight: 600, color: '#1e293b' }}>
                Loading doctor appointment schedules...
              </div>
              <div style={{ fontSize: 11.5, color: '#64748b' }}>
                Fetching registered doctors and appointments for {formatDisplayDate(selectedDate)}
              </div>
            </div>
          ) : error ? (
            <div
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 8,
                padding: '24px 20px',
                textAlign: 'center',
                color: '#b91c1c',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14 }}>Failed to load schedules</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>{error}</div>
              <button
                type="button"
                className="dta-btn-violet"
                onClick={() => void fetchDoctorSchedules(selectedDate, selectedDoctorId)}
                style={{ marginTop: 10 }}
              >
                Try Again
              </button>
            </div>
          ) : displayedDoctors.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid rgba(226, 232, 240, 0.9)',
                borderRadius: 8,
                padding: '44px 20px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: '50%',
                  background: '#f1f5f9',
                  color: '#64748b',
                  border: '1px solid #e2e8f0',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Stethoscope size={20} />
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a' }}>
                No Doctors with Appointments
              </div>
              <div style={{ fontSize: 12, color: '#64748b', maxWidth: 380 }}>
                {searchQuery || statusFilter !== 'all'
                  ? `No doctor appointments matched your search or status filter for ${formatDisplayDate(selectedDate)}.`
                  : `No doctors have appointments scheduled on ${formatDisplayDate(selectedDate)}.`}
              </div>
              {isFiltered ? (
                <button
                  type="button"
                  className="ui-btn ui-btn-subtle"
                  onClick={handleResetFilters}
                  style={{ marginTop: 6, fontSize: 12 }}
                >
                  Reset Filters
                </button>
              ) : (
                <button
                  type="button"
                  className="dta-btn-violet"
                  onClick={() => handleOpenBooking()}
                  style={{ marginTop: 6 }}
                >
                  <Plus size={14} />
                  <span>Schedule Appointment</span>
                </button>
              )}
            </div>
          ) : (
            <div className="dta-doctor-cards-list" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {displayedDoctors.map((doc) => {
                const hasAppointments = doc.filteredAppointments.length > 0;

                return (
                  <div
                    key={doc.id}
                    className="dta-doctor-card"
                    style={{
                      background: '#ffffff',
                      border: '1px solid rgba(226, 232, 240, 0.9)',
                      borderRadius: 8,
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
                      overflow: 'hidden',
                      width: '100%',
                      maxWidth: '100%',
                      minWidth: 0,
                      boxSizing: 'border-box',
                    }}
                  >
                    {/* Doctor Header Banner (Refined & Modern) */}
                    <div
                      className="dta-doctor-card-header"
                      style={{
                        padding: '10px 14px',
                        background: 'linear-gradient(180deg, #fafbfc 0%, #f8fafc 100%)',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                        width: '100%',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div className="dta-doctor-info-wrap" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexWrap: 'wrap' }}>
                        <div
                          className="dta-doctor-avatar"
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: '50%',
                            background: '#f1f5f9',
                            color: '#0f172a',
                            border: '1px solid #e2e8f0',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: 13,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {doc.name.replace(/^Dr\.?\s*/i, '').slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="dta-doctor-name" style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                              {doc.name}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 500,
                                padding: '1px 6px',
                                borderRadius: 5,
                                background: '#f8fafc',
                                color: '#475569',
                                border: '1px solid #e2e8f0',
                              }}
                            >
                              {doc.specialization}
                            </span>
                            {(doc.branchName || doc.hospitalName) && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  fontSize: 11,
                                  color: '#64748b',
                                }}
                              >
                                <MapPin size={11} />
                                <span>{doc.branchName || doc.hospitalName}</span>
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                            {doc.phone && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#64748b' }}>
                                <Phone size={10} />
                                <span>{doc.phone}</span>
                              </span>
                            )}
                            {doc.email && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#64748b' }}>
                                <Mail size={10} />
                                <span>{doc.email}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Doctor Stats & Booking Action */}
                      <div className="dta-doctor-stats-wrap" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
                        <div className="dta-doctor-stats" style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: 5,
                              background: '#f1f5f9',
                              color: '#475569',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {doc.stats.total} total
                          </span>
                          {doc.stats.scheduled > 0 && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 5,
                                background: '#f1f5f9',
                                color: '#334155',
                                border: '1px solid #e2e8f0',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {doc.stats.scheduled} scheduled
                            </span>
                          )}
                          {doc.stats.completed > 0 && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 5,
                                background: '#f0fdf4',
                                color: '#15803d',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {doc.stats.completed} done
                            </span>
                          )}
                          {doc.stats.cancelled > 0 && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 5,
                                background: '#fee2e2',
                                color: '#dc2626',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {doc.stats.cancelled} cancelled
                            </span>
                          )}
                        </div>

                        {isApptCreatable && (
                          <button
                            type="button"
                            className="dta-book-doctor-btn"
                            onClick={() => handleOpenBooking(doc.id)}
                            style={{
                              height: 26,
                              padding: '0 8px',
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 600,
                              border: '1px solid #e2e8f0',
                              background: '#ffffff',
                              color: '#0f172a',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              transition: 'all 0.15s ease',
                              whiteSpace: 'nowrap',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = '#f8fafc';
                              e.currentTarget.style.borderColor = '#cbd5e1';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = '#ffffff';
                              e.currentTarget.style.borderColor = '#e2e8f0';
                            }}
                          >
                            <Plus size={11} />
                            <span>Book For Doctor</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Doctor's Appointments Table or Card View */}
                    {hasAppointments ? (
                      appointmentsViewMode === 'cards' ? (
                        <div className="p-2 sm:p-4 bg-slate-50/50 border-t border-slate-200">
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
                            {doc.filteredAppointments.map((appt) => {
                              return (
                                <div
                                  key={appt.id}
                                  className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 flex flex-col justify-between hover:border-slate-300 transition-all gap-3"
                                >
                                  {/* Header: Time, Token, Status */}
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                        Token #{appt.tokenNumber}
                                      </span>
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                                        <Clock size={12} className="text-slate-400" />
                                        {appt.time}
                                      </span>
                                    </div>
                                    <Badge tone={getStatusBadgeTone(appt.status)}>
                                      <span className="capitalize text-[11px]">
                                        {appt.status.replace('_', ' ')}
                                      </span>
                                    </Badge>
                                  </div>

                                  {/* Patient Details */}
                                  <div>
                                    <div className="font-semibold text-slate-900 text-sm">
                                      {appt.patientName}
                                    </div>
                                    <div className="flex items-center gap-2.5 text-[11px] text-slate-500 mt-1 flex-wrap">
                                      {appt.patientPhone && (
                                        <div className="flex items-center gap-1">
                                          <Phone size={11} className="text-slate-400" />
                                          <span>{appt.patientPhone}</span>
                                        </div>
                                      )}
                                      {appt.patientEmail && (
                                        <div className="flex items-center gap-1">
                                          <Mail size={11} className="text-slate-400" />
                                          <span className="truncate max-w-[140px]">
                                            {appt.patientEmail}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Purpose & Notes */}
                                  <div className="text-xs text-slate-600 bg-slate-50/70 rounded-lg p-2 border border-slate-100">
                                    <div className="font-medium text-slate-700">
                                      {appt.purpose || 'General Consultation'}
                                    </div>
                                    {appt.patientNote && (
                                      <div className="text-[11px] text-slate-500 italic mt-0.5">
                                        Note: {appt.patientNote}
                                      </div>
                                    )}
                                    {appt.cancellationReason && (
                                      <div className="text-[11px] text-red-600 font-medium mt-0.5">
                                        Cancelled: {appt.cancellationReason}
                                      </div>
                                    )}
                                    {appt.rescheduleReason && (
                                      <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                                        Rescheduled: {appt.rescheduleReason}
                                      </div>
                                    )}
                                  </div>

                                  {/* Footer: Prescription & Actions */}
                                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                                    <div>
                                      {isRxCreatable && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleOpenCreatePrescription(appt, doc);
                                          }}
                                          title="Create Prescription"
                                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 rounded-lg border border-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                                        >
                                          <FileText size={12} className="text-slate-500" />
                                          <span>Prescription</span>
                                        </button>
                                      )}
                                    </div>

                                    <Dropdown
                                      menu={{ items: getTodayActionMenuItems(appt, doc) }}
                                      trigger={['click']}
                                      placement="bottomRight"
                                    >
                                      <button
                                        type="button"
                                        className="dta-action-icon-btn"
                                        title="Actions"
                                        aria-label="Actions"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <MoreVertical size={14} />
                                      </button>
                                    </Dropdown>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                      <>
                      {/* Horizontal Scroll Hint on narrower screens */}
                      <div
                        className="dta-scroll-hint-bar"
                        style={{
                          padding: '4px 12px',
                          background: '#f8fafc',
                          borderBottom: '1px solid #f1f5f9',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          gap: 4,
                          fontSize: 10.5,
                          fontWeight: 500,
                          color: '#64748b',
                        }}
                      >
                        <span>Scroll horizontally to view Status &amp; Actions &rarr;</span>
                      </div>
                      <div
                        className="dta-table-scroll-container"
                        style={{
                          overflowX: 'auto',
                          overflowY: 'hidden',
                          width: '100%',
                          maxWidth: '100%',
                          minWidth: 0,
                          display: 'block',
                          boxSizing: 'border-box',
                        }}
                      >
                        <table
                          className="dta-table"
                          style={{
                            width: '100%',
                            minWidth: 780,
                            borderCollapse: 'separate',
                            borderSpacing: 0,
                            fontSize: 12.5,
                            textAlign: 'left',
                          }}
                        >
                          <thead style={{ position: 'sticky', top: 0, zIndex: 20 }}>
                            <tr style={{ background: '#f8fafc', color: '#64748b', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              <th style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', width: 125, position: 'sticky', top: 0, background: '#f8fafc', zIndex: 20, whiteSpace: 'nowrap' }}>Time & Token</th>
                              <th style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', minWidth: 160, position: 'sticky', top: 0, background: '#f8fafc', zIndex: 20, whiteSpace: 'nowrap' }}>Patient</th>
                              <th style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', width: 125, position: 'sticky', top: 0, background: '#f8fafc', zIndex: 20, whiteSpace: 'nowrap' }}>Contact</th>
                              <th style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', minWidth: 140, position: 'sticky', top: 0, background: '#f8fafc', zIndex: 20, whiteSpace: 'nowrap' }}>Purpose / Remarks</th>
                              <th style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', width: 110, position: 'sticky', top: 0, background: '#f8fafc', zIndex: 20, whiteSpace: 'nowrap' }}>Status</th>
                              <th style={{ padding: '8px 12px', borderBottom: '1px solid #e2e8f0', textAlign: 'right', width: 130, position: 'sticky', top: 0, right: 0, background: '#f8fafc', zIndex: 30, boxShadow: '-4px 0 6px -2px rgba(0,0,0,0.06)', whiteSpace: 'nowrap' }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {doc.filteredAppointments.map((appt) => {
                              return (
                                <tr
                                  key={appt.id}
                                  className="dta-table-row"
                                  style={{
                                    borderBottom: '1px solid #f1f5f9',
                                  }}
                                >
                                  {/* Time & Token */}
                                  <td style={{ padding: '9px 12px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 600,
                                          color: '#334155',
                                          background: '#f1f5f9',
                                          border: '1px solid #e2e8f0',
                                          padding: '1px 6px',
                                          borderRadius: 4,
                                          flexShrink: 0,
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {appt.tokenNumber}
                                      </span>
                                      <div
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 3.5,
                                          fontSize: 12,
                                          fontWeight: 600,
                                          color: '#1e293b',
                                          whiteSpace: 'nowrap',
                                          flexShrink: 0,
                                        }}
                                      >
                                        <Clock size={12} style={{ color: '#64748b', flexShrink: 0 }} />
                                        <span style={{ whiteSpace: 'nowrap' }}>{appt.time}</span>
                                      </div>
                                    </div>
                                  </td>

                                  {/* Patient */}
                                  <td style={{ padding: '9px 12px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}>
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 8,
                                        cursor: 'pointer',
                                      }}
                                      onClick={() => handleOpenDetails(appt, doc)}
                                    >
                                      <div
                                        style={{
                                          width: 28,
                                          height: 28,
                                          borderRadius: '50%',
                                          background: '#f1f5f9',
                                          color: '#334155',
                                          border: '1px solid #e2e8f0',
                                          display: 'grid',
                                          placeItems: 'center',
                                          fontSize: 11,
                                          fontWeight: 600,
                                          flexShrink: 0,
                                        }}
                                      >
                                        {appt.patientName.slice(0, 2).toUpperCase()}
                                      </div>
                                      <div
                                        style={{
                                          fontWeight: 600,
                                          color: '#0f172a',
                                          fontSize: 12.5,
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {appt.patientName}
                                      </div>
                                    </div>
                                  </td>

                                  {/* Contact */}
                                  <td style={{ padding: '9px 12px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                    {appt.patientPhone ? (
                                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#475569', whiteSpace: 'nowrap' }}>
                                        <Phone size={11} style={{ color: '#94a3b8', flexShrink: 0 }} />
                                        <span>{appt.patientPhone}</span>
                                      </div>
                                    ) : (
                                      <span style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic', whiteSpace: 'nowrap' }}>No phone info</span>
                                    )}
                                  </td>

                                  {/* Purpose / Remarks */}
                                  <td style={{ padding: '9px 12px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}>
                                    <div
                                      style={{
                                        fontWeight: 500,
                                        color: '#1e293b',
                                        fontSize: 12,
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        maxWidth: 220,
                                      }}
                                      title={appt.purpose}
                                    >
                                      {appt.purpose}
                                    </div>
                                    {appt.patientNote && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: '#64748b',
                                          marginTop: 1,
                                          whiteSpace: 'nowrap',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          maxWidth: 220,
                                        }}
                                        title={appt.patientNote}
                                      >
                                        {appt.patientNote}
                                      </div>
                                    )}
                                    {appt.cancellationReason && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: '#dc2626',
                                          marginTop: 1,
                                          whiteSpace: 'nowrap',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          maxWidth: 220,
                                        }}
                                        title={`Cancelled: ${appt.cancellationReason}`}
                                      >
                                        Cancelled: {appt.cancellationReason}
                                      </div>
                                    )}
                                    {appt.rescheduleReason && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: '#b45309',
                                          marginTop: 1,
                                          whiteSpace: 'nowrap',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          maxWidth: 220,
                                        }}
                                        title={`Rescheduled: ${appt.rescheduleReason}`}
                                      >
                                        Rescheduled: {appt.rescheduleReason}
                                      </div>
                                    )}
                                  </td>

                                  {/* Status */}
                                  <td style={{ padding: '9px 12px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                    <Badge tone={getStatusBadgeTone(appt.status)}>
                                      <span style={{ textTransform: 'capitalize', fontSize: 11, whiteSpace: 'nowrap' }}>
                                        {appt.status.replace('_', ' ')}
                                      </span>
                                    </Badge>
                                  </td>

                                  {/* Actions */}
                                  <td
                                    className="dta-actions-cell"
                                    style={{
                                      padding: '9px 12px',
                                      borderBottom: '1px solid #f1f5f9',
                                      verticalAlign: 'middle',
                                      textAlign: 'right',
                                      position: 'sticky',
                                      right: 0,
                                      background: '#ffffff',
                                      zIndex: 10,
                                      boxShadow: '-4px 0 6px -2px rgba(0,0,0,0.06)',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, whiteSpace: 'nowrap' }}>
                                      {isRxCreatable && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleOpenCreatePrescription(appt, doc);
                                          }}
                                          title="Create Prescription"
                                          style={{
                                            padding: '3px 8px',
                                            fontSize: 11.5,
                                            fontWeight: 600,
                                            borderRadius: 6,
                                            border: '1px solid #e2e8f0',
                                            background: '#f8fafc',
                                            color: '#0f172a',
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 4,
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          <FileText size={12} style={{ color: '#64748b' }} />
                                          <span>Prescription</span>
                                        </button>
                                      )}
                                      <Dropdown
                                        menu={{ items: getTodayActionMenuItems(appt, doc) }}
                                        trigger={['click']}
                                        placement="bottomRight"
                                      >
                                        <button
                                          type="button"
                                          className="dta-action-icon-btn"
                                          title="Actions"
                                          aria-label="Actions"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <MoreVertical size={14} />
                                        </button>
                                      </Dropdown>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      </>
                      )
                    ) : (
                      <div
                        style={{
                          padding: '16px',
                          textAlign: 'center',
                          background: '#ffffff',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <div style={{ fontSize: 12, color: '#64748b' }}>
                          No appointments scheduled for {doc.name} on {formatDisplayDate(selectedDate)}.
                        </div>
                        {isApptCreatable && (
                          <button
                            type="button"
                            onClick={() => handleOpenBooking(doc.id)}
                            style={{
                              height: 26,
                              padding: '0 10px',
                              fontSize: 11.5,
                              fontWeight: 600,
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              background: '#ffffff',
                              color: '#0f172a',
                              cursor: 'pointer',
                            }}
                          >
                            + Schedule an Appointment
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Schedule Appointment Modal */}
      <ScheduleAppointmentModal
        isOpen={isScheduleModalOpen}
        preselectedDoctorId={preselectedDoctorId}
        onClose={() => {
          setIsScheduleModalOpen(false);
          setPreselectedDoctorId(undefined);
        }}
        onSuccess={() => {
          void fetchDoctorSchedules(selectedDate, selectedDoctorId);
        }}
      />

      {/* Reschedule Modal */}
      <RescheduleAppointmentModal
        isOpen={Boolean(reschedulingAppointment)}
        appointment={reschedulingAppointment}
        onClose={() => setReschedulingAppointment(null)}
        onSuccess={() => {
          void fetchDoctorSchedules(selectedDate, selectedDoctorId);
          if (viewingAppointment && reschedulingAppointment && viewingAppointment.id === reschedulingAppointment.id) {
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
          void fetchDoctorSchedules(selectedDate, selectedDoctorId);
          if (viewingAppointment && cancellingAppointment && viewingAppointment.id === cancellingAppointment.id) {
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
            void fetchDoctorSchedules(selectedDate, selectedDoctorId);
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
    </div>
  );
}
