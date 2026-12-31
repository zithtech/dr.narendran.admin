import { App } from 'antd';
import {
  Calendar,
  CalendarCheck,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  Files,
  FileText,
  FlaskConical,
  type LucideIcon,
  Mail,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router';

import { RecordAction, RecordCard, TwoLineCell } from '../../components/RecordCard';
import type { ColumnGroup } from '../../components/ui/ColumnsPanel';
import { CopyableCode } from '../../components/ui/CopyableCode';
import {
  type Column,
  DataView,
  type DataViewTab,
  type Facet,
  type RowGrouping,
} from '../../components/ui/DataView';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { Avatar, Badge, cx } from '../../components/ui/primitives';
import { phoneRow, ProfileDrawer, ProfileSection } from '../../components/ui/ProfileDrawer';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import { filled, formatDate, monthKey, monthLabel, titleCase } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { isProtectedFileUrl, openFile } from '../../utils/fileUrl';
import { getUploadSizeError, MAX_UPLOAD_SIZE_MB } from '../../utils/uploadLimits';

interface PatientSummary {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  bloodGroup?: string | null;
  address?: string | null;
}

interface LabReport {
  id: string;
  prescriptionLabTestId?: string | null;
  patientId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  reportDate: string;
  documentUrl: string;
  notes?: string | null;
  uploadedBy: 'LAB' | 'PATIENT';
  uploadedById: string;
  uploaderName?: string;
  isExternal: boolean;
  testName: string;
  createdAt: string;
  updatedAt: string;
}

interface RequiredTest {
  id: string;
  prescriptionId: string;
  patientId: string;
  labTestId?: string | null;
  testName: string;
  instructions?: string | null;
  prescriptionDate?: string | null;
  doctorName?: string | null;
  doctorSpecialization?: string | null;
  status: 'Uploaded' | 'Pending';
  reportsCount: number;
  reports?: LabReport[];
  createdAt: string;
}

/** A patient with lab tests prescribed for this lab, as `lab-portal/patients-with-tests` lists them. */
interface LabPatient extends PatientSummary {
  testCount: number;
  pendingCount: number;
  lastPrescribedAt: string;
}

interface TestsAndReportsResponse {
  patient?: PatientSummary | null;
  requiredTests?: RequiredTest[];
}

interface StoredLabUserRef {
  id?: string;
  username?: string;
}

interface StoredLabRef {
  id?: string;
}

type StatusTab = 'all' | 'pending' | 'uploaded' | 'files' | 'this-month' | 'by-doctor';

const MAX_RECENT_PATIENTS = 10;
const DEFAULT_DOCTOR = 'Dr. Narendran';

function getRecentStorageKey(): string {
  try {
    const userStr = localStorage.getItem('labClientUser');
    if (userStr) {
      const user = JSON.parse(userStr) as StoredLabUserRef;
      if (typeof user?.id === 'string' && user.id) return `lab_recent_patients_user_${user.id}`;
      if (typeof user?.username === 'string' && user.username)
        return `lab_recent_patients_user_${user.username}`;
    }
    const labStr = localStorage.getItem('labClientLab');
    if (labStr) {
      const lab = JSON.parse(labStr) as StoredLabRef;
      if (typeof lab?.id === 'string' && lab.id) return `lab_recent_patients_lab_${lab.id}`;
    }
  } catch {
    // fallback
  }
  return 'lab_recent_patients_default';
}

function loadRecentPatientsFromStorage(): PatientSummary[] {
  try {
    const key = getRecentStorageKey();
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (p): p is PatientSummary =>
          typeof p === 'object' &&
          p !== null &&
          'id' in p &&
          typeof (p as { id: unknown }).id === 'string' &&
          'name' in p &&
          typeof (p as { name: unknown }).name === 'string',
      );
    }
  } catch {
    return [];
  }
  return [];
}

function saveRecentPatientsToStorage(patients: PatientSummary[]): void {
  try {
    const key = getRecentStorageKey();
    localStorage.setItem(key, JSON.stringify(patients.slice(0, MAX_RECENT_PATIENTS)));
  } catch {
    // ignore storage quota errors safely
  }
}

/** Pre-signed links open as normal links; files behind the API need the Authorization header. */
function openReportFile(e: React.MouseEvent<HTMLAnchorElement>, report: LabReport): void {
  // The row opens the details drawer; a click on the file only opens the file.
  e.stopPropagation();
  if (!isProtectedFileUrl(report.documentUrl)) return;
  e.preventDefault();
  void openFile(report.documentUrl, report.fileName);
}

/** Opens a report from the drawer: protected files through the API, others in a new tab. */
function viewReportFile(report: LabReport): void {
  if (isProtectedFileUrl(report.documentUrl)) {
    void openFile(report.documentUrl, report.fileName);
  } else {
    window.open(report.documentUrl, '_blank', 'noopener,noreferrer');
  }
}

// Format file size helper
function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** A date the way the Web App writes it; text the browser cannot read stays as it is. */
function showDate(value: string): string {
  return Number.isNaN(new Date(value).getTime()) ? value : formatDate(value);
}

const isDone = (t: RequiredTest) =>
  t.status === 'Uploaded' || Boolean(t.reports && t.reports.length > 0);
const hasFiles = (t: RequiredTest) => (t.reports?.length ?? 0) > 0;
/** A report file of the test was added in the month of `monthKey` (YYYY-MM). */
const uploadedIn = (t: RequiredTest, monthKey: string) =>
  (t.reports ?? []).some((r) => r.createdAt?.startsWith(monthKey));
const firstReport = (t: RequiredTest) => (t.reports && t.reports.length > 0 ? t.reports[0] : null);
const doctorOf = (t: RequiredTest) => t.doctorName ?? DEFAULT_DOCTOR;

const StatusBadge = ({ test }: { test: RequiredTest }) =>
  isDone(test) ? (
    <Badge tone="green">Report Uploaded</Badge>
  ) : (
    <Badge tone="amber">Pending Upload</Badge>
  );

const FACETS: Facet<RequiredTest>[] = [
  {
    id: 'doctor',
    label: 'Prescribing doctor',
    allLabel: 'All doctors',
    quick: true,
    value: doctorOf,
  },
  {
    id: 'month',
    label: 'Prescribed',
    allLabel: 'All months',
    value: (t) => monthKey(t.prescriptionDate ?? t.createdAt),
    optionLabel: monthLabel,
    sortBy: 'value-desc',
  },
];

const COLUMN_GROUPS: ColumnGroup[] = [
  { id: 'test', label: 'Test', description: 'What was prescribed and its report.' },
  { id: 'prescription', label: 'Prescription', description: 'Who prescribed it and when.' },
];

function Detail({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <span className="flex max-w-full min-w-0 items-center gap-1 sm:max-w-80" title={children}>
      <Icon size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
      <span className="truncate">{children}</span>
    </span>
  );
}

export default function LabReportsPage() {
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  // Search & Patient Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PatientSummary[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Active Patient Details & Tests
  const [selectedPatient, setSelectedPatient] = useState<PatientSummary | null>(null);
  const [requiredTests, setRequiredTests] = useState<RequiredTest[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [statusTab, setStatusTab] = useState<StatusTab>('all');

  // View Modal State
  const [viewingTest, setViewingTest] = useState<RequiredTest | null>(null);

  // Upload Modal State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [activeTest, setActiveTest] = useState<RequiredTest | null>(null);
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().split('T')[0] ?? '');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Delete Confirmation State
  const [deletingReport, setDeletingReport] = useState<LabReport | null>(null);

  // The lab's patients with prescribed tests: the page opens on the first of them.
  const [labPatients, setLabPatients] = useState<LabPatient[]>([]);
  const [labPatientsLoading, setLabPatientsLoading] = useState(true);
  const [labPatientsError, setLabPatientsError] = useState('');
  const autoPicked = useRef(false);
  // The patient of the address, read by the loader below without reloading on each change.
  const linkedPatientId = useRef<string | null>(searchParams.get('patientId'));
  useEffect(() => {
    linkedPatientId.current = searchParams.get('patientId');
  }, [searchParams]);

  // Recently Searched Patients State
  const [recentPatients, setRecentPatients] = useState<PatientSummary[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);

  // Load recent patients on mount
  useEffect(() => {
    try {
      const stored = loadRecentPatientsFromStorage();
      setRecentPatients(stored);
    } finally {
      setRecentLoading(false);
    }
  }, []);

  // Record a patient in the recent searches list
  const recordRecentPatient = useCallback((patient: PatientSummary) => {
    setRecentPatients((prev) => {
      const filtered = prev.filter((p) => p.id !== patient.id);
      const updated = [patient, ...filtered].slice(0, MAX_RECENT_PATIENTS);
      saveRecentPatientsToStorage(updated);
      return updated;
    });
  }, []);

  const handleClearRecentPatients = () => {
    try {
      const key = getRecentStorageKey();
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
    setRecentPatients([]);
  };

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Search Patients API debounce
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return;
    }

    const timer = setTimeout(() => {
      void (async () => {
        try {
          setSearchLoading(true);
          const res = await api.get<PatientSummary[]>('lab-portal/patients/search', {
            params: { query: trimmed },
          });
          setSearchResults(Array.isArray(res.data) ? res.data : []);
          setShowDropdown(true);
        } catch (err: unknown) {
          console.error('Patient search error:', err);
        } finally {
          setSearchLoading(false);
        }
      })();
    }, 280);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // The patient on screen, and the latest request: an answer that comes after another
  // patient was chosen is dropped, so tests are never shown under the wrong name.
  const shownPatientId = useRef<string | null>(null);
  const latestRequest = useRef(0);

  /** Shows a patient. Anything open for the one before (an upload above all) is closed. */
  const showPatient = useCallback((patient: PatientSummary | null) => {
    const id = patient?.id ?? null;
    if (shownPatientId.current !== id) {
      shownPatientId.current = id;
      setRequiredTests([]);
      setSyncedAt(null);
      setIsUploadModalOpen(false);
      setActiveTest(null);
      setSelectedFile(null);
      setViewingTest(null);
      setDeletingReport(null);
    }
    setSelectedPatient(patient);
  }, []);

  // Load patient data when selected
  const loadPatientTestsAndReports = useCallback(
    async (patientId: string) => {
      latestRequest.current += 1;
      const request = latestRequest.current;
      try {
        setLoadingData(true);
        const res = await api.get<TestsAndReportsResponse>(
          `lab-portal/patients/${patientId}/tests-and-reports`,
        );
        if (request !== latestRequest.current) return;
        if (res.data) {
          showPatient(res.data.patient ?? null);
          if (res.data.patient) {
            recordRecentPatient(res.data.patient);
          }
          setRequiredTests(Array.isArray(res.data.requiredTests) ? res.data.requiredTests : []);
          setSyncedAt(Date.now());
        }
      } catch (err: unknown) {
        if (request !== latestRequest.current) return;
        void message.error(getErrorMessage(err, 'Failed to fetch patient records.'));
      } finally {
        if (request === latestRequest.current) setLoadingData(false);
      }
    },
    [message, recordRecentPatient, showPatient],
  );

  // Deep-link loading via ?patientId=...
  useEffect(() => {
    const paramId = searchParams.get('patientId');
    if (paramId && selectedPatient?.id !== paramId) {
      const timer = setTimeout(() => {
        void loadPatientTestsAndReports(paramId);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [searchParams, selectedPatient?.id, loadPatientTestsAndReports]);

  /**
   * Loads the lab's patients with prescribed tests. The first time, when no patient
   * is chosen in the address, it opens the first of them (one with tests still
   * waiting for a report, else the latest prescribed), so the page shows data
   * straight away instead of an empty search.
   */
  const loadLabPatients = useCallback(async () => {
    try {
      const res = await api.get<LabPatient[]>('lab-portal/patients-with-tests');
      const list = Array.isArray(res.data) ? res.data : [];
      setLabPatients(list);
      setLabPatientsError('');
      const first = list[0];
      if (!autoPicked.current && first) {
        autoPicked.current = true;
        if (!linkedPatientId.current) {
          // The deep-link effect above loads the patient's tests.
          setSearchParams({ patientId: first.id }, { replace: true });
        }
      }
    } catch (err: unknown) {
      setLabPatientsError(
        getErrorMessage(err, 'Could not load the patients with prescribed tests.'),
      );
    } finally {
      setLabPatientsLoading(false);
    }
  }, [setSearchParams]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list once; its state is set when the answer comes.
    void loadLabPatients();
  }, [loadLabPatients]);

  // Handle select patient
  const handleSelectPatient = (patient: PatientSummary) => {
    recordRecentPatient(patient);
    showPatient(patient);
    setShowDropdown(false);
    setSearchQuery(patient.name || (patient.phone ?? patient.id));
    setSearchParams({ patientId: patient.id });
    void loadPatientTestsAndReports(patient.id);
  };

  // Clear selected patient
  const handleClearPatient = () => {
    latestRequest.current += 1; // An answer still on its way must not open the patient again.
    setLoadingData(false);
    showPatient(null);
    setSearchQuery('');
    setSearchParams({});
  };

  // Open Upload Modal for a specific prescribed test
  const openUploadModal = (test: RequiredTest) => {
    setActiveTest(test);
    setReportDate(new Date().toISOString().split('T')[0] ?? '');
    setNotes('');
    setSelectedFile(null);
    setIsUploadModalOpen(true);
  };

  // Handle file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      const sizeError = getUploadSizeError(file);
      if (sizeError) {
        void message.error(sizeError);
        return;
      }
      setSelectedFile(file);
    }
  };

  // Submit Upload Form
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient || !activeTest) {
      void message.error('No patient or test selected.');
      return;
    }
    if (!selectedFile) {
      void message.error('Please select a report file to upload (PDF, PNG, JPG).');
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('testName', activeTest.testName);
    formData.append('prescriptionLabTestId', activeTest.id);
    if (reportDate) {
      formData.append('reportDate', reportDate);
    }
    if (notes.trim()) {
      formData.append('notes', notes.trim());
    }

    setUploading(true);
    try {
      await api.post(`lab-portal/patients/${selectedPatient.id}/reports`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      void message.success(`Report for "${activeTest.testName}" uploaded successfully!`);
      // Unless another patient was opened meanwhile.
      if (shownPatientId.current === selectedPatient.id) {
        setIsUploadModalOpen(false);
        setActiveTest(null);
        void loadPatientTestsAndReports(selectedPatient.id);
      }
      void loadLabPatients();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to upload report.'));
    } finally {
      setUploading(false);
    }
  };

  // Delete Lab Report
  const handleDeleteReport = async () => {
    if (!deletingReport || !selectedPatient) return;

    try {
      await api.delete(`lab-portal/reports/${deletingReport.id}`);
      void message.success('Lab report deleted successfully.');
      if (shownPatientId.current === selectedPatient.id) {
        setDeletingReport(null);
        void loadPatientTestsAndReports(selectedPatient.id);
      }
      void loadLabPatients();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to delete report.'));
    }
  };

  // ── Figures and tabs ──
  const uploadedCount = requiredTests.filter(isDone).length;
  const pendingCount = requiredTests.length - uploadedCount;
  const fileCount = requiredTests.reduce((n, t) => n + (t.reports?.length ?? 0), 0);
  const hasPatient = Boolean(selectedPatient);
  const doctorCount = new Set(requiredTests.map(doctorOf)).size;
  const monthKey = new Date().toISOString().slice(0, 7);
  const testsWithFiles = requiredTests.filter(hasFiles).length;
  const testsThisMonth = requiredTests.filter((t) => uploadedIn(t, monthKey)).length;
  const filesThisMonth = requiredTests.reduce(
    (n, t) => n + (t.reports ?? []).filter((r) => r.createdAt?.startsWith(monthKey)).length,
    0,
  );

  const stats = useMemo<StatItem[]>(() => {
    const value = (n: number) => (hasPatient ? n : null);
    const share = (n: number) =>
      hasPatient
        ? `${requiredTests.length ? Math.round((n / requiredTests.length) * 100) : 0}% of tests`
        : 'Select a patient';
    return [
      {
        id: 'tests',
        label: 'Prescribed tests',
        value: value(requiredTests.length),
        note: hasPatient ? 'Ordered by the doctor' : 'Select a patient',
        icon: ClipboardList,
        onSelect: () => setStatusTab('all'),
        selected: hasPatient && statusTab === 'all',
      },
      {
        id: 'uploaded',
        label: 'Reports uploaded',
        value: value(uploadedCount),
        note: share(uploadedCount),
        icon: FileText,
        onSelect: () => setStatusTab('uploaded'),
        selected: statusTab === 'uploaded',
      },
      {
        id: 'pending',
        label: 'Pending upload',
        value: value(pendingCount),
        note: hasPatient ? 'Prescribed, nothing uploaded' : 'Select a patient',
        icon: Clock,
        tone: 'attention',
        onSelect: () => setStatusTab('pending'),
        selected: statusTab === 'pending',
      },
      {
        id: 'files',
        label: 'Report files',
        value: value(fileCount),
        note: hasPatient ? 'Files on record' : 'Select a patient',
        icon: Files,
        onSelect: () => setStatusTab('files'),
        selected: statusTab === 'files',
      },
      {
        id: 'this-month',
        label: 'Uploaded this month',
        value: value(filesThisMonth),
        note: hasPatient ? 'Report files added' : 'Select a patient',
        icon: CalendarCheck,
        onSelect: () => setStatusTab('this-month'),
        selected: statusTab === 'this-month',
      },
      {
        id: 'doctors',
        label: 'Prescribing doctors',
        value: value(doctorCount),
        note: hasPatient ? 'Ordered these tests' : 'Select a patient',
        icon: Stethoscope,
        onSelect: () => setStatusTab('by-doctor'),
        selected: statusTab === 'by-doctor',
      },
    ];
  }, [
    hasPatient,
    requiredTests.length,
    uploadedCount,
    pendingCount,
    fileCount,
    filesThisMonth,
    doctorCount,
    statusTab,
  ]);

  const tabs: DataViewTab[] = [
    { id: 'all', label: 'All Tests', count: requiredTests.length },
    { id: 'pending', label: 'Pending Upload', count: pendingCount },
    { id: 'uploaded', label: 'Report Uploaded', count: uploadedCount },
    { id: 'files', label: 'With Report Files', count: testsWithFiles },
    { id: 'this-month', label: 'Uploaded This Month', count: testsThisMonth },
    { id: 'by-doctor', label: 'By Doctor', count: doctorCount },
  ];

  // Grouped under each prescribing doctor; rows arrive in doctor order for the groups.
  const byDoctor = statusTab === 'by-doctor';
  const listedTests = useMemo(
    () =>
      byDoctor
        ? [...requiredTests].sort((a, b) => doctorOf(a).localeCompare(doctorOf(b)))
        : requiredTests,
    [byDoctor, requiredTests],
  );
  const doctorGrouping = useMemo<RowGrouping<RequiredTest>>(
    () => ({
      idOf: doctorOf,
      labelOf: (name) => name,
      collapsible: true,
      heading: (name) => {
        const count = requiredTests.filter((t) => doctorOf(t) === name).length;
        return (
          <span className="flex min-w-0 items-center gap-2 text-xs">
            <Stethoscope size={13} className="shrink-0 text-teal-600" aria-hidden="true" />
            <span className="truncate font-semibold text-slate-900">{name}</span>
            <span className="shrink-0 text-slate-500">
              {count} {count === 1 ? 'test' : 'tests'}
            </span>
          </span>
        );
      },
    }),
    [requiredTests],
  );

  // ── Table ──
  const columns: Column<RequiredTest>[] = [
    {
      id: 'test',
      header: 'Prescribed Lab Test',
      group: 'test',
      hideable: false,
      sort: (t) => t.testName.toLowerCase(),
      exportValue: (t) => t.testName,
      cell: (t) => (
        <TwoLineCell
          main={t.testName}
          sub={t.prescriptionDate ? `Prescribed ${showDate(t.prescriptionDate)}` : undefined}
          className="max-w-56 2xl:max-w-72"
        />
      ),
    },
    {
      id: 'doctor',
      header: 'Prescribing Doctor',
      group: 'prescription',
      sort: (t) => doctorOf(t).toLowerCase(),
      exportAs: [
        { header: 'Prescribing Doctor', value: doctorOf },
        { header: 'Specialization', value: (t) => t.doctorSpecialization },
      ],
      cell: (t) => <TwoLineCell main={doctorOf(t)} sub={t.doctorSpecialization} />,
    },
    {
      id: 'prescriptionDate',
      header: 'Prescription Date',
      group: 'prescription',
      hideBelow: 'xl',
      sort: (t) => t.prescriptionDate ?? t.createdAt,
      exportValue: (t) => t.prescriptionDate,
      cell: (t) =>
        t.prescriptionDate ? (
          <span className="font-medium whitespace-nowrap text-slate-900">
            {showDate(t.prescriptionDate)}
          </span>
        ) : (
          <span className="ui-muted">Not specified</span>
        ),
    },
    {
      id: 'instructions',
      header: 'Instructions',
      group: 'prescription',
      hideBelow: 'lg',
      sort: (t) => (t.instructions ?? '').toLowerCase(),
      exportValue: (t) => t.instructions,
      cell: (t) => <TwoLineCell main={t.instructions} empty="None" />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'test',
      sort: (t) => (isDone(t) ? 1 : 0),
      exportValue: (t) => (isDone(t) ? 'Report Uploaded' : 'Pending Upload'),
      cell: (t) => <StatusBadge test={t} />,
    },
    {
      id: 'report',
      header: 'Uploaded Report File',
      group: 'test',
      sort: (t) => firstReport(t)?.fileName.toLowerCase() ?? '',
      exportAs: [
        { header: 'Report File', value: (t) => firstReport(t)?.fileName },
        { header: 'Report Date', value: (t) => firstReport(t)?.reportDate },
      ],
      cell: (t) => {
        const uploadedReport = firstReport(t);
        if (!uploadedReport) return <span className="ui-muted">Not yet uploaded</span>;
        return (
          <div className="flex max-w-xs items-center gap-2">
            <Paperclip size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <a
                href={uploadedReport.documentUrl}
                onClick={(e) => openReportFile(e, uploadedReport)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-[170px] items-center gap-1 truncate text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                title={uploadedReport.fileName}
              >
                <span className="truncate">{uploadedReport.fileName}</span>
                <ExternalLink size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              </a>
              <div className="ui-cell-sub flex items-center gap-1.5">
                <span>{formatFileSize(uploadedReport.fileSize)}</span>
                {uploadedReport.reportDate && <span>· {showDate(uploadedReport.reportDate)}</span>}
              </div>
            </div>

            {uploadedReport.uploadedBy === 'LAB' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDeletingReport(uploadedReport);
                }}
                className="ui-tap inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                title="Delete uploaded report file"
                aria-label="Delete report"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const uploadButton = (t: RequiredTest) => {
    const done = isDone(t);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openUploadModal(t);
        }}
        className={cx(
          'ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-semibold whitespace-nowrap transition-colors',
          done
            ? 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700'
            : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100',
        )}
        aria-label={`${done ? 'Re-upload' : 'Upload'} report for ${t.testName}`}
      >
        <Upload size={12} aria-hidden="true" />
        {done ? 'Re-upload' : 'Upload Report'}
      </button>
    );
  };

  // ── Patient picker (page action) ──
  const patientPicker = (
    <div className="relative w-56 shrink-0 sm:w-72" ref={searchContainerRef}>
      <Search
        size={13}
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => {
          const val = e.target.value;
          setSearchQuery(val);
          if (!val.trim()) {
            setSearchResults([]);
            setShowDropdown(false);
          }
        }}
        onFocus={() => {
          if (searchResults.length > 0) setShowDropdown(true);
        }}
        placeholder="Search patient by name, phone, UHID, or prescribed test name..."
        aria-label="Search patient"
        className="h-8 w-full rounded-lg border border-slate-200 bg-white pr-7 pl-8 text-xs text-slate-800 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
      />
      {searchLoading ? (
        <span
          className="absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-blue-600 border-t-transparent"
          role="status"
          aria-label="Searching patients"
        />
      ) : searchQuery ? (
        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            setSearchResults([]);
            setShowDropdown(false);
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label="Clear search"
        >
          <X size={13} />
        </button>
      ) : null}

      {/* Search Results Dropdown */}
      {showDropdown && searchResults.length > 0 && (
        <div className="absolute top-full right-0 z-50 mt-1.5 max-h-72 w-full min-w-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="bg-slate-50 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
            Matching Patients ({searchResults.length})
          </div>
          {searchResults.map((pt) => (
            <button
              key={pt.id}
              type="button"
              onClick={() => handleSelectPatient(pt)}
              className="group flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-slate-50"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar name={pt.name || 'Patient'} size={30} />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900 group-hover:text-blue-700">
                    {pt.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    {pt.phone && (
                      <span className="flex items-center gap-1">
                        <Phone size={10} className="text-slate-400" aria-hidden="true" />
                        {pt.phone}
                      </span>
                    )}
                    {pt.gender && <span>· {titleCase(pt.gender)}</span>}
                    {pt.bloodGroup && <Badge tone="red">{pt.bloodGroup}</Badge>}
                  </div>
                </div>
              </div>
              <span className="shrink-0 text-xs font-medium text-blue-600 group-hover:underline">
                Select Patient →
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // ── Summary: recent patients, the selected patient and the figures ──
  // The pickers show only until a patient is chosen, so the table keeps the room it needs;
  // "Change Patient" brings them back.
  const selectedId = selectedPatient?.id;
  const summary = (
    <>
      {!selectedPatient && (
        <>
          <section
            aria-label="Patients with prescribed tests"
            className="mx-2.5 mt-2.5 shrink-0 rounded-lg border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs"
          >
            <div className="mb-2 flex items-center gap-1.5">
              <ClipboardList size={13} className="shrink-0 text-slate-500" aria-hidden="true" />
              <h3 className="m-0 text-xs font-bold tracking-tight text-slate-800">
                Patients with prescribed tests
              </h3>
              {labPatients.length > 0 && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] leading-none font-semibold text-slate-600">
                  {labPatients.length}
                </span>
              )}
            </div>
            {labPatientsLoading ? (
              <div className="flex items-center gap-2 py-1 text-xs text-slate-500">
                <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                <span>Loading patients…</span>
              </div>
            ) : labPatientsError ? (
              <div className="flex items-center gap-2 py-0.5 text-xs text-rose-600" role="alert">
                <span>{labPatientsError}</span>
                <button
                  type="button"
                  className="cursor-pointer font-semibold text-blue-700 hover:underline"
                  onClick={() => {
                    void loadLabPatients();
                  }}
                >
                  Retry
                </button>
              </div>
            ) : labPatients.length === 0 ? (
              <div className="py-0.5 text-xs text-slate-500">
                No lab tests are prescribed for your lab yet. They appear here when a doctor adds a
                lab test to a patient's prescription.
              </div>
            ) : (
              <div className="grid max-h-32 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                {labPatients.map((pt) => {
                  const isSelected = selectedId === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => handleSelectPatient(pt)}
                      aria-pressed={isSelected}
                      className={cx(
                        'group flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
                        isSelected
                          ? 'border-blue-500 bg-blue-50/40'
                          : 'border-slate-200 bg-white hover:border-blue-300',
                      )}
                      title={`View tests and reports for ${pt.name}`}
                    >
                      <Avatar name={pt.name || 'Patient'} size={28} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-900 group-hover:text-blue-700">
                          {pt.name}
                        </div>
                        <div className="truncate text-[10.5px] text-slate-500">
                          {pt.testCount} test{pt.testCount === 1 ? '' : 's'}
                        </div>
                      </div>
                      {pt.pendingCount > 0 ? (
                        <Badge tone="amber">{pt.pendingCount} pending</Badge>
                      ) : (
                        <Badge tone="green">Done</Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section
            aria-label="Recent patients"
            className="mx-2.5 mt-2.5 shrink-0 rounded-lg border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Clock size={13} className="shrink-0 text-slate-500" aria-hidden="true" />
                <h3 className="m-0 text-xs font-bold tracking-tight text-slate-800">Recent</h3>
                {recentPatients.length > 0 && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] leading-none font-semibold text-slate-600">
                    {recentPatients.length}
                  </span>
                )}
              </div>
              {recentPatients.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearRecentPatients}
                  className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-500 transition-colors hover:text-rose-600"
                  title="Clear recently searched patients"
                >
                  <Trash2 size={11} aria-hidden="true" />
                  <span>Clear Recent</span>
                </button>
              )}
            </div>

            {recentLoading ? (
              <div className="flex items-center gap-2 py-1 text-xs text-slate-500">
                <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                <span>Loading recent searches...</span>
              </div>
            ) : recentPatients.length === 0 ? (
              <div className="py-0.5 text-xs text-slate-500">No recently searched patients</div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                {recentPatients.map((pt) => {
                  const isSelected = selectedId === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => handleSelectPatient(pt)}
                      aria-pressed={isSelected}
                      className={cx(
                        'group flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
                        isSelected
                          ? 'border-blue-500 bg-blue-50/40'
                          : 'border-slate-200 bg-white hover:border-blue-300',
                      )}
                      title={`View tests and reports for ${pt.name}`}
                    >
                      <Avatar name={pt.name || 'Patient'} size={28} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-900 group-hover:text-blue-700">
                          {pt.name}
                        </div>
                        <div className="truncate text-[10.5px] text-slate-500">
                          {pt.phone ? (
                            <span>{pt.phone}</span>
                          ) : (
                            <span className="font-mono">ID: {pt.id.slice(0, 8)}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {selectedPatient && (
        <section
          aria-label="Patient details"
          className="mx-2.5 mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs"
        >
          <div className="flex min-w-0 flex-1 basis-72 items-center gap-2.5 sm:gap-3">
            <Avatar name={selectedPatient.name || 'Patient'} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="m-0 text-sm leading-tight font-bold text-slate-900 sm:text-base">
                  {selectedPatient.name}
                </h2>
                {selectedPatient.gender && (
                  <Badge tone="blue">{titleCase(selectedPatient.gender)}</Badge>
                )}
                {selectedPatient.bloodGroup && (
                  <Badge tone="red">{selectedPatient.bloodGroup}</Badge>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-xs text-slate-500">
                {selectedPatient.phone && <Detail icon={Phone}>{selectedPatient.phone}</Detail>}
                {selectedPatient.email && <Detail icon={Mail}>{selectedPatient.email}</Detail>}
                {selectedPatient.dateOfBirth && (
                  <Detail icon={Calendar}>{`DOB: ${selectedPatient.dateOfBirth}`}</Detail>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearPatient}
            className={headerButtonClass.secondary}
            title="Search a different patient"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Change Patient</span>
          </button>
        </section>
      )}

      <StatStrip label="Prescribed lab tests summary" items={stats} loading={loadingData} />
    </>
  );

  return (
    <>
      <DataView<RequiredTest>
        layout="workspace"
        accent="teal"
        prefsKey="lab-client-reports"
        canCreate={false}
        canUpdate
        canDelete={false}
        title="Prescribed Lab Tests & Report Uploads"
        subtitle="Pick or search a patient to view prescribed lab investigations and securely upload diagnostic reports."
        titleTag="Clinical Diagnostic Portal"
        icon={FlaskConical}
        noun="prescribed test"
        nounPlural="prescribed tests"
        resource={{
          items: listedTests,
          loading: loadingData,
          error: '',
          syncedAt,
          refresh: async () => {
            await Promise.all([
              loadLabPatients(),
              selectedPatient ? loadPatientTestsAndReports(selectedPatient.id) : undefined,
            ]);
          },
        }}
        summary={summary}
        extraActions={patientPicker}
        {...(selectedPatient ? { tabs } : {})}
        activeTab={statusTab}
        onTabChange={(id) => setStatusTab(id as StatusTab)}
        tabFilter={(t, tab) => {
          if (tab === 'pending') return !isDone(t);
          if (tab === 'uploaded') return isDone(t);
          if (tab === 'files') return hasFiles(t);
          if (tab === 'this-month') return uploadedIn(t, monthKey);
          return true;
        }}
        {...(byDoctor ? { grouping: doctorGrouping } : {})}
        searchPlaceholder="Search test, doctor, instructions…"
        searchFields={(t) => [
          t.testName,
          t.doctorName,
          t.doctorSpecialization,
          t.instructions,
          firstReport(t)?.fileName,
        ]}
        facets={FACETS}
        dateOf={(t) => t.prescriptionDate ?? t.createdAt}
        dateLabel="Prescribed"
        columnGroups={COLUMN_GROUPS}
        columns={columns}
        nameOf={(t) => t.testName}
        onRowClick={setViewingTest}
        activeId={viewingTest?.id ?? null}
        rowActions={uploadButton}
        minTableWidth={900}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(t, h) => {
          const report = firstReport(t);
          return (
            <RecordCard
              key={t.id}
              testId={`lab-report-card-${t.id}`}
              icon={FlaskConical}
              name={t.testName}
              sub={doctorOf(t)}
              badge={<StatusBadge test={t} />}
              details={[
                {
                  label: 'Prescribed',
                  value: t.prescriptionDate ? showDate(t.prescriptionDate) : 'Not dated',
                },
                { label: 'Instructions', value: filled(t.instructions) ?? 'None' },
                { label: 'Report file', value: report?.fileName ?? 'Not yet uploaded' },
              ]}
              footer={
                report
                  ? `${t.reports?.length ?? 1} report file${(t.reports?.length ?? 1) === 1 ? '' : 's'}`
                  : 'Awaiting the report'
              }
              actions={
                <>
                  {h.onView && (
                    <RecordAction icon={Eye} label={`View ${t.testName}`} onClick={h.onView} />
                  )}
                  {uploadButton(t)}
                </>
              }
              isActive={viewingTest?.id === t.id}
              onOpen={h.onView}
            />
          );
        }}
        scope={selectedPatient?.id ?? ''}
        emptyTitle={
          selectedPatient
            ? 'No Prescribed Lab Tests Found'
            : 'Search Patient by Name or Phone Number'
        }
        emptyHint={
          selectedPatient
            ? 'No lab tests were prescribed by doctors for this patient.'
            : 'Pick a patient under "Patients with prescribed tests" above, or search by name or phone. You will be able to review tests prescribed by their doctor and upload diagnostic reports.'
        }
      />

      {/* ── Upload Lab Report Modal ── */}
      <Modal
        open={isUploadModalOpen && Boolean(activeTest) && Boolean(selectedPatient)}
        onClose={() => {
          if (!uploading) {
            setIsUploadModalOpen(false);
            setActiveTest(null);
          }
        }}
        title={activeTest ? `Upload Report: ${activeTest.testName}` : 'Upload Lab Report'}
        description={
          selectedPatient ? (
            <span>
              Patient:{' '}
              <strong className="font-semibold text-slate-800">{selectedPatient.name}</strong>
              {selectedPatient.phone ? ` (${selectedPatient.phone})` : ''}
            </span>
          ) : undefined
        }
        size="md"
        className="ui-theme-teal"
      >
        <form
          onSubmit={(e) => {
            void handleUploadSubmit(e);
          }}
          className="space-y-3.5 p-4 sm:p-5"
        >
          {/* Prescribed Test Info */}
          {activeTest && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200/90 bg-slate-50 p-3 text-xs">
              <div>
                <span className="text-[11px] font-medium text-slate-500">
                  Doctor Prescribed Test
                </span>
                <div className="mt-0.5 text-xs font-bold text-slate-900">{activeTest.testName}</div>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div>Prescribed by</div>
                <div className="font-semibold text-slate-800">{doctorOf(activeTest)}</div>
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
                      <div className="text-[10.5px] text-slate-500">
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
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                    <Upload size={15} />
                  </div>
                  <div className="text-xs font-semibold text-slate-700">
                    Click to browse or drop report file here
                  </div>
                  <p className="text-[10.5px] text-slate-500">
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
              placeholder="e.g. Fasting sample collected, normal range..."
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => {
                setIsUploadModalOpen(false);
                setActiveTest(null);
              }}
              disabled={uploading}
              className={headerButtonClass.secondary}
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
                  <Upload size={13} />
                  <span>Upload Report</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* ── View Prescribed Investigation Details Drawer (the Web App's view drawer) ── */}
      {viewingTest &&
        createPortal(
          <ProfileDrawer
            open
            onClose={() => setViewingTest(null)}
            label="Investigation details"
            profile={{
              name: viewingTest.testName,
              sub: selectedPatient?.name ?? 'Prescribed investigation',
              status: {
                label: isDone(viewingTest) ? 'Report uploaded' : 'Pending upload',
                active: isDone(viewingTest),
              },
            }}
            footer={
              <>
                <button
                  type="button"
                  className="ui-btn ui-btn-neutral"
                  onClick={() => setViewingTest(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary"
                  onClick={() => {
                    const t = viewingTest;
                    setViewingTest(null);
                    openUploadModal(t);
                  }}
                >
                  <Upload size={13} aria-hidden="true" />
                  {isDone(viewingTest) ? 'Re-upload Report' : 'Upload Report'}
                </button>
              </>
            }
          >
            <ProfileSection
              title="Reach out"
              rows={selectedPatient ? [phoneRow(selectedPatient.phone, 'Patient phone')] : []}
            />
            {selectedPatient && (
              <ProfileSection
                title="Patient"
                rows={[
                  {
                    label: 'Patient name',
                    value: selectedPatient.name,
                    sub: [
                      selectedPatient.gender && titleCase(selectedPatient.gender),
                      selectedPatient.dateOfBirth && `DOB ${selectedPatient.dateOfBirth}`,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  },
                  {
                    label: 'Blood group',
                    value: selectedPatient.bloodGroup,
                    empty: 'Not recorded',
                  },
                ]}
              />
            )}
            <ProfileSection
              title="Prescription"
              rows={[
                {
                  label: 'Prescribing doctor',
                  value: doctorOf(viewingTest),
                  sub: viewingTest.doctorSpecialization,
                },
                {
                  label: 'Prescription date',
                  value: viewingTest.prescriptionDate && showDate(viewingTest.prescriptionDate),
                },
                {
                  label: 'Prescription ID',
                  mark: 'ID',
                  value: viewingTest.prescriptionId && (
                    <CopyableCode code={viewingTest.prescriptionId} label="prescription ID" />
                  ),
                },
                {
                  label: 'Order / Test ID',
                  mark: 'Or',
                  value: <CopyableCode code={viewingTest.id} label="test ID" />,
                },
                {
                  label: "Doctor's instructions",
                  mark: 'In',
                  empty: 'No special instructions',
                  value: viewingTest.instructions && (
                    <span className="profile-row-note">{viewingTest.instructions}</span>
                  ),
                },
              ]}
            />
            <ProfileSection
              title={`Uploaded reports (${viewingTest.reports?.length ?? 0})`}
              rows={
                viewingTest.reports && viewingTest.reports.length > 0
                  ? viewingTest.reports.map((rpt, i) => ({
                      label: `Report ${i + 1}`,
                      mark: 'Rp',
                      value: <span className="break-all">{rpt.fileName}</span>,
                      sub: [
                        formatFileSize(rpt.fileSize),
                        rpt.reportDate && `Dated ${showDate(rpt.reportDate)}`,
                        `By ${rpt.uploaderName ?? titleCase(rpt.uploadedBy)}`,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                      action: {
                        label: 'Open',
                        name: `Open ${rpt.fileName}`,
                        onClick: () => viewReportFile(rpt),
                      },
                    }))
                  : [
                      {
                        label: 'Report files',
                        mark: 'Rp',
                        value: null,
                        empty: 'No report uploaded yet',
                      },
                    ]
              }
            />
          </ProfileDrawer>,
          document.body,
        )}

      {/* ── Delete Confirmation Dialog ── */}
      <ConfirmDialog
        open={Boolean(deletingReport)}
        title="Delete Lab Report"
        message={
          <span>
            Are you sure you want to delete the report for{' '}
            <strong className="font-semibold text-slate-800">"{deletingReport?.testName}"</strong>?
            This will permanently remove the file from storage.
          </span>
        }
        confirmLabel="Delete Report"
        onConfirm={handleDeleteReport}
        onClose={() => setDeletingReport(null)}
      />
    </>
  );
}
