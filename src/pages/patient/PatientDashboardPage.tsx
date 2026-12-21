import { App } from 'antd';
import {
  ArrowRight,
  BedDouble,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CalendarX,
  CheckCircle2,
  Clock,
  DoorOpen,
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
  type PatientAdmission,
  type PatientAppointmentItem,
  patientPortalApi,
  type PatientPortalProfile,
} from '../../api/patientPortalApi';
import type { Doctor } from '../../components/DoctorModal';
import { DoctorQualificationView } from '../../components/DoctorQualificationBadge';
import PatientAppointmentDetailDrawer from '../../components/patient/PatientAppointmentDetailDrawer';
import PatientRescheduleDrawer from '../../components/patient/PatientRescheduleDrawer';
import { CommonTable, type CommonTableColumn, StatusPill } from '../../components/ui/CommonTable';
import { WorkspaceHeader } from '../../components/ui/DataViewWorkspace';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { Alert, Badge, type BadgeTone, StatusDot } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import {
  type Prescription,
  prescriptionsApi,
} from '../../features/prescriptions/api/prescriptionsApi';
import ViewPrescriptionModal from '../../features/prescriptions/components/ViewPrescriptionModal';
import { useMediaToken } from '../../hooks/useMediaToken';
import { timeAgo, titleCase } from '../../lib/format';
import { getDoctorDefaultAvatar, resolveImageUrl } from '../../utils/doctorAvatar';
import { getErrorMessage } from '../../utils/errors';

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

/** Whole days since admission, for an admitted patient; null while waiting for a bed. */
function admissionDays(a: PatientAdmission): number | null {
  if (a.status === 'Requested') return null;
  const start = new Date(a.admitted_at ?? a.admission_date).getTime();
  return Math.max(0, Math.floor((Date.now() - start) / 86_400_000));
}

const admissionPlace = (a: PatientAdmission) =>
  [a.ward_name, a.bed && `Bed ${a.bed}`].filter(Boolean).join(' · ') || 'Bed not allocated yet';

/** Statuses of a patient who is in a hospital bed: admitted, or admitted with discharge planned. */
const IN_HOSPITAL: PatientAdmission['status'][] = ['Active', 'DischargeRequested'];

/** The requests behind the dashboard's figures. Each can fail on its own. */
const SOURCES = ['upcoming', 'history', 'prescriptions', 'doctors', 'admission'] as const;
type Source = (typeof SOURCES)[number];

const SOURCE_NAME: Record<Source, string> = {
  upcoming: 'Your upcoming appointments',
  history: 'Your past appointments',
  prescriptions: 'Your prescriptions',
  doctors: 'The available doctors',
  admission: 'Your hospital stay details',
};

type ApptTab = 'upcoming' | 'completed' | 'cancelled' | 'all';

/** The lists each appointments tab needs: the API returns finished visits only in the history. */
const TAB_SOURCES: Record<ApptTab, readonly Source[]> = {
  upcoming: ['upcoming'],
  completed: ['history'],
  cancelled: ['history'],
  all: ['upcoming', 'history'],
};

/** A count as text; one that is not known is a dash, never 0. */
const countText = (value: number | null) => value ?? '—';

const loadedAgo = (at: number | undefined) => (at ? timeAgo(new Date(at).toISOString()) : '');

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

/** The patient's current hospital stay, prominent at the top of the dashboard. */
function CurrentAdmissionCard({
  admission: a,
  stale,
  onView,
}: {
  admission: PatientAdmission;
  /** The last refresh failed, so the stay may have changed since. */
  stale: boolean;
  onView: () => void;
}) {
  const days = admissionDays(a);
  const discharging = a.status === 'DischargeRequested';
  const facts: {
    label: string;
    value: string | null;
    sub?: string | null;
    icon: typeof BedDouble;
  }[] = [
    { label: 'Ward', value: a.ward_name, icon: Building2 },
    { label: 'Room', value: a.room, sub: a.room_type, icon: DoorOpen },
    { label: 'Bed', value: a.bed, sub: a.bed_type, icon: BedDouble },
    {
      label: 'Assigned nurse',
      value: a.assigned_nurse?.name ?? null,
      sub: a.assigned_nurse ? a.assigned_nurse.role : 'Not assigned yet',
      icon: UserCheck,
    },
  ];
  return (
    <section
      aria-label="Current admission"
      className={`overflow-hidden rounded-lg border bg-white shadow-2xs ${
        discharging ? 'border-amber-300' : 'border-teal-300'
      }`}
    >
      <div
        className={`flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between ${
          discharging ? 'bg-amber-50' : 'bg-teal-50'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white ${
              discharging ? 'bg-amber-500' : 'bg-teal-700'
            }`}
          >
            <BedDouble size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-sm font-bold text-slate-900">You are currently admitted</h2>
              <Badge tone={discharging ? 'amber' : 'green'}>{a.status_label}</Badge>
              {stale && <Badge tone="amber">May be out of date</Badge>}
            </div>
            <p className="m-0 mt-0.5 text-[11.5px] text-slate-600">
              <span className="font-mono font-semibold text-slate-800">{a.admission_number}</span>
              {' · '}
              {[a.hospital_name, a.branch_name].filter(Boolean).join(', ')}
              {' · Since '}
              {shortDate(a.admitted_at ?? a.admission_date)}
              {days !== null &&
                ` (${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`})`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onView}
          className="ui-btn ui-btn-primary shrink-0 justify-center text-xs"
        >
          <Eye size={13} aria-hidden="true" />
          <span>View Details</span>
        </button>
      </div>

      <dl className="m-0 grid grid-cols-2 gap-2 p-3 lg:grid-cols-4">
        {facts.map(({ label, value, sub, icon: Icon }) => (
          <div
            key={label}
            className="min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5"
          >
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <Icon size={12} aria-hidden="true" />
              {label}
            </dt>
            <dd className="m-0 mt-0.5 truncate text-sm font-bold text-slate-900">{value ?? '—'}</dd>
            {sub && <dd className="m-0 truncate text-[11px] text-slate-500">{sub}</dd>}
          </div>
        ))}
      </dl>

      {(a.attending_doctor_name ?? discharging) && (
        <div className="flex flex-col gap-1.5 px-3 pb-3 text-xs text-slate-600">
          {a.attending_doctor_name && (
            <div className="flex items-center gap-1.5">
              <Stethoscope size={12} className="text-slate-400" aria-hidden="true" />
              Under the care of{' '}
              <span className="font-medium text-slate-800">{a.attending_doctor_name}</span>
              {a.department && <span className="text-slate-500">· {a.department}</span>}
            </div>
          )}
          {discharging && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900">
              Discharge scheduled
              {a.discharge.planned_date ? ` for ${shortDate(a.discharge.planned_date)}` : ''}.
            </div>
          )}
        </div>
      )}
    </section>
  );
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
  // Error text of each source whose last request failed: its figures are then unknown, not 0.
  const [failures, setFailures] = useState<Partial<Record<Source, string>>>({});
  // When each source last loaded. A refresh that fails keeps what was shown, marked as stale.
  const [loadedAt, setLoadedAt] = useState<Partial<Record<Source, number>>>({});
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [admission, setAdmission] = useState<PatientAdmission | null>(null);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  const [apptTab, setApptTab] = useState<ApptTab>('upcoming');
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
      const [meRes, upRes, histRes, rxRes, docRes, admRes] = await Promise.allSettled([
        patientPortalApi.getMe(),
        patientPortalApi.getMyAppointments('upcoming'),
        patientPortalApi.getMyAppointments('history'),
        patientPortalApi.getMyPrescriptions(),
        patientPortalApi.getDoctors(),
        patientPortalApi.getMyAdmissions(),
      ]);

      if (meRes.status === 'fulfilled') setProfile(meRes.value);
      if (upRes.status === 'fulfilled') setUpcomingAppointments(upRes.value);
      if (histRes.status === 'fulfilled') setHistoryAppointments(histRes.value);
      if (rxRes.status === 'fulfilled') setPrescriptions(rxRes.value);
      if (docRes.status === 'fulfilled') setDoctors(docRes.value);
      if (admRes.status === 'fulfilled') setAdmission(admRes.value?.current ?? null);

      const results: Record<Source, PromiseSettledResult<unknown>> = {
        upcoming: upRes,
        history: histRes,
        prescriptions: rxRes,
        doctors: docRes,
        admission: admRes,
      };
      const finishedAt = Date.now();
      const failed: Partial<Record<Source, string>> = {};
      const loaded: Partial<Record<Source, number>> = {};
      for (const source of SOURCES) {
        const result = results[source];
        if (result.status === 'rejected') {
          failed[source] = getErrorMessage(
            result.reason,
            `${SOURCE_NAME[source]} could not be loaded.`,
          );
        } else {
          loaded[source] = finishedAt;
        }
      }
      setFailures(failed);
      setLoadedAt((before) => ({ ...before, ...loaded }));
      setSyncedAt(finishedAt);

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
    const completed = allAppointments.filter((a) => (a.status || '').toLowerCase() === 'completed');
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
      .sort((a, b) => String(a.follow_up_date || '').localeCompare(String(b.follow_up_date || '')));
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
            <div className="max-w-[180px] truncate text-slate-700" title={a.purpose}>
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

  // A source whose refresh failed while older data is still on screen.
  const isStale = (source: Source) =>
    failures[source] !== undefined && loadedAt[source] !== undefined;
  const upcomingStale = isStale('upcoming');
  const failureWarning = SOURCES.filter((source) => failures[source] !== undefined)
    .map((source) =>
      isStale(source)
        ? `${SOURCE_NAME[source]} could not be refreshed; those shown were loaded ${loadedAgo(loadedAt[source])} and may be out of date.`
        : `${SOURCE_NAME[source]} could not be loaded.`,
    )
    .join(' ');

  /** A figure, or null (unknown) when a source it is counted from failed. */
  const known = (value: number, needs: readonly Source[]) =>
    needs.some((source) => failures[source] !== undefined) ? null : value;
  /** The note under a figure: why it is unknown, else `note`. */
  const noteFor = (source: Source, what: string, note: string) =>
    failures[source] === undefined
      ? note
      : isStale(source)
        ? 'Could not refresh: may be out of date'
        : `Could not load ${what}`;
  const counts = {
    upcoming: known(statusCounts.upcoming, TAB_SOURCES.upcoming),
    rescheduled: known(statusCounts.rescheduled, TAB_SOURCES.upcoming),
    completed: known(statusCounts.completed, TAB_SOURCES.completed),
    cancelled: known(statusCounts.cancelled, TAB_SOURCES.cancelled),
    all: known(allAppointments.length, TAB_SOURCES.all),
  };
  /** Why the open appointments tab may be missing rows; empty when everything it needs loaded. */
  const tabFailure = TAB_SOURCES[apptTab]
    .map((source) => failures[source])
    .filter(Boolean)
    .join(' ');

  const stats: StatItem[] = [
    {
      id: 'upcoming',
      label: 'Upcoming visits',
      value: counts.upcoming,
      note: noteFor(
        'upcoming',
        'upcoming visits',
        nextUpcomingAppointment
          ? `Next: ${nextUpcomingAppointment.date} at ${nextUpcomingAppointment.time}`
          : 'No upcoming consultations',
      ),
      icon: CalendarClock,
      onSelect: () => {
        void navigate('/patient/appointments');
      },
    },
    {
      id: 'completed',
      label: 'Completed visits',
      value: counts.completed,
      note: noteFor(
        'history',
        'past visits',
        statusCounts.cancelled > 0
          ? `${statusCounts.cancelled} cancelled or missed`
          : 'Past consultations completed',
      ),
      icon: CheckCircle2,
      onSelect: () => {
        void navigate('/patient/appointments');
      },
    },
    {
      id: 'cancelled',
      label: 'Cancelled or missed',
      value: counts.cancelled,
      note: noteFor('history', 'past visits', 'Visits that did not happen'),
      icon: CalendarX,
      tone: 'attention',
      onSelect: () => {
        void navigate('/patient/appointments');
      },
    },
    {
      id: 'prescriptions',
      label: 'Prescriptions',
      value: known(prescriptions.length, ['prescriptions']),
      note: noteFor(
        'prescriptions',
        'prescriptions',
        nextFollowUp?.follow_up_date
          ? `Follow-up due: ${nextFollowUp.follow_up_date}`
          : `${activePrescriptionsCount} active`,
      ),
      icon: FileText,
      tone: nextFollowUp?.follow_up_date ? 'attention' : 'accent',
      onSelect: () => {
        void navigate('/patient/prescriptions');
      },
    },
    {
      id: 'admission',
      label: 'Hospital stay',
      value: admission && failures.admission === undefined ? admissionDays(admission) : null,
      note: noteFor(
        'admission',
        'your hospital stay',
        admission ? `${admission.status_label} · ${admissionPlace(admission)}` : 'Not admitted now',
      ),
      icon: BedDouble,
      tone: admission?.status === 'DischargeRequested' ? 'attention' : 'accent',
      onSelect: () => {
        void navigate('/patient/admission');
      },
    },
    {
      id: 'doctors',
      label: 'Available doctors',
      value: known(doctors.length, ['doctors']),
      note: noteFor('doctors', 'doctors', 'Open for booking'),
      icon: Stethoscope,
      onSelect: () => {
        void navigate('/patient/doctors');
      },
    },
  ];

  return (
    <div className="ui-page ui-page--workspace ui-theme-teal flex h-full min-h-0 flex-col">
      <WorkspaceHeader
        title={patientDisplayName}
        subtitle="Your consultations, appointment status, prescriptions and hospital stay."
        icon={HeartPulse}
        tag={profile?.patientCode ?? undefined}
        count={null}
        syncedLabel=""
        actions={
          <>
            <button
              type="button"
              className={headerButtonClass.icon}
              onClick={() => {
                void loadDashboard();
              }}
              disabled={loading}
              aria-label="Refresh Dashboard"
              title="Refresh Dashboard"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={() => {
                void navigate('/patient/prescriptions');
              }}
            >
              <FileText size={13} aria-hidden="true" />
              <span className="hidden sm:inline">My Prescriptions</span>
            </button>
          </>
        }
        primaryAction={
          <button
            type="button"
            className={headerButtonClass.primary}
            onClick={() => {
              void navigate('/patient/doctors');
            }}
          >
            <CalendarPlus size={13} aria-hidden="true" />
            <span>Book Appointment</span>
          </button>
        }
      />

      <StatStrip label="Your summary" items={stats} loading={syncedAt === null} />

      {error && <Alert>{error}</Alert>}
      {!error && failureWarning && (
        <Alert>
          <span className="flex flex-wrap items-center gap-2">
            {failureWarning}
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              disabled={loading}
              onClick={() => {
                void loadDashboard();
              }}
            >
              <RefreshCw size={13} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
              Retry
            </button>
          </span>
        </Alert>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-2.5 pb-8">
        {/* Shown only while the patient is in hospital, above everything else. */}
        {admission && IN_HOSPITAL.includes(admission.status) && (
          <CurrentAdmissionCard
            admission={admission}
            stale={isStale('admission')}
            onView={() => {
              void navigate('/patient/admission');
            }}
          />
        )}

        {/* Main Two-Column HMS Dashboard Layout */}
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
          {/* Left Column (8 cols): Appointments + Recent Prescriptions */}
          <div className="space-y-3 lg:col-span-8">
            {/* Card 1: Appointments & Live Status */}
            <div className="rounded-lg border border-slate-200/90 bg-white p-3 shadow-2xs">
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                    <CalendarDays size={15} />
                  </div>
                  <div>
                    <h2 className="m-0 text-sm font-bold text-slate-900">
                      Your Appointments &amp; Status
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-slate-500">
                      Track upcoming visits, reschedule available slots, or inspect completed
                      consultations.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void navigate('/patient/appointments');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 self-start text-xs font-semibold text-blue-700 hover:text-blue-800 sm:self-auto"
                >
                  <span>View All Appointments</span>
                  <ArrowRight size={12} />
                </button>
              </div>

              {/* Status Tabs & Search */}
              <div className="flex flex-col justify-between gap-2.5 pt-3 sm:flex-row sm:items-center">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                  {(
                    [
                      { id: 'upcoming', label: 'Upcoming' },
                      { id: 'completed', label: 'Completed' },
                      { id: 'cancelled', label: 'Cancelled' },
                      { id: 'all', label: 'All' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setApptTab(t.id)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-all ${
                        apptTab === t.id
                          ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span>{t.label}</span>
                      <span
                        className={`py-0.2 rounded-full px-1.5 text-[10px] ${
                          apptTab === t.id
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {countText(counts[t.id])}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="relative w-full shrink-0 sm:w-52">
                  <Search size={13} className="absolute top-2.5 left-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search doctor, token..."
                    value={apptSearch}
                    onChange={(e) => setApptSearch(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/50 pr-3 pl-8 text-xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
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
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {a.prescriptionId && (
                          <button
                            type="button"
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60"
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
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-blue-200 px-2 text-[11px] font-semibold text-blue-600 transition-colors hover:bg-blue-50"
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
                          className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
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
                    tabFailure ? (
                      <Alert>{tabFailure}</Alert>
                    ) : (
                      <div className="space-y-2 py-8 text-center">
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
                    )
                  }
                />
              </div>
            </div>

            {/* Card 2: Recent Prescriptions */}
            <div className="rounded-lg border border-slate-200/90 bg-white p-3 shadow-2xs">
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-indigo-700">
                    <FileText size={15} />
                  </div>
                  <div>
                    <h2 className="m-0 text-sm font-bold text-slate-900">Recent Prescriptions</h2>
                    <p className="mt-0.5 text-[11.5px] text-slate-500">
                      View issued prescriptions in the official clinic letterhead and download PDFs.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void navigate('/patient/prescriptions')}
                  className="inline-flex cursor-pointer items-center gap-1 self-start text-xs font-semibold text-blue-700 hover:text-blue-800 sm:self-auto"
                >
                  <span>All Prescriptions</span>
                  <ArrowRight size={12} />
                </button>
              </div>

              {prescriptions.length === 0 && failures.prescriptions ? (
                <div className="pt-3">
                  <Alert>{failures.prescriptions}</Alert>
                </div>
              ) : prescriptions.length === 0 ? (
                <div className="space-y-1 py-8 text-center">
                  <FileText size={28} className="mx-auto text-slate-300" />
                  <div className="text-xs font-semibold text-slate-600">No prescriptions yet</div>
                  <div className="text-[11px] text-slate-400">
                    Prescriptions issued after your consultations will appear here automatically.
                  </div>
                </div>
              ) : (
                <div className="mt-1 divide-y divide-slate-100">
                  {prescriptions.slice(0, 4).map((rx) => {
                    const medCount = rx.medicines?.length || rx.medicines_count || 0;
                    const labCount = rx.lab_tests?.length || rx.lab_tests_count || 0;
                    return (
                      <div
                        key={rx.id}
                        className="flex flex-col justify-between gap-2 rounded-lg px-2 py-3 transition-colors hover:bg-slate-50/60 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setViewingPrescription(rx)}
                              className="cursor-pointer font-mono text-xs font-bold text-blue-600 hover:underline"
                            >
                              #{rx.prescription_number || rx.id.slice(0, 8).toUpperCase()}
                            </button>
                            <span className="text-[11px] text-slate-500">
                              {rx.prescription_date}
                            </span>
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
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                            <span className="max-w-[300px] truncate">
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

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingPrescription(rx)}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                          >
                            <Eye size={12} />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadPdf(rx.id)}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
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
          <div className="space-y-3 lg:col-span-4">
            {/* Card 1: Next Consultation & Appointment Status Breakdown */}
            <div className="space-y-3 rounded-lg border border-slate-200/90 bg-white p-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-700">
                    <CalendarCheck size={15} />
                  </div>
                  <h2 className="m-0 text-sm font-bold text-slate-900">Next Consultation</h2>
                </div>
                {nextUpcomingAppointment && (
                  <span className="flex items-center gap-1.5">
                    {upcomingStale && (
                      <Badge tone="amber">
                        <span title={`Loaded ${loadedAgo(loadedAt.upcoming)}; the refresh failed.`}>
                          May be out of date
                        </span>
                      </Badge>
                    )}
                    <Badge tone={STATUS_TONE[nextUpcomingAppointment.status] ?? 'blue'}>
                      {titleCase(nextUpcomingAppointment.status.replace('_', ' '))}
                    </Badge>
                  </span>
                )}
              </div>

              {nextUpcomingAppointment ? (
                <div className="space-y-2.5 rounded-xl border border-blue-200/80 bg-blue-50/60 p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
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
                      <Clock size={12} className="shrink-0 text-blue-600" />
                      <span className="font-semibold">
                        {nextUpcomingAppointment.date} at {nextUpcomingAppointment.time}
                      </span>
                    </div>
                    {(nextUpcomingAppointment.clinicName || nextUpcomingAppointment.branchName) && (
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <MapPin size={12} className="shrink-0 text-slate-400" />
                        <span>
                          {[nextUpcomingAppointment.clinicName, nextUpcomingAppointment.branchName]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>
                    )}
                    <div className="text-slate-600">
                      Purpose:{' '}
                      <span className="font-medium text-slate-800">
                        {nextUpcomingAppointment.purpose}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setRescheduleTarget(nextUpcomingAppointment)}
                      className="ui-btn ui-btn-primary flex-1 justify-center text-xs"
                    >
                      <CalendarClock size={12} />
                      <span>Reschedule</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTarget(nextUpcomingAppointment)}
                      className="ui-btn flex-1 justify-center text-xs"
                    >
                      <Eye size={12} />
                      <span>Details</span>
                    </button>
                  </div>
                </div>
              ) : failures.upcoming ? (
                <Alert>{failures.upcoming}</Alert>
              ) : (
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50 p-4 text-center">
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
                <div className="rounded-lg border border-slate-200/70 bg-slate-50 p-2 text-xs">
                  <div className="text-[10.5px] text-slate-500">Upcoming</div>
                  <div className="text-sm font-bold text-blue-700">
                    {countText(counts.upcoming)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200/70 bg-slate-50 p-2 text-xs">
                  <div className="text-[10.5px] text-slate-500">Rescheduled</div>
                  <div className="text-sm font-bold text-amber-700">
                    {countText(counts.rescheduled)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200/70 bg-slate-50 p-2 text-xs">
                  <div className="text-[10.5px] text-slate-500">Completed</div>
                  <div className="text-sm font-bold text-emerald-700">
                    {countText(counts.completed)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200/70 bg-slate-50 p-2 text-xs">
                  <div className="text-[10.5px] text-slate-500">Cancelled</div>
                  <div className="text-sm font-bold text-rose-700">
                    {countText(counts.cancelled)}
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Quick Access — Available Doctors & Instant Slot Booking */}
            <div className="space-y-3 rounded-lg border border-slate-200/90 bg-white p-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-teal-100 bg-teal-50 text-teal-700">
                    <Stethoscope size={15} />
                  </div>
                  <div>
                    <h2 className="m-0 text-sm font-bold text-slate-900">Available Doctors</h2>
                    <p className="text-[11px] text-slate-500">Quick access to book a slot</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void navigate('/patient/doctors')}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
                >
                  <span>All</span>
                  <ArrowRight size={12} />
                </button>
              </div>

              {doctors.length === 0 && failures.doctors ? (
                <Alert>{failures.doctors}</Alert>
              ) : doctors.length === 0 ? (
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
                        className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-200/90 p-2.5 transition-colors hover:border-blue-300 hover:bg-blue-50/20"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <img
                            src={imgSrc}
                            alt={doc.name}
                            className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-50 object-cover"
                            onError={() => {
                              if (rawImg && imgSrc === rawImg) {
                                setFailedDoctorImgs((prev) => ({ ...prev, [doc.id]: rawImg }));
                              }
                            }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-slate-900">
                              {doc.name}
                            </div>
                            <div className="truncate text-[11px] text-slate-500">
                              {doc.specialization || (doc as any).specialty || 'Specialist'}
                            </div>
                            {(doc.qualification || (doc as any).degrees) && (
                              <div className="mt-1">
                                <DoctorQualificationView
                                  qualification={doc.qualification || (doc as any).degrees}
                                />
                              </div>
                            )}
                            <div className="mt-1 flex items-center gap-2 text-[10.5px] text-slate-500">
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
                          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700"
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
            <div className="space-y-2.5 rounded-lg border border-slate-200/90 bg-white p-3 text-xs shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700">
                  <UserCheck size={14} />
                </div>
                <h2 className="m-0 text-sm font-bold text-slate-900">
                  Care &amp; Follow-up Summary
                </h2>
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
                    <span className="truncate font-medium text-slate-800">{profile.email}</span>
                  </div>
                )}
                {nextFollowUp?.follow_up_date && (
                  <div className="mt-2 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                    <div className="font-semibold">Upcoming Follow-Up Recommended</div>
                    <div>
                      Date: <strong>{nextFollowUp.follow_up_date}</strong> (
                      {nextFollowUp.doctor?.name})
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewingPrescription(nextFollowUp)}
                      className="cursor-pointer text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Review Prescription #
                      {nextFollowUp.prescription_number ||
                        nextFollowUp.id.slice(0, 8).toUpperCase()}
                    </button>
                  </div>
                )}
              </div>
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
