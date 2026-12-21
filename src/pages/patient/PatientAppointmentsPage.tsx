import { App } from 'antd';
import { CalendarClock, CalendarDays, CalendarX, Clock, Eye, FileText, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { type PatientAppointmentItem, patientPortalApi } from '../../api/patientPortalApi';
import PatientAppointmentDetailDrawer from '../../components/patient/PatientAppointmentDetailDrawer';
import PatientRescheduleDrawer from '../../components/patient/PatientRescheduleDrawer';
import {
  CommonFilterBar,
  CommonPageHeader,
  CommonPagination,
  CommonTable,
  type CommonTableColumn,
} from '../../components/ui/CommonTable';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Alert, Badge, type BadgeTone } from '../../components/ui/primitives';
import type { Prescription } from '../../features/prescriptions/api/prescriptionsApi';
import ViewPrescriptionModal from '../../features/prescriptions/components/ViewPrescriptionModal';
import { titleCase } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';

const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: 'blue',
  confirmed: 'green',
  rescheduled: 'amber',
  completed: 'neutral',
  cancelled: 'red',
  no_show: 'red',
};

export default function PatientAppointmentsPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [tab, setTab] = useState<'upcoming' | 'history'>('upcoming');
  const [items, setItems] = useState<PatientAppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [cancelTarget, setCancelTarget] = useState<PatientAppointmentItem | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<PatientAppointmentItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<PatientAppointmentItem | null>(null);
  const [viewingPrescription, setViewingPrescription] = useState<Prescription | null>(null);
  const [loadingPrescriptionId, setLoadingPrescriptionId] = useState<string | null>(null);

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

  const fetchAppointments = useCallback(async (selectedTab: 'upcoming' | 'history') => {
    setLoading(true);
    setError('');
    try {
      const rows = await patientPortalApi.getMyAppointments(selectedTab);
      setItems(rows);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load your appointments.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAppointments(tab);
  }, [tab, fetchAppointments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((a) => {
      if (statusFilter && a.status !== statusFilter) return false;
      if (!q) return true;
      const docName = a.doctor?.fullName || a.doctorName || '';
      const spec = a.doctor?.specialty || a.doctorSpecialty || '';
      return [docName, spec, a.tokenNumber, a.purpose, a.clinicName, a.branchName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [items, search, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, pageCount);
  const startOffset = (safePage - 1) * perPage;
  const paged = useMemo(
    () => filtered.slice(startOffset, startOffset + perPage),
    [filtered, startOffset, perPage],
  );
  const startIdx = filtered.length === 0 ? 0 : startOffset + 1;
  const endIdx = Math.min(filtered.length, startOffset + paged.length);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await patientPortalApi.cancelAppointment(cancelTarget.id, 'Cancelled by patient');
      void message.success('Appointment cancelled successfully.');
      setCancelTarget(null);
      void fetchAppointments(tab);
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Unable to cancel appointment.'));
    }
  };

  const columns: CommonTableColumn<PatientAppointmentItem>[] = [
    {
      id: 'token',
      header: 'Token',
      cell: (a) => <Badge tone="blue">{a.tokenNumber}</Badge>,
    },
    {
      id: 'doctor',
      header: 'Doctor',
      sort: (a) => (a.doctor?.fullName || a.doctorName || '').toLowerCase(),
      cell: (a) => (
        <div>
          <div style={{ fontWeight: 600, color: 'var(--ui-text)' }}>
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
      sort: (a) => new Date(a.scheduledStart).getTime(),
      cell: (a) => {
        const dt = new Date(a.scheduledStart);
        const dateStr =
          a.date ||
          dt.toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          });
        const timeStr =
          a.time ||
          dt.toLocaleTimeString('en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: 'Asia/Kolkata',
          });
        return (
          <div>
            <div style={{ fontWeight: 500 }}>{dateStr}</div>
            <div className="ui-cell-sub inline-flex items-center gap-1">
              <Clock size={11} />
              <span>{timeStr}</span>
            </div>
          </div>
        );
      },
    },
    {
      id: 'purpose',
      header: 'Purpose',
      cell: (a) => (
        <div>
          <div>{a.purpose}</div>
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
      cell: (a) => (
        <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>
          {titleCase(a.status.replace('_', ' '))}
        </Badge>
      ),
    },
  ];

  const statusOptions = useMemo(() => {
    const vals = Array.from(new Set(items.map((i) => i.status)));
    return vals.map((v) => ({ value: v, label: titleCase(v.replace('_', ' ')) }));
  }, [items]);

  return (
    <div className="ui-page space-y-3">
      <CommonPageHeader
        title="My Appointments"
        subtitle="Track upcoming consultations, token numbers, and past visit history."
        icon={CalendarDays}
        loading={loading}
        onRefresh={() => void fetchAppointments(tab)}
        createLabel="Book Appointment"
        onCreate={() => void navigate('/patient/doctors')}
      />

      {error && <Alert>{error}</Alert>}

      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <CommonFilterBar
          tabs={[
            {
              id: 'upcoming',
              label: 'Upcoming',
              active: tab === 'upcoming',
              onClick: () => {
                setTab('upcoming');
                setPage(1);
              },
            },
            {
              id: 'history',
              label: 'Past & Cancelled',
              active: tab === 'history',
              onClick: () => {
                setTab('history');
                setPage(1);
              },
            },
          ]}
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search doctor, token, purpose…"
          dropdowns={[
            {
              id: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              value: statusFilter,
              onChange: (val) => {
                setStatusFilter(val);
                setPage(1);
              },
              options: statusOptions,
            },
          ]}
          hasActiveFilters={Boolean(search || statusFilter)}
          onReset={() => {
            setSearch('');
            setStatusFilter('');
            setPage(1);
          }}
        />

        <CommonTable
          data={paged}
          columns={columns}
          loading={loading}
          onRowClick={(a) => setDetailTarget(a)}
          rowActions={(a) => {
            const isActiveUpcoming =
              tab === 'upcoming' &&
              ['scheduled', 'confirmed', 'rescheduled'].includes(a.status);
            return (
              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                {a.prescriptionId && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                    disabled={loadingPrescriptionId === a.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleOpenPrescription(a);
                    }}
                  >
                    <FileText size={13} />
                    <span>{loadingPrescriptionId === a.id ? 'Loading...' : 'Prescription'}</span>
                  </button>
                )}
                {isActiveUpcoming && (
                  <>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50 text-xs font-medium transition-colors cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRescheduleTarget(a);
                      }}
                    >
                      <CalendarClock size={13} />
                      <span>Reschedule</span>
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium transition-colors cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCancelTarget(a);
                      }}
                    >
                      <XCircle size={13} />
                      <span>Cancel</span>
                    </button>
                  </>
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
            <div className="py-6 text-center space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                {tab === 'upcoming' ? 'No Upcoming Appointments' : 'No Past Appointments'}
              </div>
              <div className="text-xs text-slate-400">
                {tab === 'upcoming'
                  ? 'Select an active doctor to book a consultation.'
                  : 'Completed or cancelled consultations will appear here.'}
              </div>
            </div>
          }
        />

        <CommonPagination
          total={filtered.length}
          startIdx={startIdx}
          endIdx={endIdx}
          nounPlural="appointments"
          page={safePage}
          pageCount={pageCount}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
        />
      </div>

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel Appointment"
        icon={<CalendarX size={18} />}
        message={
          cancelTarget
            ? `Are you sure you want to cancel your appointment with ${
                cancelTarget.doctor?.fullName || cancelTarget.doctorName || 'Doctor'
              }?`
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
          void fetchAppointments(tab);
        }}
      />

      <PatientAppointmentDetailDrawer
        appointment={detailTarget}
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        onReschedule={(appt) => setRescheduleTarget(appt)}
        onViewPrescription={(appt) => void handleOpenPrescription(appt)}
      />

      <ViewPrescriptionModal
        prescription={viewingPrescription}
        open={Boolean(viewingPrescription)}
        onClose={() => setViewingPrescription(null)}
      />
    </div>
  );
}
