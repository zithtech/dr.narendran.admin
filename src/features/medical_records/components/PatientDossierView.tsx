import {
  ArrowLeft,
  Calendar,
  ClipboardList,
  Clock,
  FileInput,
  Files,
  FileText,
  FlaskConical,
  History,
  type LucideIcon,
  Mail,
  MapPin,
  Phone,
  Upload,
  UserRound,
} from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { TwoLineCell } from '../../../components/AppointmentListParts';
import { RecordCard } from '../../../components/RecordCard';
import type { ColumnGroup } from '../../../components/ui/ColumnsPanel';
import { type Column, DataView, type Facet, PrimaryCell } from '../../../components/ui/DataView';
import { headerButtonClass } from '../../../components/ui/PageHeader';
import { Avatar, Badge, cx } from '../../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../../components/ui/StatStrip';
import type { Resource } from '../../../hooks/useResource';
import { formatDate, titleCase } from '../../../lib/format';
import type { MedicalRecord, PatientDossier, PrescribedPendingTest } from '../types/medicalRecords';
import {
  MedicalRecordCard,
  RecordActionButtons,
  type RecordActions,
} from './MedicalRecordListParts';

type Tab = 'records' | 'tests';
type Test = PrescribedPendingTest;

const TITLE = 'Medical Records';
const SUBTITLE = "One patient's uploaded records and the lab tests prescribed to them.";

const isUploaded = (t: Test) => t.status === 'Uploaded';
const testStatus = (t: Test) => (isUploaded(t) ? `Uploaded (${t.reportsCount})` : 'Pending upload');

const TestStatusBadge = ({ test: t }: { test: Test }) => (
  <Badge tone={isUploaded(t) ? 'green' : 'amber'}>{testStatus(t)}</Badge>
);

const TEST_FACETS: Facet<Test>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (t) => t.status,
    optionLabel: (v) => (v === 'Uploaded' ? 'Uploaded' : 'Pending upload'),
    order: ['Pending', 'Uploaded'],
  },
];

const TEST_COLUMN_GROUPS: ColumnGroup[] = [
  { id: 'test', label: 'Test', description: 'What was prescribed and its report.' },
  { id: 'prescription', label: 'Prescription', description: 'Who prescribed it and when.' },
];

const TEST_COLUMNS: Column<Test>[] = [
  {
    id: 'test',
    header: 'Prescribed test',
    group: 'test',
    hideable: false,
    sort: (t) => t.testName.toLowerCase(),
    exportAs: [
      { header: 'Prescribed Test', value: (t) => t.testName },
      { header: 'Instructions', value: (t) => t.instructions },
    ],
    cell: (t) => <PrimaryCell name={t.testName} sub={t.instructions ?? 'No instructions'} />,
  },
  {
    id: 'status',
    header: 'Status',
    group: 'test',
    sort: (t) => t.status,
    exportValue: testStatus,
    cell: (t) => <TestStatusBadge test={t} />,
  },
  {
    id: 'date',
    header: 'Prescription date',
    group: 'prescription',
    sort: (t) => t.prescriptionDate ?? '',
    exportValue: (t) => t.prescriptionDate,
    cell: (t) =>
      t.prescriptionDate ? (
        <span className="font-medium whitespace-nowrap text-slate-900">
          {formatDate(t.prescriptionDate)}
        </span>
      ) : (
        <span className="ui-muted">Not specified</span>
      ),
  },
  {
    id: 'doctor',
    header: 'Prescribed by',
    group: 'prescription',
    sort: (t) => (t.doctorName ?? '').toLowerCase(),
    exportValue: (t) => t.doctorName,
    cell: (t) =>
      t.doctorName ? (
        <TwoLineCell main={t.doctorName} sub={t.doctorSpecialization ?? undefined} />
      ) : (
        <span className="ui-muted">—</span>
      ),
  },
];

/** The six figures of one patient; null while they load. */
function dossierStats(dossier: PatientDossier | null): StatItem[] {
  const records = dossier?.records ?? [];
  const tests = dossier?.pendingPrescribedTests ?? [];
  const external = records.filter((r) => r.isExternal).length;
  const own = records.filter((r) => r.uploadedBy.toUpperCase() === 'PATIENT').length;
  const pending = tests.filter((t) => !isUploaded(t)).length;
  const value = (n: number) => (dossier ? n : null);
  const share = (n: number) =>
    `${records.length ? Math.round((n / records.length) * 100) : 0}% of records`;
  return [
    {
      id: 'total',
      label: 'Total records',
      value: value(records.length),
      note: 'Uploaded for this patient',
      icon: Files,
    },
    {
      id: 'prescribed',
      label: 'Prescribed lab tests',
      value: value(records.length - external),
      note: share(records.length - external),
      icon: FlaskConical,
    },
    {
      id: 'external',
      label: 'External records',
      value: value(external),
      note: share(external),
      icon: FileInput,
    },
    {
      id: 'patient',
      label: 'Uploaded by patient',
      value: value(own),
      note: share(own),
      icon: UserRound,
    },
    {
      id: 'tests',
      label: 'Tests prescribed',
      value: value(tests.length),
      note: `${tests.length - pending} with a report`,
      icon: ClipboardList,
    },
    {
      id: 'pending',
      label: 'Awaiting a report',
      value: value(pending),
      note: 'Prescribed, nothing uploaded',
      icon: Clock,
      tone: 'attention',
    },
  ];
}

function Detail({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <span className="flex max-w-full min-w-0 items-center gap-1 sm:max-w-80" title={children}>
      <Icon size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
      <span className="truncate">{children}</span>
    </span>
  );
}

function PatientCard({
  patient: p,
  onBack,
}: {
  /** Null while the patient loads. */
  patient: PatientDossier['patient'] | null;
  onBack: () => void;
}) {
  const navigate = useNavigate();
  return (
    <section
      aria-label="Patient details"
      className="mx-2.5 mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs"
    >
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          className={headerButtonClass.secondary}
          onClick={onBack}
          aria-label="Back to Medical Records"
          title="Back to Medical Records"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          <span className="hidden sm:inline">Back</span>
        </button>
        <span className="hidden h-7 w-px shrink-0 bg-slate-200 sm:block" aria-hidden="true" />
        {p ? (
          <>
            <Avatar src={p.profileImageUrl} name={p.name} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="m-0 text-sm leading-tight font-bold text-slate-900 sm:text-base">
                  {p.name}
                </h2>
                {p.gender && <Badge tone="blue">{titleCase(p.gender)}</Badge>}
                {p.bloodGroup && <Badge tone="red">{p.bloodGroup}</Badge>}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-xs text-slate-500">
                {p.phone && <Detail icon={Phone}>{p.phone}</Detail>}
                {p.email && <Detail icon={Mail}>{p.email}</Detail>}
                {p.dateOfBirth && (
                  <Detail icon={Calendar}>{`Born ${formatDate(p.dateOfBirth)}`}</Detail>
                )}
                {p.address && <Detail icon={MapPin}>{p.address}</Detail>}
              </div>
            </div>
          </>
        ) : (
          <p role="status" className="m-0 text-xs font-medium text-slate-500">
            Loading the patient…
          </p>
        )}
      </div>
      {p && (
        <button
          type="button"
          className={headerButtonClass.secondary}
          onClick={() => {
            void navigate(`/patient-timelines/${p.id}`);
          }}
        >
          <History size={13} aria-hidden="true" />
          Patient Timeline
        </button>
      )}
    </section>
  );
}

function DossierTabs({
  active,
  counts,
  onChange,
}: {
  active: Tab;
  counts: Record<Tab, number | null>;
  onChange: (tab: Tab) => void;
}) {
  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
    { id: 'records', label: 'Uploaded Records', icon: FileText },
    { id: 'tests', label: 'Prescribed Tests', icon: ClipboardList },
  ];
  return (
    <div
      role="group"
      aria-label="Patient record sections"
      className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-100 px-2.5"
    >
      {tabs.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={active === id}
          onClick={() => onChange(id)}
          className={cx(
            'ui-tap inline-flex h-9 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
            active === id
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <Icon size={13} aria-hidden="true" />
          {label}
          {counts[id] !== null && (
            <span
              className={cx(
                'rounded px-1.5 py-0.5 text-[10.5px] leading-none',
                active === id ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600',
              )}
            >
              {counts[id]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** One patient's records page: the patient, six figures, and a list per tab. */
export function PatientDossierView({
  dossier,
  loading,
  syncedAt,
  onRefresh,
  onBack,
  patientPicker,
  recordColumns,
  recordColumnGroups,
  recordFacets,
  recordActions,
  activeRecordId,
  canUpload,
  onUpload,
}: {
  /** Null while it loads for the first time. */
  dossier: PatientDossier | null;
  loading: boolean;
  syncedAt: number | null;
  onRefresh: () => Promise<void>;
  onBack: () => void;
  patientPicker: ReactNode;
  recordColumns: Column<MedicalRecord>[];
  recordColumnGroups: ColumnGroup[];
  recordFacets: Facet<MedicalRecord>[];
  recordActions: (r: MedicalRecord) => RecordActions;
  activeRecordId: string | null;
  canUpload: boolean;
  /** Opens the upload drawer, for a prescribed test when one is given. */
  onUpload: (test?: Test) => void;
}) {
  const [tab, setTab] = useState<Tab>('records');
  const stats = useMemo(() => dossierStats(dossier), [dossier]);
  const listState = { loading, error: '', syncedAt, refresh: onRefresh };
  const records: Resource<MedicalRecord> = { ...listState, items: dossier?.records ?? [] };
  const tests: Resource<Test> = { ...listState, items: dossier?.pendingPrescribedTests ?? [] };

  const summary = (
    <>
      <PatientCard patient={dossier?.patient ?? null} onBack={onBack} />
      <StatStrip label="Patient records summary" items={stats} loading={!dossier} />
      <DossierTabs
        active={tab}
        counts={{
          records: dossier ? records.items.length : null,
          tests: dossier ? tests.items.length : null,
        }}
        onChange={setTab}
      />
    </>
  );
  const shared = {
    moduleSlug: 'MEDICAL_RECORDS',
    fallbackSlugs: ['PATIENTS'] as string[],
    layout: 'workspace',
    accent: 'teal',
    title: TITLE,
    subtitle: SUBTITLE,
    icon: FileText,
    summary,
    extraActions: patientPicker,
    canCreate: canUpload,
    createLabel: 'Upload Record',
    onCreate: () => onUpload(),
    enableDesktopCardView: true,
    desktopViewModePlacement: 'header',
    minTableWidth: 720,
  } as const;

  const uploadButton = (t: Test) =>
    canUpload ? (
      <button
        type="button"
        className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-xs font-semibold whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100"
        onClick={() => onUpload(t)}
        aria-label={`Upload report for ${t.testName}`}
      >
        <Upload size={12} aria-hidden="true" />
        Upload Report
      </button>
    ) : null;

  if (tab === 'tests') {
    return (
      <DataView<Test>
        key="tests"
        {...shared}
        prefsKey="PATIENT_PRESCRIBED_TESTS"
        noun="prescribed test"
        nounPlural="prescribed tests"
        resource={tests}
        searchPlaceholder="Search test or doctor…"
        searchFields={(t) => [t.testName, t.instructions, t.doctorName]}
        facets={TEST_FACETS}
        dateOf={(t) => t.prescriptionDate}
        dateLabel="Prescribed"
        columnGroups={TEST_COLUMN_GROUPS}
        columns={TEST_COLUMNS}
        nameOf={(t) => t.testName}
        rowActions={uploadButton}
        renderMobileCard={(t) => (
          <RecordCard
            key={t.id}
            testId={`prescribed-test-${t.id}`}
            icon={FlaskConical}
            name={t.testName}
            sub={t.instructions ?? 'No instructions'}
            badge={<TestStatusBadge test={t} />}
            details={[
              {
                label: 'Prescribed on',
                value: t.prescriptionDate ? formatDate(t.prescriptionDate) : 'Not specified',
              },
              {
                label: 'Prescribed by',
                value: t.doctorName ?? '—',
                sub: t.doctorSpecialization ?? undefined,
              },
            ]}
            footer=""
            actions={uploadButton(t)}
          />
        )}
        emptyTitle="No tests prescribed for this patient"
        emptyHint="Lab tests prescribed during consultations appear here."
      />
    );
  }

  return (
    <DataView<MedicalRecord>
      key="records"
      {...shared}
      prefsKey="PATIENT_MEDICAL_RECORDS"
      noun="medical record"
      nounPlural="medical records"
      resource={records}
      searchPlaceholder="Search record or file…"
      searchFields={(r) => [r.testName, r.fileName, r.uploaderName, r.notes]}
      facets={recordFacets}
      dateOf={(r) => r.reportDate}
      dateLabel="Report"
      columnGroups={recordColumnGroups}
      columns={recordColumns}
      nameOf={(r) => r.testName}
      view="own"
      onRowClick={(r) => recordActions(r).onPreview()}
      activeId={activeRecordId}
      rowActions={(r) => <RecordActionButtons record={r} {...recordActions(r)} />}
      renderMobileCard={(r) => <MedicalRecordCard key={r.id} record={r} {...recordActions(r)} />}
      emptyTitle="No medical records for this patient yet"
      emptyHint="Upload lab reports, discharge summaries or other documents with Upload Record."
    />
  );
}
