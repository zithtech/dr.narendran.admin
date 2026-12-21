import { App } from 'antd';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  HeartPulse,
  MapPin,
  Pill,
  RefreshCw,
  Search,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  type PatientAppointmentItem,
  type PatientPortalProfile,
  patientPortalApi,
} from '../../api/patientPortalApi';
import type { Doctor } from '../../components/DoctorModal';
import { DoctorQualificationView } from '../../components/DoctorQualificationBadge';
import PatientAppointmentDetailDrawer from '../../components/patient/PatientAppointmentDetailDrawer';
import PatientRescheduleDrawer from '../../components/patient/PatientRescheduleDrawer';
import {
  CommonTable,
  type CommonTableColumn,
  StatusPill,
} from '../../components/ui/CommonTable';
import { Alert, Badge, type BadgeTone, StatusDot } from '../../components/ui/primitives';
import { type Prescription, prescriptionsApi } from '../../features/prescriptions/api/prescriptionsApi';
import ViewPrescriptionModal from '../../features/prescriptions/components/ViewPrescriptionModal';
import { titleCase } from '../../lib/format';
import { getDoctorDefaultAvatar, resolveImageUrl } from '../../utils/doctorAvatar';
import { getErrorMessage } from '../../utils/errors';
import { useMediaToken } from '../../hooks/useMediaToken';

const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: 'blue',
  confirmed: 'green',
  rescheduled: 'amber',
  completed: 'neutral',
  cancelled: 'red',
  no_show: 'red',
};

function getPrescriptionTone(status: string): 'green' | 'blue' | 'red' | 'gray' {
  const s = (status || '').toLowerCase();
  if (s === 'active') return 'green';
  if (s === 'completed') return 'blue';
  if (s === 'cancelled') return 'red';
  return 'gray';
}

export default function PatientDashboardPage() {
  // Re-render with each new media token, so the image URLs built here carry it.
  useMediaToken();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [profile, setProfile] = useState<PatientPortalProfile | null>(null);
  const [upcomingAppointments, setUpcomingAppointments] = useState<PatientAppointmentItem[]>([]);
  const [historyAppointments, setHistoryAppointments] = useState<PatientAppointmentItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  const [apptTab, setApptTab] = useState<'upcoming' | 'completed' | 'cancelled' | 'all'>('upcoming');
  const [apptSearch, setApptSearch] = useState('');

  const [rescheduleTarget, setRescheduleTarget] = useState<PatientAppointmentItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<PatientAppointmentItem | null>(null);
  const [viewingPrescription, setViewingPrescription] = useState<Prescription | null>(null);
  const [loadingPrescriptionId, setLoadingPrescriptionId] = useState<string | null>(null);
  /** The photo URL that failed, by doctor: the same photo with a new media token is tried again. */
  const [failedDoctorImgs, setFailedDoctorImgs] = useState<Record<string, string>>({});

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [meRes, upRes, histRes, rxRes, docRes] = await Promise.allSettled([
        patientPortalApi.getMe(),
        patientPortalApi.getMyAppointments('upcoming'),
        patientPortalApi.getMyAppointments('history'),
        patientPortalApi.getMyPrescriptions(),
        patientPortalApi.getDoctors(),
      ]);

      if (meRes.status === 'fulfilled') setProfile(meRes.value);
      if (upRes.status === 'fulfilled') setUpcomingAppointments(upRes.value);
      if (histRes.status === 'fulfilled') setHistoryAppointments(histRes.value);
      if (rxRes.status === 'fulfilled') setPrescriptions(rxRes.value);
      if (docRes.status === 'fulfilled') setDoctors(docRes.value);

      if (
        upRes.status === 'rejected' &&
        histRes.status === 'rejected' &&
        rxRes.status === 'rejected' &&
        docRes.status === 'rejected'
      ) {
        setError('Unable to load your Patient Dashboard. Please refresh to try again.');
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const patientDisplayName = useMemo(() => {
    return (
      profile?.name ||
      localStorage.getItem('adminUsername') ||
      localStorage.getItem('adminEmail') ||
      'Patient'
    );
  }, [profile?.name]);

  const allAppointments = useMemo(() => {
    const map = new Map<string, PatientAppointmentItem>();
    for (const a of upcomingAppointments) map.set(a.id, a);
    for (const a of historyAppointments) {
      if (!map.has(a.id)) map.set(a.id, a);
    }
    return Array.from(map.values());
  }, [upcomingAppointments, historyAppointments]);

  const statusCounts = useMemo(() => {
    const activeUpcoming = upcomingAppointments.filter((a) =>
      ['scheduled', 'confirmed', 'rescheduled'].includes((a.status || '').toLowerCase()),
    );
    const rescheduled = activeUpcoming.filter(
      (a) => (a.status || '').toLowerCase() === 'rescheduled',
    );
    const completed = allAppointments.filter(
      (a) => (a.status || '').toLowerCase() === 'completed',
    );
    const cancelled = allAppointments.filter((a) =>
      ['cancelled', 'no_show'].includes((a.status || '').toLowerCase()),
    );
    return {
      upcoming: activeUpcoming.length,
      rescheduled: rescheduled.length,
      completed: completed.length,
      cancelled: cancelled.length,
    };
  }, [upcomingAppointments, allAppointments]);

  const nextUpcomingAppointment = useMemo(() => {
    const active = upcomingAppointments
      .filter((a) => ['scheduled', 'confirmed', 'rescheduled'].includes(a.status))
      .slice()
      .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
    return active[0] ?? null;
  }, [upcomingAppointments]);

  const nextFollowUp = useMemo(() => {
    const withFollowUp = prescriptions
      .filter((rx) => Boolean(rx.follow_up_date) && (rx.status || '').toLowerCase() === 'active')
      .slice()
      .sort((a, b) =>
        String(a.follow_up_date || '').localeCompare(String(b.follow_up_date || '')),
      );
    return withFollowUp[0] ?? null;
  }, [prescriptions]);

  const activePrescriptionsCount = useMemo(
    () => prescriptions.filter((p) => (p.status || '').toLowerCase() === 'active').length,
    [prescriptions],
  );

  const filteredAppointments = useMemo(() => {
    let base: PatientAppointmentItem[] = upcomingAppointments;
    if (apptTab === 'completed') {
      base = allAppointments.filter((a) => a.status === 'completed');
    } else if (apptTab === 'cancelled') {
      base = allAppointments.filter((a) => ['cancelled', 'no_show'].includes(a.status));
    } else if (apptTab === 'all') {
      base = allAppointments;
    }

    const q = apptSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((a) => {
      const docName = a.doctor?.fullName || a.doctorName || '';
      const spec = a.doctor?.specialty || a.doctorSpecialty || '';
      return [docName, spec, a.tokenNumber, a.purpose, a.clinicName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [apptTab, apptSearch, upcomingAppointments, allAppointments]);

  const handleOpenLinkedPrescription = useCallback(
    async (appointment: PatientAppointmentItem) => {
      if (!appointment.prescriptionId) return;
      setLoadingPrescriptionId(appointment.id);
      try {
        const rx = await patientPortalApi.getMyPrescriptionById(appointment.prescriptionId);
        setViewingPrescription(rx);
      } catch (err: unknown) {
        void message.error(getErrorMessage(err, 'Unable to load prescription details.'));
      } finally {
        setLoadingPrescriptionId(null);
      }
    },
    [message],
  );

  const handleDownloadPdf = useCallback(
    async (rxId: string) => {
      const hideLoading = message.loading('Downloading prescription PDF...', 0);
      try {
        await prescriptionsApi.downloadPdf(rxId);
      } catch (err: unknown) {
        void message.error(getErrorMessage(err, 'Failed to download prescription PDF.'));
      } finally {
        hideLoading();
      }
    },
    [message],
  );

  const appointmentColumns: CommonTableColumn<PatientAppointmentItem>[] = useMemo(
    () => [
      {
        id: 'token',
        header: 'Token',
        width: 90,
        cell: (a) => <Badge tone="blue">{a.tokenNumber}</Badge>,
      },
      {
        id: 'doctor',
        header: 'Doctor',
        cell: (a) => (
          <div>
            <div className="font-semibold text-slate-900">
              {a.doctor?.fullName || a.doctorName || 'Doctor'}
            </div>
            {(a.doctor?.specialty || a.doctorSpecialty) && (
              <div className="ui-cell-sub">{a.doctor?.specialty || a.doctorSpecialty}</div>
            )}
          </div>
        ),
      },
      {
        id: 'datetime',
        header: 'Date & Time',
        cell: (a) => (
          <div>
            <div className="font-medium text-slate-800">{a.date}</div>
            <div className="ui-cell-sub inline-flex items-center gap-1">
              <Clock size={11} />
              <span>{a.time}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'purpose',
        header: 'Purpose',
        cell: (a) => (
          <div>
            <div className="text-slate-700 max-w-[180px] truncate" title={a.purpose}>
              {a.purpose}
            </div>
            {(a.clinicName || a.branchName) && (
              <div className="ui-cell-sub">
                {[a.clinicName, a.branchName].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        width: 115,
        cell: (a) => (
          <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>
            {titleCase(a.status.replace('_', ' '))}
          </Badge>
        ),
      },
    ],
    [],
  );

  return (
    <div className="ui-page ui-dashboard-page no-scrollbar space-y-3 pb-8">
      {/* Executive Welcome Header matching HMS DashboardOverviewPage */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 py-0.5 px-0.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <HeartPulse size={18} strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-snug">
                Welcome back, <span className="text-blue-700 font-extrabold">{patientDisplayName}</span>
              </h1>
              {profile?.patientCode && (
                <Badge tone="blue" mono>
                  {profile.patientCode}
                </Badge>
              )}
              <span className="inline-flex items-center px-2 py-0.2 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                Patient Portal
              </span>
            </div>
            <p className="text-[11.5px] text-slate-500 mt-0.5 font-normal">
              Manage your consultations, track appointment status, view prescriptions, and book available doctors.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
          <button
            type="button"
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
            onClick={() => void loadDashboard()}
            disabled={loading}
            aria-label="Refresh Dashboard"
            title="Refresh Dashboard"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => void navigate('/patient/prescriptions')}
            className="ui-btn text-xs"
          >
            <FileText size={13} />
            <span>My Prescriptions</span>
          </button>
          <button
            type="button"
            onClick={() => void navigate('/patient/doctors')}
            className="ui-btn ui-btn-primary text-xs"
          >
            <CalendarPlus size={13} />
            <span>Book Appointment</span>
          </button>
        </div>
      </header>

      {error && <Alert>{error}</Alert>}

      {/* KPI Stat Grid reusing HMS ui-dash-stat-card styling */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div
          className="ui-dash-stat-card border-l-4 border-l-blue-500"
          onClick={() => void navigate('/patient/appointments')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') void navigate('/patient/appointments');
          }}
        >
          <div className="ui-dash-stat-top">
            <div className="ui-dash-stat-label-wrap">
              <CalendarClock size={17} strokeWidth={2} className="text-blue-600" />
              <span className="ui-dash-stat-title">Upcoming Visits</span>
            </div>
            <ArrowRight size={14} className="text-slate-400" />
          </div>
          <div className="ui-dash-stat-mid">
            <span className="ui-dash-stat-value">
              {loading ? '…' : statusCounts.upcoming}
            </span>
            <span className="ui-dash-stat-badge is-blue">
              <span>{statusCounts.rescheduled > 0 ? `${statusCounts.rescheduled} Rescheduled` : 'Active'}</span>
            </span>
          </div>
          <div className="ui-dash-stat-sub">
            {nextUpcomingAppointment
              ? `Next: ${nextUpcomingAppointment.date} at ${nextUpcomingAppointment.time}`
              : 'No upcoming consultations scheduled'}
          </div>
        </div>

        <div
          className="ui-dash-stat-card border-l-4 border-l-emerald-500"
          onClick={() => void navigate('/patient/appointments')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') void navigate('/patient/appointments');
          }}
        >
          <div className="ui-dash-stat-top">
            <div className="ui-dash-stat-label-wrap">
              <CheckCircle2 size={17} strokeWidth={2} className="text-emerald-600" />
              <span className="ui-dash-stat-title">Completed Visits</span>
            </div>
            <ArrowRight size={14} className="text-slate-400" />
          </div>
          <div className="ui-dash-stat-mid">
            <span className="ui-dash-stat-value text-emerald-700">
              {loading ? '…' : statusCounts.completed}
            </span>
            <span className="ui-dash-stat-badge is-green">
              <span>History</span>
            </span>
          </div>
          <div className="ui-dash-stat-sub">
            {statusCounts.cancelled > 0
              ? `${statusCounts.cancelled} cancelled consultation(s)`
              : 'Past consultations completed'}
          </div>
        </div>

        <div
          className="ui-dash-stat-card border-l-4 border-l-indigo-500"
          onClick={() => void navigate('/patient/prescriptions')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') void navigate('/patient/prescriptions');
          }}
        >
          <div className="ui-dash-stat-top">
            <div className="ui-dash-stat-label-wrap">
              <FileText size={17} strokeWidth={2} className="text-indigo-600" />
              <span className="ui-dash-stat-title">Prescriptions</span>
            </div>
            <ArrowRight size={14} className="text-slate-400" />
          </div>
          <div className="ui-dash-stat-mid">
            <span className="ui-dash-stat-value">
              {loading ? '…' : prescriptions.length}
            </span>
            <span className="ui-dash-stat-badge is-blue bg-indigo-50 text-indigo-700 border-indigo-200">
              <span>{activePrescriptionsCount} Active</span>
            </span>
          </div>
          <div className="ui-dash-stat-sub">
            {nextFollowUp?.follow_up_date
              ? `Follow-up due: ${nextFollowUp.follow_up_date}`
              : 'Official digital prescriptions & PDFs'}
          </div>
        </div>

        <div
          className="ui-dash-stat-card border-l-4 border-l-teal-500"
          onClick={() => void navigate('/patient/doctors')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') void navigate('/patient/doctors');
          }}
        >
          <div className="ui-dash-stat-top">
            <div className="ui-dash-stat-label-wrap">
              <Stethoscope size={17} strokeWidth={2} className="text-teal-600" />
              <span className="ui-dash-stat-title">Available Doctors</span>
            </div>
            <ArrowRight size={14} className="text-slate-400" />
          </div>
          <div className="ui-dash-stat-mid">
            <span className="ui-dash-stat-value text-teal-700">
              {loading ? '…' : doctors.length}
            </span>
            <span className="ui-dash-stat-badge is-green bg-teal-50 text-teal-700 border-teal-200">
              <span>Book Now</span>
            </span>
          </div>
          <div className="ui-dash-stat-sub">
            Active specialists available for consultation
          </div>
        </div>
      </div>

      {/* Main Two-Column HMS Dashboard Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Left Column (8 cols): Appointments + Recent Prescriptions */}
        <div className="lg:col-span-8 space-y-3">
          {/* Card 1: Appointments & Live Status */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center border border-blue-100 shrink-0">
                  <CalendarDays size={15} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 m-0">
                    Your Appointments &amp; Status
                  </h2>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">
                    Track upcoming visits, reschedule available slots, or inspect completed consultations.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void navigate('/patient/appointments')}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
              >
                <span>View All Appointments</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {/* Status Tabs & Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                {[
                  { id: 'upcoming', label: 'Upcoming', count: statusCounts.upcoming },
                  { id: 'completed', label: 'Completed', count: statusCounts.completed },
                  { id: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled },
                  { id: 'all', label: 'All', count: allAppointments.length },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setApptTab(t.id as typeof apptTab)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap ${apptTab === t.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] ${apptTab === t.id
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600'
                        }`}
                    >
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-52 shrink-0">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search doctor, token..."
                  value={apptSearch}
                  onChange={(e) => setApptSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 bg-slate-50/50"
                />
              </div>
            </div>

            <div className="mt-3 [&>div]:border-slate-200/80 [&>div]:shadow-none">
              <CommonTable<PatientAppointmentItem>
                columns={appointmentColumns}
                data={filteredAppointments.slice(0, 5)}
                loading={loading}
                onRowClick={(a) => setDetailTarget(a)}
                rowActions={(a) => {
                  const canReschedule = ['scheduled', 'confirmed', 'rescheduled'].includes(
                    (a.status || '').toLowerCase(),
                  );
                  return (
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      {a.prescriptionId && (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          disabled={loadingPrescriptionId === a.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleOpenLinkedPrescription(a);
                          }}
                        >
                          <FileText size={12} />
                          <span>{loadingPrescriptionId === a.id ? '...' : 'Rx'}</span>
                        </button>
                      )}
                      {canReschedule && (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50 text-[11px] font-semibold transition-colors cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRescheduleTarget(a);
                          }}
                        >
                          <CalendarClock size={12} />
                          <span>Reschedule</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailTarget(a);
                        }}
                        title="Visit Details"
                        aria-label="Visit Details"
                      >
                        <Eye size={13} />
                      </button>
                    </div>
                  );
                }}
                emptyState={
                  <div className="py-8 text-center space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      No appointments found in this view
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Choose an active doctor to book your next consultation.
                    </div>
                    <button
                      type="button"
                      onClick={() => void navigate('/patient/doctors')}
                      className="ui-btn ui-btn-primary text-xs"
                    >
                      <CalendarPlus size={13} /> Book Appointment
                    </button>
                  </div>
                }
              />
            </div>
          </div>

          {/* Card 2: Recent Prescriptions */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center border border-indigo-100 shrink-0">
                  <FileText size={15} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 m-0">Recent Prescriptions</h2>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">
                    View issued prescriptions in the official clinic letterhead and download PDFs.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void navigate('/patient/prescriptions')}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
              >
                <span>All Prescriptions</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {prescriptions.length === 0 ? (
              <div className="py-8 text-center space-y-1">
                <FileText size={28} className="mx-auto text-slate-300" />
                <div className="text-xs font-semibold text-slate-600">No prescriptions yet</div>
                <div className="text-[11px] text-slate-400">
                  Prescriptions issued after your consultations will appear here automatically.
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 mt-1">
                {prescriptions.slice(0, 4).map((rx) => {
                  const medCount = rx.medicines?.length || rx.medicines_count || 0;
                  const labCount = rx.lab_tests?.length || rx.lab_tests_count || 0;
                  return (
                    <div
                      key={rx.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/60 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setViewingPrescription(rx)}
                            className="font-mono text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            #{rx.prescription_number || rx.id.slice(0, 8).toUpperCase()}
                          </button>
                          <span className="text-[11px] text-slate-500">{rx.prescription_date}</span>
                          <StatusPill
                            label={titleCase(rx.status)}
                            tone={getPrescriptionTone(rx.status)}
                          />
                        </div>
                        <div className="text-xs font-semibold text-slate-900">
                          {rx.doctor?.name || 'Dr. Narendran'}{' '}
                          {(rx.doctor?.specialization || rx.doctor?.specialty) && (
                            <span className="font-normal text-slate-500">
                              · {rx.doctor?.specialization || rx.doctor?.specialty}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-600">
                          <span className="truncate max-w-[300px]">
                            {rx.diagnosis || rx.additional_notes || 'General Consultation'}
                          </span>
                          <Badge tone="blue">
                            <span className="inline-flex items-center gap-1">
                              <Pill size={10} />
                              {medCount} {medCount === 1 ? 'medicine' : 'medicines'}
                            </span>
                          </Badge>
                          {labCount > 0 && (
                            <Badge tone="neutral">
                              {labCount} {labCount === 1 ? 'lab test' : 'lab tests'}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setViewingPrescription(rx)}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-medium transition-colors cursor-pointer"
                        >
                          <Eye size={12} />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadPdf(rx.id)}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Download size={12} />
                          <span>PDF</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (4 cols): Next Visit Spotlight + Available Doctors Quick Access + Care Summary */}
        <div className="lg:col-span-4 space-y-3">
          {/* Card 1: Next Consultation & Appointment Status Breakdown */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shrink-0">
                  <CalendarCheck size={15} />
                </div>
                <h2 className="text-sm font-bold text-slate-900 m-0">Next Consultation</h2>
              </div>
              {nextUpcomingAppointment && (
                <Badge tone={STATUS_TONE[nextUpcomingAppointment.status] ?? 'blue'}>
                  {titleCase(nextUpcomingAppointment.status.replace('_', ' '))}
                </Badge>
              )}
            </div>

            {nextUpcomingAppointment ? (
              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      {nextUpcomingAppointment.doctor?.fullName ||
                        nextUpcomingAppointment.doctorName}
                    </div>
                    {(nextUpcomingAppointment.doctor?.specialty ||
                      nextUpcomingAppointment.doctorSpecialty) && (
                        <div className="text-[11px] text-slate-600">
                          {nextUpcomingAppointment.doctor?.specialty ||
                            nextUpcomingAppointment.doctorSpecialty}
                        </div>
                      )}
                  </div>
                  <Badge tone="blue">{nextUpcomingAppointment.tokenNumber}</Badge>
                </div>

                <div className="space-y-1 text-slate-700">
                  <div className="flex items-center gap-1.5">
                    <Clock size={12} className="text-blue-600 shrink-0" />
                    <span className="font-semibold">
                      {nextUpcomingAppointment.date} at {nextUpcomingAppointment.time}
                    </span>
                  </div>
                  {(nextUpcomingAppointment.clinicName || nextUpcomingAppointment.branchName) && (
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <MapPin size={12} className="text-slate-400 shrink-0" />
                      <span>
                        {[
                          nextUpcomingAppointment.clinicName,
                          nextUpcomingAppointment.branchName,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                  <div className="text-slate-600">
                    Purpose: <span className="font-medium text-slate-800">{nextUpcomingAppointment.purpose}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRescheduleTarget(nextUpcomingAppointment)}
                    className="ui-btn ui-btn-primary text-xs flex-1 justify-center"
                  >
                    <CalendarClock size={12} />
                    <span>Reschedule</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTarget(nextUpcomingAppointment)}
                    className="ui-btn text-xs flex-1 justify-center"
                  >
                    <Eye size={12} />
                    <span>Details</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-center space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  No upcoming appointments
                </div>
                <div className="text-[11px] text-slate-500">
                  Select an active doctor below to book an appointment slot.
                </div>
                <button
                  type="button"
                  onClick={() => void navigate('/patient/doctors')}
                  className="ui-btn ui-btn-primary text-xs"
                >
                  <CalendarPlus size={12} />
                  <span>Book Consultation</span>
                </button>
              </div>
            )}

            {/* Compact Appointment Status Overview */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                <div className="text-[10.5px] text-slate-500">Upcoming</div>
                <div className="font-bold text-blue-700 text-sm">{statusCounts.upcoming}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                <div className="text-[10.5px] text-slate-500">Rescheduled</div>
                <div className="font-bold text-amber-700 text-sm">{statusCounts.rescheduled}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                <div className="text-[10.5px] text-slate-500">Completed</div>
                <div className="font-bold text-emerald-700 text-sm">{statusCounts.completed}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                <div className="text-[10.5px] text-slate-500">Cancelled</div>
                <div className="font-bold text-rose-700 text-sm">{statusCounts.cancelled}</div>
              </div>
            </div>
          </div>

          {/* Card 2: Quick Access — Available Doctors & Instant Slot Booking */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center border border-teal-100 shrink-0">
                  <Stethoscope size={15} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 m-0">Available Doctors</h2>
                  <p className="text-[11px] text-slate-500">Quick access to book a slot</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void navigate('/patient/doctors')}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>All</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {doctors.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No active doctors available right now.
              </div>
            ) : (
              <div className="space-y-2.5">
                {doctors.slice(0, 4).map((doc) => {
                  const rawImg = resolveImageUrl(doc.profile_image_url);
                  const imgSrc =
                    rawImg && failedDoctorImgs[doc.id] !== rawImg
                      ? rawImg
                      : getDoctorDefaultAvatar(doc);

                  return (
                    <div
                      key={doc.id}
                      className="p-2.5 rounded-xl border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/20 transition-colors flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <img
                          src={imgSrc}
                          alt={doc.name}
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0 bg-slate-50"
                          onError={() => {
                            if (rawImg && imgSrc === rawImg) {
                              setFailedDoctorImgs((prev) => ({ ...prev, [doc.id]: rawImg }));
                            }
                          }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-xs text-slate-900 truncate">
                            {doc.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {doc.specialization || (doc as any).specialty || 'Specialist'}
                          </div>
                          {(doc.qualification || (doc as any).degrees) && (
                            <div className="mt-1">
                              <DoctorQualificationView
                                qualification={doc.qualification || (doc as any).degrees}
                              />
                            </div>
                          )}
                          <div className="flex items-center gap-2 mt-1 text-[10.5px] text-slate-500">
                            <StatusDot active={true} label="Available" />
                            {(doc.hospital_name || (doc as any).clinic) && (
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <Building2 size={10} />
                                {doc.hospital_name || (doc as any).clinic}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void navigate(`/patient/doctors/${doc.id}`)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        <CalendarPlus size={11} />
                        <span>Book</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card 3: Follow-up & Patient Identity Summary */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-2.5 text-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center border border-slate-200 shrink-0">
                <UserCheck size={14} />
              </div>
              <h2 className="text-sm font-bold text-slate-900 m-0">Care &amp; Follow-up Summary</h2>
            </div>

            <div className="space-y-1.5 text-slate-600">
              {profile?.patientCode && (
                <div className="flex justify-between gap-2">
                  <span>Patient ID</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {profile.patientCode}
                  </span>
                </div>
              )}
              {profile?.phone && (
                <div className="flex justify-between gap-2">
                  <span>Registered Phone</span>
                  <span className="font-medium text-slate-800">{profile.phone}</span>
                </div>
              )}
              {profile?.email && (
                <div className="flex justify-between gap-2">
                  <span>Registered Email</span>
                  <span className="font-medium text-slate-800 truncate">{profile.email}</span>
                </div>
              )}
              {nextFollowUp?.follow_up_date && (
                <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                  <div className="font-semibold">Upcoming Follow-Up Recommended</div>
                  <div>
                    Date: <strong>{nextFollowUp.follow_up_date}</strong> ({nextFollowUp.doctor?.name})
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingPrescription(nextFollowUp)}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Review Prescription #{nextFollowUp.prescription_number || nextFollowUp.id.slice(0, 8).toUpperCase()}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reused Drawers & Modals */}
      <PatientRescheduleDrawer
        appointment={rescheduleTarget}
        open={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        onSuccess={() => {
          setRescheduleTarget(null);
          void loadDashboard();
        }}
      />

      <PatientAppointmentDetailDrawer
        appointment={detailTarget}
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        onReschedule={(appt) => setRescheduleTarget(appt)}
        onViewPrescription={(appt) => void handleOpenLinkedPrescription(appt)}
      />

      <ViewPrescriptionModal
        prescription={viewingPrescription}
        open={Boolean(viewingPrescription)}
        onClose={() => setViewingPrescription(null)}
      />
    </div>
  );
}
