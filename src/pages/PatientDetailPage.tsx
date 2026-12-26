import { Button, ConfigProvider, Spin } from 'antd';
import type { Dayjs } from 'dayjs';
import {
  AlertCircle,
  ArrowLeft,
  Download,
  Eye,
  FileClock,
  History,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import { type Patient } from '../components/PatientModal';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { headerButtonClass } from '../components/ui/PageHeader';
import { cx } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { type Prescription, prescriptionsApi } from '../features/prescriptions/api/prescriptionsApi';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { MedicalRecordPreviewDrawer } from '../features/medical_records/components/MedicalRecordPreviewDrawer';
import { useDownloadMedicalRecord } from '../features/medical_records/hooks/useDownloadMedicalRecord';
import type { MedicalRecord } from '../features/medical_records/types/medicalRecords';
import { TimelineEventItem } from '../features/timelines/components/TimelineEventItem';
import { resolveImageUrl, toApiUrl, DEFAULT_PATIENT_AVATAR } from '../utils/doctorAvatar';
import { TimelineFilterBar } from '../features/timelines/components/TimelineFilterBar';
import { patientTimelinesApi } from '../features/timelines/services/patientTimelinesApi';
import type {
  TimelineEvent,
  TimelineFilterType,
} from '../features/timelines/types/patientTimelines';
import { PatientCurrentPlanTab } from '../features/medical_history/components/PatientCurrentPlanTab';
import { PatientMedicalHistoryTab } from '../features/medical_history/components/PatientMedicalHistoryTab';
import { PatientSummaryPdfModal } from '../features/medical_history/components/PatientSummaryPdfModal';
import { formatDate, formatPatientDisplayName, titleCase } from '../lib/format';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { PatientOverview, PatientTiles } from './PatientOverview';
import { PatientProfileCard } from './PatientProfileCard';
import { PatientTabs } from './PatientTabs';

import './PatientDetailPage.css';
import { useMediaToken } from '../hooks/useMediaToken';
import { usePageRefresh } from '../hooks/usePageRefresh';

/** Same teal as `.ui-theme-teal`, for the antd buttons, fields and pop-ups of this page. */
const TEAL_THEME = {
  token: { colorPrimary: '#0f766e', colorInfo: '#0f766e', colorLink: '#0f766e' },
};

interface EmergencyContact {
  name?: string;
  phone?: string;
  relation?: string;
}

function readContacts(raw: unknown): EmergencyContact[] {
  const list: unknown[] = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return list
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => {
      const pick = (k: string) =>
        typeof c[k] === 'string' || typeof c[k] === 'number' ? String(c[k]) : undefined;
      const contact: EmergencyContact = {};
      const name = pick('name');
      const phone = pick('phone');
      const relation = pick('relation');
      if (name) contact.name = name;
      if (phone) contact.phone = phone;
      if (relation) contact.relation = relation;
      return contact;
    })
    .filter((c) => c.name ?? c.phone);
}

type PatientTab =
  | 'overview'
  | 'medical-history'
  | 'current-plan'
  | 'prescriptions'
  | 'appointments'
  | 'documents'
  | 'timeline';


export default function PatientDetailPage() {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const { downloadRecord, downloadingId } = useDownloadMedicalRecord();
  const { canCreate, canUpdate } = usePermission();
  const isPatientEditable = canUpdate('PATIENTS');
  const isRxCreatable = canCreate('PRESCRIPTIONS');

  const [patient, setPatient] = useState<Patient | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PatientTab>('overview');
  const [currentImageSrc, setCurrentImageSrc] = useState<string>(DEFAULT_PATIENT_AVATAR);
  const [triedProxy, setTriedProxy] = useState<boolean>(false);

  // Modals state
  const [isCreateRxOpen, setIsCreateRxOpen] = useState(false);
  const [viewingRx, setViewingRx] = useState<Prescription | null>(null);
  const [previewRecord, setPreviewRecord] = useState<MedicalRecord | null>(null);
  const [isSummaryPdfModalOpen, setIsSummaryPdfModalOpen] = useState(false);


  // Tab data
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [loadingRx, setLoadingRx] = useState(false);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loadingAppts, setLoadingAppts] = useState(false);
  const [medicalRecords, setMedicalRecords] = useState<any[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState<boolean>(false);
  const [loadingMoreTimeline, setLoadingMoreTimeline] = useState<boolean>(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<TimelineFilterType>('All');
  const [selectedYear, setSelectedYear] = useState<string>('All');
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [timelinePage, setTimelinePage] = useState<number>(1);
  const [hasNextPage, setHasNextPage] = useState<boolean>(false);
  const [totalTimelineEvents, setTotalTimelineEvents] = useState<number>(0);
  // Unfiltered newest events for the Overview; the Timeline tab's filters must not change them.
  const [recentEvents, setRecentEvents] = useState<{ list: TimelineEvent[]; total: number } | null>(
    null,
  );
  const [downloadingPdf, setDownloadingPdf] = useState<boolean>(false);

  // Load Patient Profile
  const loadPatient = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Patient>(`patients/${patientId}`);
      setPatient(res.data);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load patient record.'));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  // Load Prescriptions
  const loadPrescriptions = useCallback(async () => {
    if (!patientId) return;
    setLoadingRx(true);
    try {
      const data = await prescriptionsApi.getByPatient(patientId);
      setPrescriptions(Array.isArray(data) ? data : []);
    } catch {
      setPrescriptions([]);
    } finally {
      setLoadingRx(false);
    }
  }, [patientId]);

  // Load Appointments
  const loadAppointments = useCallback(async () => {
    if (!patientId) return;
    setLoadingAppts(true);
    try {
      const res = await api.get('appointments', { params: { patientId } });
      const raw = res?.data;
      const list = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.data)
          ? raw.data
          : [];
      // The API sends camelCase; the page reads snake_case.
      setAppointments(
        list.map((a: any) => ({ ...a, scheduled_start: a.scheduled_start ?? a.scheduledStart })),
      );
    } catch {
      setAppointments([]);
    } finally {
      setLoadingAppts(false);
    }
  }, [patientId]);

  // Load Medical Records
  const loadMedicalRecords = useCallback(async () => {
    if (!patientId) return;
    setLoadingRecords(true);
    try {
      const res = await api.get('medical-records', { params: { patientId } });
      const raw = res?.data;
      const list = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.data)
          ? raw.data
          : Array.isArray(raw?.records)
            ? raw.records
            : [];
      setMedicalRecords(list);
    } catch {
      setMedicalRecords([]);
    } finally {
      setLoadingRecords(false);
    }
  }, [patientId]);

  // Load Medical Timeline
  const loadTimeline = useCallback(
    async (isAppend = false, targetPage = 1) => {
      if (!patientId) return;

      if (isAppend) {
        setLoadingMoreTimeline(true);
      } else {
        setLoadingTimeline(true);
      }
      setTimelineError(null);

      try {
        const params: Record<string, string | number> = {
          page: targetPage,
          limit: 20,
          type: selectedType,
        };

        if (dateRange?.[0] && dateRange?.[1]) {
          params.from_date = dateRange[0].format('YYYY-MM-DD');
          params.to_date = dateRange[1].format('YYYY-MM-DD');
        } else if (selectedYear !== 'All') {
          params.year = selectedYear;
        }

        const data = await patientTimelinesApi.getPatientTimeline(patientId, params);

        if (data) {
          if (!isAppend && selectedType === 'All' && selectedYear === 'All' && !dateRange) {
            const list = data.timeline ?? [];
            setRecentEvents({ list, total: data.pagination?.total ?? list.length });
          }
          if (data.timeline) {
            if (isAppend) {
              setTimelineEvents((prev) => [...prev, ...data.timeline]);
            } else {
              setTimelineEvents(data.timeline);
            }
          }
          if (data.pagination) {
            setTimelinePage(data.pagination.page);
            setHasNextPage(Boolean(data.pagination.has_next));
            setTotalTimelineEvents(
              data.pagination.total ?? (data.timeline ? data.timeline.length : 0),
            );
          }
        }
      } catch (err: unknown) {
        setTimelineError(getErrorMessage(err, 'Failed to load medical timeline events.'));
      } finally {
        if (isAppend) {
          setLoadingMoreTimeline(false);
        } else {
          setLoadingTimeline(false);
        }
      }
    },
    [patientId, selectedType, selectedYear, dateRange],
  );

  const handleLoadMore = () => {
    if (!hasNextPage || loadingMoreTimeline) return;
    const nextPage = timelinePage + 1;
    void loadTimeline(true, nextPage);
  };

  const handleExportTimelinePdf = async () => {
    if (!patientId || !patient) return;
    setDownloadingPdf(true);
    try {
      await patientTimelinesApi.downloadPatientHistoryPdf(patient.id, patient.name);
    } catch (err) {
      console.error('Failed to export timeline PDF:', err);
    } finally {
      setDownloadingPdf(false);
    }
  };

  useEffect(() => {
    void loadPatient();
    void loadPrescriptions();
    void loadAppointments();
    void loadMedicalRecords();
    void loadTimeline(false, 1);
  }, [loadPatient, loadPrescriptions, loadAppointments, loadMedicalRecords, loadTimeline]);

  const { refreshing, refresh: refreshPage } = usePageRefresh(
    useCallback(
      () =>
        Promise.all([
          loadPatient(),
          loadPrescriptions(),
          loadAppointments(),
          loadMedicalRecords(),
          loadTimeline(false, 1),
        ]),
      [loadPatient, loadPrescriptions, loadAppointments, loadMedicalRecords, loadTimeline],
    ),
  );

  const contacts = useMemo(() => {
    return patient ? readContacts(patient.emergency_contacts) : [];
  }, [patient]);

  const rawPhoto = useMemo(() => {
    if (!patient) return null;
    return (
      patient.profile_image_url ||
      (patient as any).avatar_url ||
      (patient as any).profileImageUrl ||
      (patient as any).image_url ||
      (patient as any).photo ||
      null
    );
  }, [patient]);

  const mediaToken = useMediaToken();

  useEffect(() => {
    const resolved = resolveImageUrl(rawPhoto);
    setCurrentImageSrc(resolved || DEFAULT_PATIENT_AVATAR);
    setTriedProxy(
      Boolean(
        resolved?.includes('/api/proxy/image') ||
        resolved?.includes('/api/patients/proxy-image')
      )
    );
  }, [patient?.id, rawPhoto, mediaToken]);

  const handleImageError = useCallback(() => {
    if (currentImageSrc === DEFAULT_PATIENT_AVATAR) return;
    if (
      !triedProxy &&
      currentImageSrc &&
      !currentImageSrc.includes('/api/proxy/image') &&
      !currentImageSrc.includes('/api/patients/proxy-image')
    ) {
      setTriedProxy(true);
      setCurrentImageSrc(toApiUrl(`/api/proxy/image?url=${encodeURIComponent(currentImageSrc)}`));
    } else {
      setCurrentImageSrc(DEFAULT_PATIENT_AVATAR);
    }
  }, [currentImageSrc, triedProxy]);

  // Keep the tabs where they are and start each section at its top. The right side scrolls on
  // wide screens, the whole body on narrow ones.
  const recordRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = recordRef.current;
    const bar = root?.querySelector<HTMLElement>('.patient-tabs-bar');
    const content = root?.querySelector('.patient-tab-pane');
    if (!root || !bar || !content) return;
    root.querySelectorAll('.patient-record-body, .patient-record-main').forEach((scroller) => {
      const contentTop =
        content.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop;
      scroller.scrollTop = Math.min(scroller.scrollTop, contentTop - bar.offsetHeight);
    });
  }, [activeTab]);

  const isActive = Boolean(
    (!patient?.status || String(patient.status).toUpperCase() === 'ACTIVE') &&
    patient?.is_active !== false,
  );

  if (loading && !patient) {
    return (
      <div className="patient-page-container ui-theme-teal w-full min-h-full block relative">
        <div className="w-full px-4 sm:px-6 pt-6 pb-10">
          <div className="p-12 text-center bg-white rounded-xl border border-gray-200 space-y-4 shadow-2xs">
            <Spin size="large" />
            <div className="text-sm text-gray-500 font-medium">
              Loading patient profile & clinical records...
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="patient-page-container ui-theme-teal">
        <div className="patient-error-box">
          <AlertCircle size={32} style={{ color: '#ef4444' }} />
          <h2 style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', margin: '8px 0 4px' }}>
            {error || 'Patient record not found'}
          </h2>
          <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
            The requested patient could not be retrieved from the clinical registry.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={() => navigate('/patients')}
            >
              <ArrowLeft size={14} /> Back to Patients
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              onClick={() => void loadPatient()}
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const patientCode = patient.patient_code || patient.patient_id || '';
  const fullName = formatPatientDisplayName(patient.name, patient.patient_id || patientCode);
  // The profile card shows the code as a badge under the name, so it is left out of the name there.
  const nameOnly =
    [patient.patient_id, patientCode]
      .filter(Boolean)
      .reduce<string>((name, code) => name.replace(`(${code})`, ''), patient.name ?? '')
      .trim() || fullName;
  const openTabFromCard = (tab: PatientTab) => {
    setActiveTab(tab);
    // On narrow screens the tabs are below the card, so bring them into view.
    const body = recordRef.current?.querySelector('.patient-record-body');
    const main = body?.querySelector('.patient-record-main');
    if (body && main) {
      body.scrollTop += main.getBoundingClientRect().top - body.getBoundingClientRect().top;
    }
  };
  const openEdit = (section = '') =>
    void navigate(`/patients/${patient.id}/edit${section}`, { state: { fromProfile: true } });

  const tabs: { key: PatientTab; label: string; count?: number }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'medical-history', label: 'Medical History' },
    { key: 'current-plan', label: 'Current Medical Info & Plan of Management' },
    { key: 'prescriptions', label: 'Prescriptions', count: prescriptions.length },
    { key: 'appointments', label: 'Appointments', count: appointments.length },
    { key: 'documents', label: 'Medical Documents', count: medicalRecords.length },
    { key: 'timeline', label: 'Timeline History', count: totalTimelineEvents },
  ];

  return (
    <ConfigProvider theme={TEAL_THEME}>
    <div
      ref={recordRef}
      className={cx(
        'patient-page-container patient-record ui-theme-teal',
        'ui-busy-host',
        refreshing && 'is-busy',
      )}
      aria-busy={refreshing}
    >
      <HeartbeatLoader active={refreshing} label="Refreshing patient record…" />
      {/* ── Sticky header: stays put while the body below scrolls ── */}
      <header className="patient-record-header ui-busy-keep">
        <button
          type="button"
          className="patient-back-btn"
          onClick={() => void navigate('/patients')}
          title="Return to Patients directory"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Patients
        </button>
        <span className="patient-record-sep" aria-hidden="true">
          /
        </span>
        <span className="patient-record-current" title={fullName}>
          {fullName}
        </span>

        <div className="patient-record-actions">
          <button
            type="button"
            className={headerButtonClass.secondary}
            onClick={() => setIsSummaryPdfModalOpen(true)}
            title="Export full patient clinical record & management plan to PDF with prescription letterhead"
          >
            <Printer size={14} aria-hidden="true" />
            <span>Export Clinical PDF</span>
          </button>

          <button
            type="button"
            className={headerButtonClass.secondary}
            title="Refresh record"
            onClick={() => {
              void refreshPage();
            }}
            disabled={refreshing}
            aria-busy={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          {isPatientEditable && (
            <button
              type="button"
              className={cx(headerButtonClass.primary, 'w-auto!')}
              onClick={() => openEdit()}
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Edit Patient</span>
            </button>
          )}
        </div>
      </header>

      <div className="patient-record-body">
        <PatientProfileCard
          patient={patient}
          name={nameOnly}
          code={patientCode}
          isActive={isActive}
          photoSrc={currentImageSrc}
          hasPhoto={currentImageSrc !== DEFAULT_PATIENT_AVATAR}
          onPhotoError={handleImageError}
          onChangePhoto={isPatientEditable ? () => openEdit('#patient-image-upload') : undefined}
        >
        <PatientTiles
          appointments={appointments}
          prescriptions={prescriptions}
          documents={medicalRecords}
          events={recentEvents?.list ?? []}
          eventsTotal={recentEvents?.total ?? 0}
          loading={{
            appointments: loadingAppts,
            prescriptions: loadingRx,
            documents: loadingRecords,
            timeline: loadingTimeline && !recentEvents,
          }}
          onOpenTab={openTabFromCard}
        />
        </PatientProfileCard>

      <main className="patient-record-main">
        <PatientTabs tabs={tabs} active={activeTab} onSelect={setActiveTab} />

        <div className="patient-tab-pane">
        {/* ── TAB 1: OVERVIEW ── */}
        {activeTab === 'overview' && (
          <PatientOverview
            patient={patient}
            contacts={contacts}
            events={recentEvents?.list ?? []}
            loadingEvents={loadingTimeline && !recentEvents}
            onOpenTimeline={() => setActiveTab('timeline')}
            onEdit={isPatientEditable ? openEdit : undefined}
          />
        )}

        {/* ── TAB: MEDICAL HISTORY ── */}
        {activeTab === 'medical-history' && (
          <PatientMedicalHistoryTab patient={patient} isEditable={isPatientEditable} />
        )}

        {/* ── TAB: CURRENT MEDICAL INFO & PLAN OF MANAGEMENT ── */}
        {activeTab === 'current-plan' && (
          <PatientCurrentPlanTab patient={patient} isEditable={isPatientEditable} />
        )}

        {/* ── TAB 2: PRESCRIPTIONS ── */}
        {activeTab === 'prescriptions' && (
          <div className="patient-tab-content is-card">
            <div className="patient-tab-header-row">
              <div>
                <h3 className="patient-tab-heading">Prescriptions on File ({prescriptions.length})</h3>
                <p className="patient-tab-subheading">
                  Medication schedules, dosages, and clinical orders issued to this patient.
                </p>
              </div>

              {isRxCreatable && (
                <button
                  type="button"
                  onClick={() => setIsCreateRxOpen(true)}
                  className={cx(headerButtonClass.primary, 'w-auto!')}
                >
                  <Plus size={14} /> New Prescription
                </button>
              )}
            </div>

            {loadingRx ? (
              <div className="space-y-3 p-8 text-center">
                <Spin />
                <div className="text-xs text-gray-500 font-medium">Loading prescriptions…</div>
              </div>
            ) : prescriptions.length === 0 ? (
              <div className="patient-empty-box">
                <h4>No prescriptions on file</h4>
                <p>There are no medical prescriptions recorded for this patient yet.</p>
                {isRxCreatable && (
                  <button
                    type="button"
                    onClick={() => setIsCreateRxOpen(true)}
                    className={cx(headerButtonClass.primary, 'w-auto!')}
                  >
                    <Plus size={14} /> Create First Prescription
                  </button>
                )}
              </div>
            ) : (
              <ul className="patient-record-list">
                {prescriptions.map((rx) => (
                  <li key={rx.id}>
                    <div className="patient-record-main-text">
                      <div className="patient-record-title">
                        <span>{rx.diagnosis || rx.additional_notes || 'General Consultation'}</span>
                        <span className="patient-badge is-code">
                          {rx.prescription_number || `RX-${rx.id.slice(0, 8).toUpperCase()}`}
                        </span>
                      </div>
                      <div className="patient-record-sub">
                        Issued {rx.prescription_date} · By {rx.doctor?.name || 'Practicing Doctor'} ·{' '}
                        {rx.medicines?.length || rx.medicines_count || 0} prescribed medicine(s)
                      </div>
                    </div>
                    <span className={cx('patient-badge', rx.status === 'active' && 'is-positive')}>
                      {titleCase(rx.status)}
                    </span>
                    <div className="patient-record-row-actions">
                      <button
                        type="button"
                        onClick={() => setViewingRx(rx)}
                        className="patient-action-pill-btn"
                      >
                        <Eye size={12} /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => void prescriptionsApi.downloadPdf(rx.id)}
                        className="patient-action-pill-btn"
                      >
                        <Download size={12} /> PDF
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* ── TAB 3: APPOINTMENTS ── */}
        {activeTab === 'appointments' && (
          <div className="patient-tab-content is-card">
            <div className="patient-tab-header-row">
              <div>
                <h3 className="patient-tab-heading">Appointments & Consultations ({appointments.length})</h3>
                <p className="patient-tab-subheading">
                  Schedule history, consultation visits, and clinic appointments for this patient.
                </p>
              </div>
            </div>

            {loadingAppts ? (
              <div className="space-y-3 p-8 text-center">
                <Spin />
                <div className="text-xs text-gray-500 font-medium">Loading appointments…</div>
              </div>
            ) : appointments.length === 0 ? (
              <div className="patient-empty-box">
                <h4>No appointments found</h4>
                <p>There are no past or upcoming appointments recorded for this patient.</p>
              </div>
            ) : (
              <ul className="patient-record-list">
                {appointments.map((appt) => {
                  const status = String(appt.status || '').toLowerCase();
                  const tone =
                    status === 'completed'
                      ? 'is-positive'
                      : status === 'cancelled'
                        ? 'is-negative'
                        : 'is-info';

                  return (
                    <li key={appt.id}>
                      <div className="patient-record-main-text">
                        <div className="patient-record-title">
                          <span>{appt.purpose || appt.appointment_type || 'General Consultation'}</span>
                        </div>
                        <div className="patient-record-sub">
                          {appt.scheduled_start ? formatDate(appt.scheduled_start) : '—'} · With{' '}
                          {appt.doctor_name || appt.doctorName || 'Doctor'}
                        </div>
                      </div>
                      <span className={cx('patient-badge', tone)}>
                        {appt.status ? titleCase(appt.status) : 'Scheduled'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* ── TAB 4: MEDICAL DOCUMENTS ── */}
        {activeTab === 'documents' && (
          <div className="patient-tab-content is-card">
            <div className="patient-tab-header-row">
              <div>
                <h3 className="patient-tab-heading">Medical Records & Reports ({medicalRecords.length})</h3>
                <p className="patient-tab-subheading">
                  Lab reports, clinical uploads, scan attachments, and patient medical files.
                </p>
              </div>
            </div>

            {loadingRecords ? (
              <div className="space-y-3 p-8 text-center">
                <Spin />
                <div className="text-xs text-gray-500 font-medium">Loading medical records…</div>
              </div>
            ) : medicalRecords.length === 0 ? (
              <div className="patient-empty-box">
                <h4>No medical documents recorded</h4>
                <p>There are no uploaded diagnostic documents or clinical files for this patient.</p>
              </div>
            ) : (
              <ul className="patient-record-list">
                {medicalRecords.map((rec) => {
                  const docUrl = rec.documentUrl || rec.file_url || (rec.id ? `/api/medical-records/${rec.id}/file` : '');
                  const title = rec.testName || rec.fileName || rec.title || rec.document_name || 'Medical Document';
                  const recordType = rec.isExternal ? 'External Record' : (rec.record_type || rec.type || 'Prescribed Lab Test');
                  const uploadDate = rec.createdAt || rec.created_at || rec.reportDate;

                  return (
                    <li key={rec.id}>
                      <div className="patient-record-main-text">
                        <div className="patient-record-title">
                          <span>{title}</span>
                        </div>
                        <div className="patient-record-sub">
                          {titleCase(recordType)} · Uploaded {uploadDate ? formatDate(uploadDate) : 'Recently'}
                          {rec.uploadedBy ? ` by ${rec.uploadedBy}` : ''}
                        </div>
                      </div>
                      {docUrl && (
                        <div className="patient-record-row-actions">
                          <button
                            type="button"
                            onClick={() => setPreviewRecord(rec)}
                            className="patient-action-pill-btn"
                          >
                            <Eye size={12} /> Preview
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void downloadRecord({
                                id: rec.id,
                                fileName: rec.fileName ?? rec.file_name ?? title,
                              })
                            }
                            disabled={downloadingId === rec.id}
                            className="patient-action-pill-btn"
                          >
                            <Download size={12} /> {downloadingId === rec.id ? 'Downloading…' : 'Download'}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* ── TAB 5: TIMELINE HISTORY (Unified with Patient Timelines Module) ── */}
        {activeTab === 'timeline' && (
          <div className="patient-tab-content is-card">
            {/* Header row with Title and Export PDF Action */}
            <div className="patient-tab-header-row">
              <div>
                <h3 className="patient-tab-heading">Clinical Timeline & History</h3>
                <p className="patient-tab-subheading">
                  Chronological activity log of consultations, prescriptions, lab reports, and clinical events.
                </p>
              </div>
              {patient && (
                <button
                  type="button"
                  onClick={handleExportTimelinePdf}
                  disabled={downloadingPdf}
                  className={headerButtonClass.secondary}
                >
                  <Download size={12} />
                  <span>{downloadingPdf ? 'Exporting PDF…' : 'Export Timeline PDF'}</span>
                </button>
              )}
            </div>

            {/* Event Category & Period Filter Bar */}
            <div className="patient-timeline-filters">
              <TimelineFilterBar
                selectedType={selectedType}
                onSelectType={(type) => {
                  setSelectedType(type);
                  setTimelinePage(1);
                }}
                selectedYear={selectedYear}
                onSelectYear={(yr) => {
                  setSelectedYear(yr);
                  setTimelinePage(1);
                }}
                dateRange={dateRange}
                onDateRangeChange={(dates) => {
                  setDateRange(dates);
                  setTimelinePage(1);
                }}
                totalEvents={totalTimelineEvents}
              />
            </div>

            {/* 3. Chronological Medical Events Feed */}
            {loadingTimeline && timelineEvents.length === 0 ? (
              <div className="space-y-3 p-8 text-center">
                <Spin size="large" />
                <div className="text-sm text-gray-500 font-medium">
                  Loading chronological medical timeline...
                </div>
              </div>
            ) : timelineError ? (
              <div className="space-y-3 p-8 text-center">
                <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
                <h4 className="text-base font-semibold text-gray-900">
                  Unable to Load Medical Timeline
                </h4>
                <p className="text-xs text-gray-500 max-w-md mx-auto">{timelineError}</p>
                <Button
                  type="primary"
                  className="bg-teal-700 hover:bg-teal-800"
                  icon={<RefreshCw size={13} />}
                  onClick={() => void loadTimeline(false, 1)}
                >
                  Retry
                </Button>
              </div>
            ) : timelineEvents.length > 0 ? (
              <div className="min-w-0">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                    <History className="w-4 h-4 text-teal-700" />
                    Chronological Medical Events (Newest First)
                  </span>
                  <span className="text-xs text-gray-400">
                    Displaying {timelineEvents.length} of {totalTimelineEvents} records
                  </span>
                </div>

                <div className="space-y-0">
                  {timelineEvents.map((evt, idx) => (
                    <TimelineEventItem
                      key={evt.id || idx}
                      event={evt}
                      isLast={idx === timelineEvents.length - 1}
                    />
                  ))}

                  {/* Load More Button */}
                  {hasNextPage && (
                    <div className="pt-4 text-center">
                      <Button
                        size="middle"
                        loading={loadingMoreTimeline}
                        onClick={handleLoadMore}
                        className="border-teal-700 text-teal-800 hover:bg-teal-50 font-semibold"
                      >
                        Load Older Medical Events
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Empty Timeline State */
              <div className="space-y-2 p-8 text-center">
                <FileClock className="w-10 h-10 text-gray-400 mx-auto" />
                <div className="text-base font-bold text-gray-800">
                  No Clinical Events Found
                </div>
                <div className="text-xs text-gray-500 max-w-md mx-auto">
                  {selectedType !== 'All' || selectedYear !== 'All' || dateRange
                    ? `No medical events match the selected category ("${selectedType}") or date filter. Try selecting "All Events" or resetting filters.`
                    : 'This patient has no recorded consultations, prescriptions, lab reports, or medical history yet.'}
                </div>
                {(selectedType !== 'All' || selectedYear !== 'All' || dateRange) && (
                  <Button
                    size="small"
                    onClick={() => {
                      setSelectedType('All');
                      setSelectedYear('All');
                      setDateRange(null);
                    }}
                  >
                    Clear Filter Selection
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        </div>
      </main>
      </div>

      {/* ── Modals ── */}
      {patient && (
        <CreatePrescriptionModal
          open={isCreateRxOpen}
          onClose={() => setIsCreateRxOpen(false)}
          onSuccess={() => {
            setIsCreateRxOpen(false);
            void loadPrescriptions();
          }}
          preselectedPatient={{
            id: patient.id,
            name: formatPatientDisplayName(patient.name, patient.patient_id),
            phone: patient.phone || undefined,
            gender: patient.gender || undefined,
            date_of_birth: patient.date_of_birth || undefined,
          }}
        />
      )}

      {viewingRx && (
        <ViewPrescriptionModal
          open={Boolean(viewingRx)}
          onClose={() => setViewingRx(null)}
          prescription={viewingRx}
        />
      )}

      {/* Medical Record Document Preview Drawer */}
      <MedicalRecordPreviewDrawer
        record={previewRecord}
        open={Boolean(previewRecord)}
        onClose={() => setPreviewRecord(null)}
      />

      {/* Comprehensive Patient Dossier / Clinical Summary PDF Preview Modal */}
      {patient && (
        <PatientSummaryPdfModal
          isOpen={isSummaryPdfModalOpen}
          onClose={() => setIsSummaryPdfModalOpen(false)}
          patient={patient}
        />
      )}
    </div>
    </ConfigProvider>
  );
}
