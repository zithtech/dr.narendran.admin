import { App } from 'antd';
import {
  Calendar,
  CalendarClock,
  Eye,
  FileText,
  FlaskConical,
  Stethoscope,
  Upload,
  UploadCloud,
  User,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { TwoLineCell } from '../../components/AppointmentListParts';
import { type Column, DataView, type Facet, PrimaryCell } from '../../components/ui/DataView';
import { Modal } from '../../components/ui/Modal';
import { Avatar, Badge, type BadgeTone } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import type { Resource } from '../../hooks/useResource';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { getUploadSizeError, MAX_UPLOAD_SIZE_MB } from '../../utils/uploadLimits';

export interface UpcomingTestItem {
  id: string;
  prescription_id?: string | undefined;
  prescriptionId?: string | undefined;
  patient_id: string;
  patientId?: string | undefined;
  patient_name: string;
  patientName?: string | undefined;
  patient_phone?: string | null | undefined;
  patientPhone?: string | null | undefined;
  patient_email?: string | null | undefined;
  patientEmail?: string | null | undefined;
  patient_gender?: string | null | undefined;
  patientGender?: string | null | undefined;
  patient_dob?: string | null | undefined;
  patientDob?: string | null | undefined;
  doctor_id?: string | undefined;
  doctorId?: string | undefined;
  doctor_name: string;
  doctorName?: string | undefined;
  doctor_specialization?: string | null | undefined;
  doctorSpecialization?: string | null | undefined;
  test_name: string;
  testName?: string | undefined;
  test_category?: string | null | undefined;
  testCategory?: string | null | undefined;
  instructions?: string | null | undefined;
  prescription_date: string;
  prescriptionDate?: string | undefined;
  scheduled_date?: string | null | undefined;
  scheduledDate?: string | null | undefined;
  status: 'Upcoming' | 'Scheduled' | 'In Progress' | 'Pending';
  diagnosis?: string | null | undefined;
  notes?: string | null | undefined;
  lab_id?: string | null | undefined;
  labId?: string | null | undefined;
  lab_name?: string | null | undefined;
  labName?: string | null | undefined;
}

interface RawUpcomingTestPatient {
  id?: string | undefined;
  name?: string | undefined;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  gender?: string | null | undefined;
  dateOfBirth?: string | null | undefined;
}

interface RawUpcomingTestDoctor {
  id?: string | undefined;
  name?: string | undefined;
  specialization?: string | null | undefined;
  specialty?: string | null | undefined;
}

interface RawUpcomingTestLab {
  id?: string | undefined;
  name?: string | undefined;
}

interface RawUpcomingTestRecord {
  id?: string | undefined;
  _id?: string | undefined;
  prescription_id?: string | undefined;
  prescriptionId?: string | undefined;
  patient_id?: string | undefined;
  patientId?: string | undefined;
  patient_name?: string | undefined;
  patientName?: string | undefined;
  patient_phone?: string | null | undefined;
  patientPhone?: string | null | undefined;
  patient_email?: string | null | undefined;
  patientEmail?: string | null | undefined;
  patient_gender?: string | null | undefined;
  patientGender?: string | null | undefined;
  patient_dob?: string | null | undefined;
  patientDob?: string | null | undefined;
  patient?: RawUpcomingTestPatient | undefined;
  doctor_id?: string | undefined;
  doctorId?: string | undefined;
  doctor_name?: string | undefined;
  doctorName?: string | undefined;
  doctor_specialization?: string | null | undefined;
  doctorSpecialization?: string | null | undefined;
  doctor?: RawUpcomingTestDoctor | undefined;
  test_name?: string | undefined;
  testName?: string | undefined;
  test_category?: string | null | undefined;
  testCategory?: string | null | undefined;
  category?: string | null | undefined;
  instructions?: string | null | undefined;
  notes?: string | null | undefined;
  additional_notes?: string | null | undefined;
  prescription_date?: string | undefined;
  prescriptionDate?: string | undefined;
  createdAt?: string | undefined;
  scheduled_date?: string | null | undefined;
  scheduledDate?: string | null | undefined;
  expected_date?: string | null | undefined;
  expectedDate?: string | null | undefined;
  status?: string | undefined;
  diagnosis?: string | null | undefined;
  prescription?:
    | {
        diagnosis?: string | null | undefined;
        additional_notes?: string | null | undefined;
      }
    | undefined;
  lab_id?: string | null | undefined;
  labId?: string | null | undefined;
  lab?: RawUpcomingTestLab | undefined;
  lab_name?: string | null | undefined;
  labName?: string | null | undefined;
}

interface StoredLabUser {
  id?: string;
  name?: string;
}

/** Format ISO date into friendly standard display format (e.g., 19 Nov 2026) */
function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

/** Normalize date to YYYY-MM-DD for comparison */
function toDateOnly(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().split('T')[0] ?? '';
  } catch {
    return '';
  }
}

/** Check if given date matches today in local timezone */
function isDateToday(dateStr?: string | null): boolean {
  if (!dateStr) return false;
  const target = toDateOnly(dateStr);
  const today = toDateOnly(new Date().toISOString());
  return target === today;
}

/** Check if date is tomorrow */
function isDateTomorrow(dateStr?: string | null): boolean {
  if (!dateStr) return false;
  const target = toDateOnly(dateStr);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return target === toDateOnly(tomorrow.toISOString());
}

/** Check if date is within next N days */
function isDateWithinNextDays(dateStr?: string | null, days = 7): boolean {
  if (!dateStr) return false;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const limit = new Date(now);
    limit.setDate(limit.getDate() + days);
    return d >= now && d <= limit;
  } catch {
    return false;
  }
}

/** Status tone mapping for upcoming test badges */
function getStatusTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (s === 'scheduled' || s === 'upcoming') return 'blue';
  if (s === 'in progress' || s === 'in_progress') return 'amber';
  if (s === 'pending') return 'amber';
  return 'blue';
}

/**
 * When a test is due, as one filter value. "Today", "Tomorrow" and "Later this
 * week" together are the next 7 days.
 */
type ScheduleBucket = 'TODAY' | 'TOMORROW' | 'WEEK' | 'LATER' | 'PAST' | 'NONE';

function scheduleBucketOf(dateStr?: string | null): ScheduleBucket {
  if (!dateStr || !toDateOnly(dateStr)) return 'NONE';
  if (isDateToday(dateStr)) return 'TODAY';
  if (isDateTomorrow(dateStr)) return 'TOMORROW';
  if (isDateWithinNextDays(dateStr, 7)) return 'WEEK';
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return new Date(dateStr) < startOfToday ? 'PAST' : 'LATER';
}

const SCHEDULE_LABELS: Record<ScheduleBucket, string> = {
  TODAY: 'Today',
  TOMORROW: 'Tomorrow',
  WEEK: 'Later this week',
  LATER: 'After next 7 days',
  PAST: 'Date passed',
  NONE: 'No date',
};

const STATUS_TABS = ['ALL', 'Scheduled', 'In Progress', 'Pending'] as const;

const FACETS: Facet<UpcomingTestItem>[] = [
  {
    id: 'schedule',
    label: 'Scheduled for',
    allLabel: 'All dates',
    quick: true,
    value: (t) => scheduleBucketOf(t.scheduled_date),
    optionLabel: (v) => SCHEDULE_LABELS[v as ScheduleBucket] ?? v,
    order: ['TODAY', 'TOMORROW', 'WEEK', 'LATER', 'PAST', 'NONE'],
  },
  {
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    quick: true,
    value: (t) => t.test_category,
  },
  {
    id: 'doctor',
    label: 'Doctor',
    allLabel: 'All doctors',
    quick: true,
    value: (t) => t.doctor_name,
  },
];

const COLUMN_GROUPS = [
  { id: 'patient', label: 'Patient details', description: 'Who the test is for.' },
  {
    id: 'order',
    label: 'Test order',
    description: 'What was prescribed, by whom, and when it is due.',
  },
];

/** Sorts by date as text; a missing date goes last. */
const dateSortKey = (dateStr?: string | null) => dateStr ?? '9999-99-99';

const patientSub = (t: UpcomingTestItem) =>
  [`#${t.patient_id}`, t.patient_phone].filter(Boolean).join(' · ');

/** One test in the Cards view; the same build as the Web App's list cards. */
function UpcomingTestCard({
  test: t,
  onOpen,
  onUpload,
}: {
  test: UpcomingTestItem;
  onOpen: () => void;
  onUpload: () => void;
}) {
  const isTodayTest = isDateToday(t.scheduled_date);
  return (
    // The buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={`upcoming-test-card-${t.id}`}
      className="flex w-full min-w-0 cursor-pointer flex-col justify-between space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300"
      onClick={onOpen}
    >
      <div className="min-w-0 space-y-3">
        {/* Header: patient, id, phone, status */}
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={t.patient_name} size={40} />
            <div className="min-w-0">
              <h4
                className="truncate text-xs font-bold text-slate-900 sm:text-sm"
                title={t.patient_name}
              >
                {t.patient_name}
              </h4>
              <div
                className="mt-0.5 truncate text-[11px] text-slate-500"
                title={`Patient ID: ${t.patient_id}`}
              >
                {patientSub(t)}
              </div>
            </div>
          </div>
          <Badge tone={getStatusTone(t.status)}>{t.status}</Badge>
        </div>

        {/* Prescribed test */}
        <div className="min-w-0 text-[11px] text-slate-600">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-slate-900" title={t.test_name}>
              {t.test_name}
            </span>
            {t.test_category && <Badge>{t.test_category}</Badge>}
          </div>
          {t.instructions ? (
            <p className="m-0 mt-1 line-clamp-2 text-slate-500 italic" title={t.instructions}>
              "{t.instructions}"
            </p>
          ) : (
            <p className="m-0 mt-1 text-slate-500">Standard lab protocol</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px] text-slate-600">
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Doctor</span>
            <span className="block truncate font-medium text-slate-800" title={t.doctor_name}>
              {t.doctor_name}
            </span>
            <span className="block truncate text-[10px] text-slate-500">
              {t.doctor_specialization ?? 'Specialist'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Scheduled</span>
            <span className="flex items-center gap-1 font-medium text-slate-800">
              <span className="truncate">{formatDate(t.scheduled_date)}</span>
              {isTodayTest && <Badge tone="blue">Today</Badge>}
            </span>
            <span className="block truncate text-[10px] text-slate-500">
              Prescribed {formatDate(t.prescription_date)}
            </span>
          </div>
        </div>
      </div>

      {/* Footer: actions; clicks here must not open the test. */}
      <div
        role="presentation"
        className="flex min-w-0 items-center justify-between gap-2 border-t border-slate-100 pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          onClick={onOpen}
          title="View test & prescription details"
          aria-label={`View details for ${t.patient_name}`}
        >
          <Eye size={12} aria-hidden="true" />
          <span>Details</span>
        </button>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
          onClick={onUpload}
          title="Upload lab report for patient"
        >
          <UploadCloud size={12} aria-hidden="true" />
          <span>Upload Report</span>
        </button>
      </div>
    </div>
  );
}

/** Normalizes raw incoming test object from API into UpcomingTestItem */
function normalizeUpcomingTestRecord(
  raw: RawUpcomingTestRecord,
  index: number,
): UpcomingTestItem | null {
  const statusRaw = (raw.status ?? 'Upcoming').trim();
  const sLower = statusRaw.toLowerCase();

  // Strict exclusion: completed, cancelled, and uploaded tests are not upcoming
  if (
    sLower === 'completed' ||
    sLower === 'cancelled' ||
    sLower === 'canceled' ||
    sLower === 'uploaded' ||
    sLower === 'rejected'
  ) {
    return null;
  }

  const patientId = raw.patient_id ?? raw.patientId ?? raw.patient?.id ?? `PAT-${1000 + index}`;
  const patientName = raw.patient_name ?? raw.patientName ?? raw.patient?.name ?? 'Unknown Patient';
  const patientPhone = raw.patient_phone ?? raw.patientPhone ?? raw.patient?.phone ?? null;
  const patientEmail = raw.patient_email ?? raw.patientEmail ?? raw.patient?.email ?? null;
  const patientGender = raw.patient_gender ?? raw.patientGender ?? raw.patient?.gender ?? null;
  const patientDob = raw.patient_dob ?? raw.patientDob ?? raw.patient?.dateOfBirth ?? null;

  const doctorId = raw.doctor_id ?? raw.doctorId ?? raw.doctor?.id ?? '';
  const doctorName = raw.doctor_name ?? raw.doctorName ?? raw.doctor?.name ?? 'Attending Physician';
  const doctorSpecialization =
    raw.doctor_specialization ??
    raw.doctorSpecialization ??
    raw.doctor?.specialization ??
    raw.doctor?.specialty ??
    'General Medicine';

  const testName = raw.test_name ?? raw.testName ?? 'Laboratory Test';
  const testCategory =
    raw.test_category ?? raw.testCategory ?? raw.category ?? 'Diagnostic Investigation';

  const prescriptionDate =
    raw.prescription_date ??
    raw.prescriptionDate ??
    raw.createdAt ??
    new Date().toISOString().split('T')[0] ??
    '';

  const scheduledDate =
    raw.scheduled_date ??
    raw.scheduledDate ??
    raw.expected_date ??
    raw.expectedDate ??
    prescriptionDate;

  let normalizedStatus: UpcomingTestItem['status'] = 'Upcoming';
  if (sLower === 'scheduled') {
    normalizedStatus = 'Scheduled';
  } else if (sLower === 'in progress' || sLower === 'in_progress') {
    normalizedStatus = 'In Progress';
  } else if (sLower === 'pending') {
    normalizedStatus = 'Pending';
  }

  return {
    id: String(raw.id ?? raw._id ?? `upcoming-test-${index}`),
    prescription_id: raw.prescription_id ?? raw.prescriptionId,
    patient_id: patientId,
    patient_name: patientName,
    patient_phone: patientPhone,
    patient_email: patientEmail,
    patient_gender: patientGender,
    patient_dob: patientDob,
    doctor_id: doctorId,
    doctor_name: doctorName,
    doctor_specialization: doctorSpecialization,
    test_name: testName,
    test_category: testCategory,
    instructions: raw.instructions ?? raw.notes ?? null,
    prescription_date: prescriptionDate,
    scheduled_date: scheduledDate,
    status: normalizedStatus,
    diagnosis: raw.diagnosis ?? raw.prescription?.diagnosis ?? null,
    notes: raw.notes ?? raw.additional_notes ?? null,
    lab_id: raw.lab_id ?? raw.labId ?? raw.lab?.id ?? null,
    lab_name: raw.lab_name ?? raw.labName ?? raw.lab?.name ?? null,
  };
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function LabUpcomingTestsPage() {
  const { message } = App.useApp();

  // Primary data state
  const [tests, setTests] = useState<UpcomingTestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  // Upload Report Modal State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadingTest, setUploadingTest] = useState<UpcomingTestItem | null>(null);
  const [reportDate, setReportDate] = useState<string>(
    () => new Date().toISOString().split('T')[0] ?? '',
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);

  // Status tab; search, the other filters, sorting and paging live in the DataView.
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('ALL');

  // Selected test for Slide-in Drawer
  const [selectedTest, setSelectedTest] = useState<UpcomingTestItem | null>(null);

  // Authenticated lab identification from session
  const authenticatedLab = useMemo((): StoredLabUser | null => {
    try {
      const stored = localStorage.getItem('labClientLab');
      return stored ? (JSON.parse(stored) as StoredLabUser) : null;
    } catch {
      return null;
    }
  }, []);

  // Fetch upcoming tests with dedicated lab-scoping
  const fetchUpcomingTests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // 1. Primary: dedicated endpoint for authenticated lab's upcoming tests
      const res = await api.get<RawUpcomingTestRecord[] | { tests?: RawUpcomingTestRecord[] }>(
        'lab-portal/upcoming-tests',
      );
      const rawList = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.tests)
          ? res.data.tests
          : [];

      const parsed: UpcomingTestItem[] = [];
      rawList.forEach((item: RawUpcomingTestRecord, idx: number) => {
        // Enforce lab-level scoping: if lab_id is provided in the record, ensure it matches authenticated lab
        const itemLabId = item.lab_id ?? item.labId ?? item.lab?.id;
        if (
          authenticatedLab?.id &&
          itemLabId &&
          String(itemLabId) !== String(authenticatedLab.id)
        ) {
          return;
        }
        const norm = normalizeUpcomingTestRecord(item, idx);
        if (norm) parsed.push(norm);
      });

      // Soonest scheduled first until the user sorts a column.
      parsed.sort((a, b) =>
        dateSortKey(a.scheduled_date).localeCompare(dateSortKey(b.scheduled_date)),
      );
      setTests(parsed);
      setSyncedAt(Date.now());
    } catch (err: unknown) {
      const errorMsg = getErrorMessage(err, 'Failed to retrieve upcoming tests for your lab.');
      setError(errorMsg);
      void message.error(errorMsg);
    } finally {
      setLoading(false);
    }
  }, [authenticatedLab?.id, message]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchUpcomingTests();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchUpcomingTests]);

  const resource = useMemo<Resource<UpcomingTestItem>>(
    () => ({
      items: tests,
      loading,
      error: error ?? '',
      syncedAt,
      refresh: fetchUpcomingTests,
    }),
    [tests, loading, error, syncedAt, fetchUpcomingTests],
  );

  // Statistics calculations
  const stats = useMemo((): StatItem[] => {
    let scheduledToday = 0;
    let inProgress = 0;
    const patientIds = new Set<string>();

    tests.forEach((t) => {
      if (isDateToday(t.scheduled_date)) scheduledToday += 1;
      if (t.status === 'In Progress') inProgress += 1;
      if (t.patient_id) patientIds.add(t.patient_id);
    });

    return [
      {
        id: 'total',
        label: 'Total upcoming tests',
        value: tests.length,
        note: 'Active doctor orders',
        icon: CalendarClock,
      },
      {
        id: 'today',
        label: 'Scheduled today',
        value: scheduledToday,
        note: 'Expected for test today',
        icon: Calendar,
      },
      {
        id: 'in-progress',
        label: 'In progress',
        value: inProgress,
        note: 'Sample processing',
        icon: FlaskConical,
        tone: 'attention',
        onSelect: () =>
          setStatusFilter((current) => (current === 'In Progress' ? 'ALL' : 'In Progress')),
        selected: statusFilter === 'In Progress',
      },
      {
        id: 'patients',
        label: 'Patients awaiting',
        value: patientIds.size,
        note: 'Unique individuals',
        icon: Users,
      },
    ];
  }, [tests, statusFilter]);

  const tabs = STATUS_TABS.map((tab) => ({
    id: tab,
    label: tab === 'ALL' ? 'All Tests' : tab,
    count: tab === 'ALL' ? tests.length : tests.filter((t) => t.status === tab).length,
  }));

  // Trigger Direct Upload Report Modal
  const handleOpenUploadModal = (test: UpcomingTestItem) => {
    setUploadingTest(test);
    setReportDate(new Date().toISOString().split('T')[0] ?? '');
    setSelectedFile(null);
    setNotes('');
    setIsUploadModalOpen(true);
  };

  const handleCloseUploadModal = () => {
    if (uploading) return;
    setIsUploadModalOpen(false);
    setUploadingTest(null);
    setSelectedFile(null);
    setNotes('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const sizeError = getUploadSizeError(file);
      if (sizeError) {
        void message.error(sizeError);
        return;
      }
      setSelectedFile(file);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadingTest) {
      void message.error('No test selected for report upload.');
      return;
    }
    if (!selectedFile) {
      void message.error('Please select a report file to upload (PDF, PNG, JPG).');
      return;
    }

    const patientId = uploadingTest.patient_id;
    if (!patientId) {
      void message.error('Patient record ID is missing.');
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('testName', uploadingTest.test_name);
    formData.append('prescriptionLabTestId', uploadingTest.id);
    if (uploadingTest.prescription_id) {
      formData.append('prescriptionId', uploadingTest.prescription_id);
    }
    if (uploadingTest.patient_phone) {
      formData.append('patientPhone', uploadingTest.patient_phone);
    }
    if (uploadingTest.patient_name) {
      formData.append('patientName', uploadingTest.patient_name);
    }
    if (reportDate) {
      formData.append('reportDate', reportDate);
    }
    if (notes.trim()) {
      formData.append('notes', notes.trim());
    }

    setUploading(true);
    try {
      await api.post(`lab-portal/patients/${encodeURIComponent(patientId)}/reports`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      void message.success(`Report for "${uploadingTest.test_name}" uploaded successfully!`);
      handleCloseUploadModal();
      if (selectedTest?.id === uploadingTest.id) {
        setSelectedTest(null);
      }
      void fetchUpcomingTests();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to upload report.'));
    } finally {
      setUploading(false);
    }
  };

  const columns: Column<UpcomingTestItem>[] = [
    {
      id: 'patient',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      sort: (t) => t.patient_name.toLowerCase(),
      exportAs: [
        { header: 'Patient ID', value: (t) => t.patient_id },
        { header: 'Patient Name', value: (t) => t.patient_name },
        { header: 'Patient Phone', value: (t) => t.patient_phone ?? '' },
      ],
      cell: (t) => (
        <PrimaryCell name={t.patient_name} sub={patientSub(t)} onOpen={() => setSelectedTest(t)} />
      ),
    },
    {
      id: 'test',
      header: 'Prescribed test',
      group: 'order',
      hideable: false,
      sort: (t) => t.test_name.toLowerCase(),
      exportAs: [
        { header: 'Test Name', value: (t) => t.test_name },
        { header: 'Test Category', value: (t) => t.test_category ?? '' },
        { header: 'Clinical Instructions', value: (t) => t.instructions ?? '' },
      ],
      cell: (t) => (
        <div className="max-w-64 min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="truncate" style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
              {t.test_name}
            </span>
            {t.test_category && <Badge>{t.test_category}</Badge>}
          </div>
          <div className="ui-cell-sub truncate italic" title={t.instructions ?? undefined}>
            {t.instructions ? `"${t.instructions}"` : 'Standard lab protocol'}
          </div>
        </div>
      ),
    },
    {
      id: 'doctor',
      header: 'Prescribing doctor',
      group: 'order',
      sort: (t) => t.doctor_name.toLowerCase(),
      exportAs: [
        { header: 'Doctor Name', value: (t) => t.doctor_name },
        { header: 'Doctor Specialization', value: (t) => t.doctor_specialization ?? '' },
      ],
      cell: (t) => (
        <TwoLineCell main={t.doctor_name} sub={t.doctor_specialization ?? 'Clinical Specialist'} />
      ),
    },
    {
      id: 'prescription_date',
      header: 'Prescription date',
      group: 'order',
      hideBelow: 'lg',
      sort: (t) => dateSortKey(t.prescription_date),
      exportValue: (t) => t.prescription_date,
      cell: (t) => <span className="whitespace-nowrap">{formatDate(t.prescription_date)}</span>,
    },
    {
      id: 'scheduled_date',
      header: 'Scheduled date',
      group: 'order',
      sort: (t) => dateSortKey(t.scheduled_date),
      exportValue: (t) => t.scheduled_date ?? '',
      cell: (t) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span>{formatDate(t.scheduled_date)}</span>
          {isDateToday(t.scheduled_date) && <Badge tone="blue">Today</Badge>}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'order',
      sort: (t) => t.status,
      exportValue: (t) => t.status,
      cell: (t) => <Badge tone={getStatusTone(t.status)}>{t.status}</Badge>,
    },
  ];

  return (
    <>
      <DataView
        accent="teal"
        layout="workspace"
        prefsKey="lab-client-upcoming-tests"
        canCreate={false}
        canUpdate
        canDelete={false}
        title="Upcoming Tests"
        titleTag="Doctor Prescribed"
        subtitle="Laboratory investigations prescribed by doctors assigned to your diagnostic facility awaiting testing and report creation."
        icon={CalendarClock}
        noun="upcoming test"
        nounPlural="upcoming tests"
        resource={resource}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          error && !syncedAt ? null : (
            <StatStrip label="Upcoming tests summary" items={stats} loading={!syncedAt} />
          )
        }
        columnGroups={COLUMN_GROUPS}
        tabs={tabs}
        activeTab={statusFilter}
        onTabChange={(id) => setStatusFilter(id as (typeof STATUS_TABS)[number])}
        tabFilter={(t, tab) => t.status === tab}
        searchPlaceholder="Search patient, ID, doctor, test..."
        searchFields={(t) => [t.patient_name, t.patient_id, t.test_name, t.doctor_name]}
        facets={FACETS}
        columns={columns}
        exportLabel="Export List"
        nameOf={(t) => `${t.test_name} for ${t.patient_name}`}
        onRowClick={(t) => setSelectedTest(t)}
        activeId={selectedTest?.id ?? null}
        emptyTitle="No upcoming tests for your lab"
        emptyHint="When doctors prescribe laboratory tests and assign them to your lab, they will appear here."
        minTableWidth={820}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(t) => (
          <UpcomingTestCard
            key={t.id}
            test={t}
            onOpen={() => setSelectedTest(t)}
            onUpload={() => handleOpenUploadModal(t)}
          />
        )}
        rowActions={(t) => (
          <button
            type="button"
            className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenUploadModal(t);
            }}
            aria-label={`Upload report for ${t.patient_name}`}
            title="Upload lab report for patient"
          >
            <UploadCloud size={14} aria-hidden="true" />
          </button>
        )}
      />

      {/* ── Slide-in Right Drawer: View Test Details ── */}
      <Modal
        open={Boolean(selectedTest)}
        onClose={() => setSelectedTest(null)}
        variant="drawer"
        size="xl"
        title="Upcoming Test Details"
        description="Prescription order and diagnostic investigation requirements"
      >
        {selectedTest && (
          <div className="space-y-4 overflow-y-auto p-5 sm:p-6">
            {/* Status Banner */}
            <div className="flex items-center justify-between rounded-lg border border-slate-200/90 bg-slate-50/70 p-3">
              <div className="flex items-center gap-2">
                <Badge tone={getStatusTone(selectedTest.status)}>{selectedTest.status}</Badge>
                <span className="text-xs font-semibold text-slate-800">
                  {selectedTest.test_name}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[11px] text-slate-500">Expected Date</span>
                <span className="text-xs font-bold text-slate-900">
                  {formatDate(selectedTest.scheduled_date)}
                </span>
              </div>
            </div>

            {/* Patient Information Section */}
            <div className="space-y-3 rounded-lg border border-slate-200/90 bg-white p-3.5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                <User size={13} className="text-slate-400" />
                <span>Patient Demographics</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="block text-[11px] text-slate-400">Full Name</span>
                  <span className="font-semibold text-slate-900">{selectedTest.patient_name}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Patient ID</span>
                  <span className="font-mono font-medium text-slate-800">
                    #{selectedTest.patient_id}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Contact Number</span>
                  <span className="font-medium text-slate-800">
                    {selectedTest.patient_phone ?? 'Not provided'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Gender & DOB</span>
                  <span className="font-medium text-slate-800">
                    {selectedTest.patient_gender ?? '—'}
                    {selectedTest.patient_dob ? ` • ${selectedTest.patient_dob}` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* Prescribing Doctor Section */}
            <div className="space-y-3 rounded-lg border border-slate-200/90 bg-white p-3.5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                <Stethoscope size={13} className="text-slate-400" />
                <span>Prescribing Physician</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="block text-[11px] text-slate-400">Doctor Name</span>
                  <span className="font-semibold text-slate-900">{selectedTest.doctor_name}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Specialization</span>
                  <span className="font-medium text-slate-800">
                    {selectedTest.doctor_specialization ?? 'General Medicine'}
                  </span>
                </div>
              </div>
            </div>

            {/* Prescribed Test Details */}
            <div className="space-y-3 rounded-lg border border-slate-200/90 bg-white p-3.5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                <FlaskConical size={13} className="text-slate-400" />
                <span>Investigation Details</span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Test Category</span>
                  <span className="font-semibold text-slate-800">
                    {selectedTest.test_category ?? 'General Diagnostic'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Prescription Date</span>
                  <span className="font-medium text-slate-800">
                    {formatDate(selectedTest.prescription_date)}
                  </span>
                </div>
                {selectedTest.instructions && (
                  <div className="mt-2.5 rounded-lg border border-amber-200/70 bg-amber-50/80 p-2.5 text-amber-900">
                    <span className="mb-0.5 block text-[11px] font-bold tracking-wider text-amber-800 uppercase">
                      Doctor's Clinical Instructions:
                    </span>
                    <p className="text-xs leading-relaxed italic">"{selectedTest.instructions}"</p>
                  </div>
                )}
              </div>
            </div>

            {/* Prescription Clinical Notes */}
            {(selectedTest.diagnosis ?? selectedTest.notes) && (
              <div className="space-y-2 rounded-lg border border-slate-200/90 bg-white p-3.5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  <FileText size={13} className="text-slate-400" />
                  <span>Clinical Prescription Notes</span>
                </div>
                {selectedTest.diagnosis && (
                  <div className="text-xs">
                    <span className="block text-[11px] text-slate-400">Diagnosis</span>
                    <span className="font-medium text-slate-800">{selectedTest.diagnosis}</span>
                  </div>
                )}
                {selectedTest.notes && (
                  <div className="text-xs">
                    <span className="block text-[11px] text-slate-400">Additional Notes</span>
                    <span className="leading-relaxed text-slate-700">{selectedTest.notes}</span>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons in Drawer */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => setSelectedTest(null)}
                className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedTest;
                  if (target) {
                    handleOpenUploadModal(target);
                  }
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
              >
                <UploadCloud size={13} />
                <span>Upload Lab Report</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Direct Upload Report Modal ── */}
      <Modal
        open={isUploadModalOpen && Boolean(uploadingTest)}
        onClose={handleCloseUploadModal}
        title={
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600">
              <UploadCloud size={16} />
            </div>
            <span>Upload Test Report</span>
          </div>
        }
        description={
          uploadingTest ? (
            <span>
              Patient:{' '}
              <strong className="font-semibold text-slate-800">{uploadingTest.patient_name}</strong>
              {uploadingTest.patient_phone ? ` (${uploadingTest.patient_phone})` : ''}
            </span>
          ) : undefined
        }
        size="md"
      >
        <form
          onSubmit={(e) => {
            void handleUploadSubmit(e);
          }}
          className="space-y-3.5 p-4 text-xs sm:p-5"
        >
          {/* Prescribed Test Info Badge */}
          {uploadingTest && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200/90 bg-slate-50/70 p-3 text-xs">
              <div>
                <span className="text-[11px] font-medium text-slate-500">
                  Doctor Prescribed Test
                </span>
                <div className="mt-0.5 text-xs font-bold text-slate-900">
                  {uploadingTest.test_name}
                </div>
                {uploadingTest.instructions && (
                  <p className="mt-1 text-[11px] text-slate-600 italic">
                    Note: {uploadingTest.instructions}
                  </p>
                )}
              </div>
              <div className="ml-3 shrink-0 text-right text-[11px] text-slate-500">
                <div>Prescribed by</div>
                <div className="font-semibold text-slate-800">
                  {uploadingTest.doctor_name || 'Dr. Narendran'}
                </div>
                <div className="text-[10px] text-slate-400">{uploadingTest.prescription_date}</div>
              </div>
            </div>
          )}

          {/* Report Date */}
          <div>
            <label
              htmlFor="reportDateInput"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Report Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="reportDateInput"
              type="date"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
              className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 shadow-2xs focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
              required
            />
          </div>

          {/* File Upload Zone */}
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-700">
              Report Document (PDF, PNG, JPG) <span className="text-rose-500">*</span>
            </span>
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/50 p-4 text-center transition-colors hover:border-blue-500">
              <input
                type="file"
                id="reportFileInput"
                onChange={handleFileChange}
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                className="hidden"
              />
              {selectedFile ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText size={18} className="shrink-0 text-blue-600" />
                    <div className="min-w-0 text-left">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {selectedFile.name}
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {formatFileSize(selectedFile.size)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="cursor-pointer rounded p-1 text-slate-400 hover:text-rose-600"
                    title="Remove file"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="reportFileInput"
                  className="flex cursor-pointer flex-col items-center justify-center space-y-1.5 py-1"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                    <Upload size={15} />
                  </div>
                  <div className="text-xs font-semibold text-slate-700">
                    Click to browse or drop report file here
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    Supported: PDF, JPG, PNG (Max {MAX_UPLOAD_SIZE_MB}MB)
                  </p>
                </label>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="reportNotesInput"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Notes / Observations (Optional)
            </label>
            <textarea
              id="reportNotesInput"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="e.g. Test completed successfully, values within standard range..."
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder-slate-400 shadow-2xs focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={handleCloseUploadModal}
              disabled={uploading}
              className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <UploadCloud size={13} />
                  <span>Upload Report</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
