import { App } from 'antd';
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CalendarX,
  Clock,
  Eye,
  FileText,
  History,
  RefreshCw,
  Star,
  XCircle,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { type PatientAppointmentItem, patientPortalApi } from '../../api/patientPortalApi';
import PatientAppointmentDetailDrawer from '../../components/patient/PatientAppointmentDetailDrawer';
import PatientRescheduleDrawer from '../../components/patient/PatientRescheduleDrawer';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Alert, Badge, type BadgeTone } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import type { Prescription } from '../../features/prescriptions/api/prescriptionsApi';
import ViewPrescriptionModal from '../../features/prescriptions/components/ViewPrescriptionModal';
import RateDoctorDrawer, { type RatedVisit } from '../../features/reviews/components/RateDoctorDrawer';
import { usePortalList } from '../../hooks/usePortalList';
import { monthKey, titleCase } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';

const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: 'blue',
  confirmed: 'green',
  rescheduled: 'amber',
  completed: 'neutral',
  cancelled: 'red',
  no_show: 'red',
};

const ACTIVE_STATUSES = ['scheduled', 'confirmed', 'rescheduled'];

type Tab = 'upcoming' | 'history';

/** Which of the two lists the last load could not get. */
type Failed = Record<Tab, boolean>;
const NONE_FAILED: Failed = { upcoming: false, history: false };

/** An appointment with the list it came from: the API keeps upcoming and past apart. */
type Row = PatientAppointmentItem & { tab: Tab };

const statusText = (status: string) => titleCase(status.replace('_', ' '));
const doctorOf = (a: PatientAppointmentItem) =>
  [a.doctor?.fullName, a.doctorName].find(Boolean) ?? 'Doctor';
const specialtyOf = (a: PatientAppointmentItem) =>
  [a.doctor?.specialty, a.doctorSpecialty].find(Boolean) ?? '';

function dateText(a: PatientAppointmentItem): string {
  return (
    a.date ||
    new Date(a.scheduledStart).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    })
  );
}

function timeText(a: PatientAppointmentItem): string {
  return (
    a.time ||
    new Date(a.scheduledStart).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    })
  );
}

const FACETS: Facet<Row>[] = [
  {
    id: 'status',
    label: 'Statuses',
    allLabel: 'All statuses',
    quick: true,
    value: (a) => a.status,
    optionLabel: statusText,
  },
  { id: 'doctor', label: 'Doctors', allLabel: 'All doctors', value: doctorOf },
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    value: (a) => a.clinicName,
  },
];

/**
 * The figures above the list. They cover every appointment, whatever is filtered.
 *
 * `failed`: the lists that could not be loaded. Figures that need one are shown as unknown
 * (—), not as 0, so a failed request never reads as "no appointments".
 */
function appointmentStats(rows: Row[], failed: Failed): StatItem[] {
  const anyFailed = failed.upcoming || failed.history;
  const unknown = 'Could not be loaded';
  const ifLoaded = (needs: readonly Tab[], value: number) =>
    needs.some((t) => failed[t]) ? null : value;
  const BOTH = ['upcoming', 'history'] as const;
  const upcoming = rows.filter((a) => a.tab === 'upcoming' && ACTIVE_STATUSES.includes(a.status));
  const next = [...upcoming].sort(
    (a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime(),
  )[0];
  const count = (...statuses: string[]) => rows.filter((a) => statuses.includes(a.status)).length;
  const thisMonth = monthKey(new Date().toISOString());
  const inMonth = rows.filter((a) => monthKey(a.scheduledStart) === thisMonth).length;
  return [
    {
      id: 'upcoming',
      label: 'Upcoming visits',
      value: ifLoaded(['upcoming'], upcoming.length),
      note: failed.upcoming
        ? unknown
        : next
          ? `Next: ${dateText(next)} at ${timeText(next)}`
          : 'Nothing booked yet',
      icon: CalendarClock,
    },
    {
      id: 'moved',
      label: 'Moved visits',
      value: ifLoaded(['upcoming'], upcoming.filter((a) => a.status === 'rescheduled').length),
      note: failed.upcoming ? unknown : 'Visits given a new time',
      icon: History,
    },
    {
      id: 'completed',
      label: 'Completed visits',
      value: ifLoaded(['history'], count('completed')),
      note: failed.history ? unknown : 'Consultations you attended',
      icon: CalendarCheck,
    },
    {
      id: 'cancelled',
      label: 'Cancelled or missed',
      value: ifLoaded(BOTH, count('cancelled', 'no_show')),
      note: anyFailed ? unknown : 'Cancelled or not attended',
      icon: CalendarX,
      tone: 'attention',
    },
    {
      id: 'total',
      label: 'All appointments',
      value: ifLoaded(BOTH, rows.length),
      note: anyFailed ? unknown : 'Upcoming and past together',
      icon: CalendarDays,
    },
    {
      id: 'month',
      label: 'This month',
      value: ifLoaded(BOTH, inMonth),
      note: anyFailed ? unknown : 'Visits dated this month',
      icon: CalendarRange,
    },
  ];
}

const actionClass = {
  blue: 'inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60',
  outline:
    'inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50 text-xs font-medium transition-colors cursor-pointer',
  danger:
    'inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium transition-colors cursor-pointer',
  rate: 'inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700 text-xs font-semibold transition-colors cursor-pointer',
  icon: 'p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer',
};

export default function PatientAppointmentsPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [tab, setTab] = useState<Tab>('upcoming');
  // The lists that failed to load: their tabs and figures say so, not 'none'.
  const [failed, setFailed] = useState<Failed>(NONE_FAILED);
  const latestLoad = useRef(0);
  const [cancelTarget, setCancelTarget] = useState<PatientAppointmentItem | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<PatientAppointmentItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<PatientAppointmentItem | null>(null);
  const [viewingPrescription, setViewingPrescription] = useState<Prescription | null>(null);
  const [loadingPrescriptionId, setLoadingPrescriptionId] = useState<string | null>(null);
  const [ratingVisit, setRatingVisit] = useState<RatedVisit | null>(null);

  // Both lists at once, so the figures and the tab counts cover every appointment.
  // One list failing still shows the other, and its own tab shows the error; only both
  // failing is an error for the whole page.
  const loadAppointments = useCallback(async (): Promise<Row[]> => {
    const id = ++latestLoad.current;
    const [up, past] = await Promise.allSettled([
      patientPortalApi.getMyAppointments('upcoming'),
      patientPortalApi.getMyAppointments('history'),
    ]);
    // Only the latest load counts, as in usePortalList, so the marks match the rows shown.
    if (id === latestLoad.current) {
      setFailed({ upcoming: up.status === 'rejected', history: past.status === 'rejected' });
    }
    if (up.status === 'rejected' && past.status === 'rejected') throw up.reason;
    const upcoming = up.status === 'fulfilled' && Array.isArray(up.value) ? up.value : [];
    const history = past.status === 'fulfilled' && Array.isArray(past.value) ? past.value : [];
    const seen = new Set(upcoming.map((a) => a.id));
    return [
      ...upcoming.map((a) => ({ ...a, tab: 'upcoming' as const })),
      ...history.filter((a) => !seen.has(a.id)).map((a) => ({ ...a, tab: 'history' as const })),
    ];
  }, []);
  const resource = usePortalList(loadAppointments, 'your appointments');
  const stats = useMemo(() => appointmentStats(resource.items, failed), [resource.items, failed]);
  const tabCount = (t: Tab) => resource.items.filter((a) => a.tab === t).length;
  // A list that failed has no count: "Upcoming (0)" would say there is nothing booked.
  const tabOf = (id: Tab, label: string) =>
    failed[id] ? { id, label } : { id, label, count: tabCount(id) };
  const failedText = (t: Tab) =>
    t === 'upcoming'
      ? 'Your upcoming appointments could not be loaded.'
      : 'Your past appointments could not be loaded.';
  // One list failed. When both did, DataView shows the error of the whole page.
  const onlyFailed: Tab | null =
    failed.upcoming === failed.history ? null : failed.upcoming ? 'upcoming' : 'history';
  const retry = (
    <button
      type="button"
      className="ui-btn ui-btn-neutral"
      disabled={resource.loading}
      onClick={() => {
        void resource.refresh();
      }}
    >
      <RefreshCw size={13} aria-hidden="true" className={resource.loading ? 'animate-spin' : ''} />
      Retry
    </button>
  );

  const handleOpenPrescription = async (appointment: PatientAppointmentItem) => {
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
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await patientPortalApi.cancelAppointment(cancelTarget.id, 'Cancelled by patient');
      void message.success('Appointment cancelled successfully.');
      setCancelTarget(null);
      void resource.refresh();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Unable to cancel appointment.'));
    }
  };

  const columns: Column<Row>[] = [
    {
      id: 'token',
      header: 'Token',
      hideable: false,
      sort: (a) => a.tokenNumber,
      exportValue: (a) => a.tokenNumber,
      cell: (a) => <Badge tone="blue">{a.tokenNumber}</Badge>,
    },
    {
      id: 'doctor',
      header: 'Doctor',
      sort: (a) => doctorOf(a).toLowerCase(),
      exportAs: [
        { header: 'Doctor', value: doctorOf },
        { header: 'Specialty', value: specialtyOf },
      ],
      cell: (a) => (
        <div>
          <div style={{ fontWeight: 600, color: 'var(--ui-text)' }}>{doctorOf(a)}</div>
          {specialtyOf(a) && <div className="ui-cell-sub">{specialtyOf(a)}</div>}
        </div>
      ),
    },
    {
      id: 'datetime',
      header: 'Date & time',
      sort: (a) => new Date(a.scheduledStart).getTime(),
      exportAs: [
        { header: 'Date', value: dateText },
        { header: 'Time', value: timeText },
      ],
      cell: (a) => (
        <div>
          <div style={{ fontWeight: 500 }}>{dateText(a)}</div>
          <div className="ui-cell-sub inline-flex items-center gap-1">
            <Clock size={11} aria-hidden="true" />
            <span>{timeText(a)}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'purpose',
      header: 'Purpose',
      sort: (a) => (a.purpose || '').toLowerCase(),
      exportAs: [
        { header: 'Purpose', value: (a) => a.purpose },
        {
          header: 'Hospital',
          value: (a) => [a.clinicName, a.branchName].filter(Boolean).join(' · '),
        },
      ],
      cell: (a) => (
        <div>
          <div>{a.purpose}</div>
          {[a.clinicName, a.branchName].some(Boolean) && (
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
      sort: (a) => a.status,
      exportValue: (a) => statusText(a.status),
      cell: (a) => <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{statusText(a.status)}</Badge>,
    },
  ];

  return (
    <>
      <DataView<Row>
        prefsKey="patient-appointments"
        layout="workspace"
        accent="teal"
        summary={
          resource.error && !resource.syncedAt ? null : (
            <>
              {onlyFailed && (
                <Alert>
                  <span className="flex flex-wrap items-center gap-2">
                    {failedText(onlyFailed)} The figures that need them are shown as —.
                    {retry}
                  </span>
                </Alert>
              )}
              <StatStrip label="Appointment summary" items={stats} loading={!resource.syncedAt} />
            </>
          )
        }
        title="My Appointments"
        subtitle="Track upcoming consultations, token numbers, and past visit history."
        icon={CalendarDays}
        noun="appointment"
        nounPlural="appointments"
        resource={resource}
        tabs={[tabOf('upcoming', 'Upcoming'), tabOf('history', 'Past & Cancelled')]}
        activeTab={tab}
        onTabChange={(id) => setTab(id as Tab)}
        tabFilter={(a, active) => a.tab === active}
        scope={tab}
        searchPlaceholder="Search doctor, token, purpose…"
        searchFields={(a) => [
          doctorOf(a),
          specialtyOf(a),
          a.tokenNumber,
          a.purpose,
          a.clinicName,
          a.branchName,
        ]}
        facets={FACETS}
        dateOf={(a) => a.scheduledStart}
        dateLabel="Visit"
        columns={columns}
        createLabel="Book appointment"
        canCreate
        onCreate={() => {
          void navigate('/patient/doctors');
        }}
        canUpdate={false}
        canDelete={false}
        nameOf={(a) => `${doctorOf(a)} · ${a.tokenNumber}`}
        view="own"
        onRowClick={setDetailTarget}
        emptyTitle={tab === 'upcoming' ? 'No upcoming appointments' : 'No past appointments'}
        emptyHint={
          tab === 'upcoming'
            ? 'Select an active doctor to book a consultation.'
            : 'Completed or cancelled consultations will appear here.'
        }
        loadFailure={
          failed[tab]
            ? {
                title: failedText(tab),
                hint: 'This list did not load, so it may not be empty. Try again.',
                action: retry,
              }
            : undefined
        }
        totalUnknown={failed.upcoming || failed.history}
        rowActions={(a) => {
          const isActiveUpcoming = a.tab === 'upcoming' && ACTIVE_STATUSES.includes(a.status);
          return (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {a.prescriptionId && (
                <button
                  type="button"
                  className={actionClass.blue}
                  disabled={loadingPrescriptionId === a.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleOpenPrescription(a);
                  }}
                >
                  <FileText size={13} aria-hidden="true" />
                  <span>{loadingPrescriptionId === a.id ? 'Loading...' : 'Prescription'}</span>
                </button>
              )}
              {a.status === 'completed' && (
                <button
                  type="button"
                  className={a.review ? actionClass.outline : actionClass.rate}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRatingVisit({
                      appointmentId: a.id,
                      doctorName: doctorOf(a),
                      visitLabel: [a.date, a.time, a.tokenNumber].filter(Boolean).join(' · '),
                    });
                  }}
                  aria-label={
                    a.review
                      ? `${a.review.canEdit ? 'Edit' : 'View'} your ${a.review.rating}-star review`
                      : `Rate ${doctorOf(a)}`
                  }
                >
                  <Star
                    size={13}
                    aria-hidden="true"
                    className={a.review ? 'fill-amber-400 text-amber-400' : undefined}
                  />
                  <span>
                    {a.review
                      ? `${a.review.rating} · ${a.review.canEdit ? 'Edit' : 'View'}`
                      : 'Rate Doctor'}
                  </span>
                </button>
              )}
              {isActiveUpcoming && (
                <>
                  <button
                    type="button"
                    className={actionClass.outline}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRescheduleTarget(a);
                    }}
                  >
                    <CalendarClock size={13} aria-hidden="true" />
                    <span>Reschedule</span>
                  </button>
                  <button
                    type="button"
                    className={actionClass.danger}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCancelTarget(a);
                    }}
                  >
                    <XCircle size={13} aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className={actionClass.icon}
                onClick={(e) => {
                  e.stopPropagation();
                  setDetailTarget(a);
                }}
                title="Visit Details"
                aria-label="Visit Details"
              >
                <Eye size={13} aria-hidden="true" />
              </button>
            </div>
          );
        }}
        minTableWidth={760}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel Appointment"
        icon={<CalendarX size={18} />}
        message={
          cancelTarget
            ? `Are you sure you want to cancel your appointment with ${doctorOf(cancelTarget)}?`
            : ''
        }
        confirmLabel="Cancel Appointment"
        onClose={() => setCancelTarget(null)}
        onConfirm={() => handleConfirmCancel()}
      />

      <PatientRescheduleDrawer
        appointment={rescheduleTarget}
        open={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        onSuccess={() => {
          setRescheduleTarget(null);
          void resource.refresh();
        }}
      />

      <PatientAppointmentDetailDrawer
        appointment={detailTarget}
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        onReschedule={(appt) => setRescheduleTarget(appt)}
        onViewPrescription={(appt) => {
          void handleOpenPrescription(appt);
        }}
      />

      <RateDoctorDrawer
        visit={ratingVisit}
        onClose={() => setRatingVisit(null)}
        onSaved={() => {
          setRatingVisit(null);
          void resource.refresh();
        }}
      />

      <ViewPrescriptionModal
        prescription={viewingPrescription}
        open={Boolean(viewingPrescription)}
        onClose={() => setViewingPrescription(null)}
      />
    </>
  );
}
