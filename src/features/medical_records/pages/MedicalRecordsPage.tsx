import { App, ConfigProvider } from 'antd';
import { FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import { TwoLineCell } from '../../../components/AppointmentListParts';
import { CARD_SCROLL } from '../../../components/ui/cardScrollLayout';
import { exportToCSV } from '../../../components/ui/CommonTable';
import { type Column, DataView, type Facet, PrimaryCell } from '../../../components/ui/DataView';
import { WorkspaceHeader } from '../../../components/ui/DataViewWorkspace';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { headerButtonClass } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useCountedServerResource } from '../../../hooks/useCountedServerResource';
import type { ServerListQuery, ServerPage } from '../../../hooks/useServerResource';
import { formatDate, formatExportDate, timeAgo, titleCase } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import { EditMedicalRecordModal } from '../components/EditMedicalRecordModal';
import {
  CategoryBadge,
  categoryLabel,
  fileLine,
  MedicalRecordCard,
  RecordActionButtons,
  UploaderBadge,
} from '../components/MedicalRecordListParts';
import { MedicalRecordPreviewDrawer } from '../components/MedicalRecordPreviewDrawer';
import { PatientDossierView } from '../components/PatientDossierView';
import { UploadMedicalRecordModal } from '../components/UploadMedicalRecordModal';
import { useDownloadMedicalRecord } from '../hooks/useDownloadMedicalRecord';
import { loadRecordCounts, recordFacetCounts, recordStats } from '../lib/recordStats';
import { medicalRecordsApi } from '../services/medicalRecordsApi';
import type {
  MedicalRecord,
  MedicalRecordsFilterParams,
  PatientDossier,
  PrescribedPendingTest,
} from '../types/medicalRecords';

/** Same teal as `.ui-theme-teal`, for the antd fields and buttons inside the drawers. */
const TEAL_THEME = {
  token: { colorPrimary: '#0f766e', colorInfo: '#0f766e', colorLink: '#0f766e' },
};

const TITLE = 'Medical Records';

const FACETS: Facet<MedicalRecord>[] = [
  {
    id: 'type',
    label: 'Record type',
    allLabel: 'All record types',
    quick: true,
    value: (r) => (r.isExternal ? 'EXTERNAL' : 'PRESCRIBED'),
    optionLabel: (v) => (v === 'EXTERNAL' ? 'External medical docs' : 'Prescribed lab tests'),
    order: ['PRESCRIBED', 'EXTERNAL'],
  },
  {
    id: 'uploader',
    label: 'Uploaded by',
    allLabel: 'All uploaders',
    quick: true,
    value: (r) => r.uploadedBy,
    optionLabel: titleCase,
    order: ['ADMIN', 'DOCTOR', 'LAB', 'PATIENT'],
  },
];

const COLUMN_GROUPS = [
  { id: 'record', label: 'Record details', description: 'The document and what kind it is.' },
  { id: 'people', label: 'People', description: 'Whose record it is and who added it.' },
];

async function fetchRecordPage(q: ServerListQuery): Promise<ServerPage<MedicalRecord>> {
  const res = await medicalRecordsApi.getMedicalRecords({
    page: q.page,
    limit: q.perPage,
    ...(q.search ? { search: q.search } : {}),
    ...(q.filters.type ? { type: q.filters.type as 'PRESCRIBED' | 'EXTERNAL' } : {}),
    ...(q.filters.uploader ? { uploadedBy: q.filters.uploader } : {}),
    // The API takes plain days.
    ...(q.from ? { fromDate: formatExportDate(q.from) } : {}),
    ...(q.to ? { toDate: formatExportDate(q.to) } : {}),
  } satisfies MedicalRecordsFilterParams);
  const total = res.pagination.total;
  return { items: res.records, total, overall: total };
}

/** The doctor of the prescription a lab test belongs to; external records have none. */
const prescriberOf = (r: MedicalRecord): string | null => (r.prescriptionId ? r.doctorName : null);

export default function MedicalRecordsPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { downloadRecord, downloadingId } = useDownloadMedicalRecord();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isRecordCreatable = canCreate('MEDICAL_RECORDS', ['PATIENTS']);
  const isRecordUpdatable = canUpdate('MEDICAL_RECORDS', ['PATIENTS']);
  const isRecordDeletable = canDelete('MEDICAL_RECORDS', ['PATIENTS']);

  // A patient in the address opens their dossier in place of the list.
  const [searchParams] = useSearchParams();
  const { patientId: routePatientId } = useParams<{ patientId?: string }>();
  const patientId = searchParams.get('patientId') ?? routePatientId ?? null;
  // The list is first loaded when it is first shown, then stays mounted to keep its filters.
  const [listOpened, setListOpened] = useState(patientId === null);
  if (patientId === null && !listOpened) setListOpened(true);

  const { resource, counts } = useCountedServerResource(
    fetchRecordPage,
    'medical records',
    loadRecordCounts,
    recordFacetCounts,
  );
  const stats = useMemo(() => recordStats(counts), [counts]);

  const openDossier = (id: string) => {
    void navigate(`/medical-records?patientId=${encodeURIComponent(id)}`);
  };
  const closeDossier = useCallback(() => {
    void navigate('/medical-records');
  }, [navigate]);

  const [loadedDossier, setLoadedDossier] = useState<{
    forId: string;
    data: PatientDossier;
    at: number;
  } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const dossier = loadedDossier?.forId === patientId ? loadedDossier : null;

  const loadDossier = useCallback(
    (id: string) =>
      medicalRecordsApi.getPatientDossier(id).then((data) => ({ forId: id, data, at: Date.now() })),
    [],
  );
  useEffect(() => {
    if (!patientId) return undefined;
    let isCurrent = true;
    loadDossier(patientId).then(
      (loaded) => {
        if (isCurrent) setLoadedDossier(loaded);
      },
      (err: unknown) => {
        if (!isCurrent) return;
        void message.error(getErrorMessage(err, 'Failed to load patient dossier'));
        // Replaced, so Back does not land on the failing address again.
        void navigate('/medical-records', { replace: true });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [patientId, loadDossier, navigate, message]);

  const refreshDossier = async () => {
    if (!patientId) return;
    setIsRefreshing(true);
    try {
      setLoadedDossier(await loadDossier(patientId));
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to load patient dossier'));
    } finally {
      setIsRefreshing(false);
    }
  };

  /** After an upload, edit or delete: reload whatever shows the record. */
  const refreshAll = () => {
    void refreshDossier();
    if (listOpened) void resource.refresh();
  };

  const [patientOptions, setPatientOptions] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    void medicalRecordsApi.getAllPatients().then((patients) => {
      setPatientOptions(
        patients.map((p) => ({ value: p.id, label: p.phone ? `${p.name} (${p.phone})` : p.name })),
      );
    });
  }, []);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadTest, setUploadTest] = useState<PrescribedPendingTest | null>(null);
  const [previewRecord, setPreviewRecord] = useState<MedicalRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<MedicalRecord | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<MedicalRecord | null>(null);

  const openUpload = (test: PrescribedPendingTest | null = null) => {
    setUploadTest(test);
    setIsUploadOpen(true);
  };
  const dossierPatient = dossier?.data.patient;
  const uploadPatient = useMemo(
    () => (dossierPatient ? { id: dossierPatient.id, name: dossierPatient.name } : null),
    [dossierPatient],
  );

  const handleConfirmDelete = async () => {
    if (!recordToDelete) return;
    try {
      await medicalRecordsApi.deleteMedicalRecord(recordToDelete.id);
      void message.success(`Medical record "${recordToDelete.testName}" deleted`);
      setRecordToDelete(null);
      refreshAll();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to delete record'));
    }
  };

  const actionsOf = (r: MedicalRecord) => ({
    onPreview: () => setPreviewRecord(r),
    onDownload: () => {
      // The hook shows its own error message, so nothing is left to handle here.
      downloadRecord(r).catch(() => undefined);
    },
    downloading: downloadingId === r.id,
    onEdit: isRecordUpdatable ? () => setEditingRecord(r) : undefined,
    onDelete: isRecordDeletable ? () => setRecordToDelete(r) : undefined,
  });

  // The API returns the newest reports first and cannot sort, so no column offers sorting.
  const columns: Column<MedicalRecord>[] = [
    {
      id: 'patient',
      header: 'Patient',
      group: 'people',
      hideable: false,
      exportAs: [
        { header: 'Patient Name', value: (r) => r.patientName },
        { header: 'Patient Phone', value: (r) => r.patientPhone },
        { header: 'Patient Email', value: (r) => r.patientEmail },
      ],
      cell: (r) => (
        <PrimaryCell
          name={r.patientName}
          nameClassName="pb-0.5 text-sm underline decoration-slate-400 underline-offset-3 hover:decoration-current"
          sub={r.patientPhone ?? r.patientEmail ?? 'No contact info'}
          onOpen={() => openDossier(r.patientId)}
        />
      ),
    },
    {
      id: 'document',
      header: 'Test / document',
      group: 'record',
      hideable: false,
      exportAs: [
        { header: 'Record / Test Name', value: (r) => r.testName },
        { header: 'File Name', value: (r) => r.fileName },
      ],
      cell: (r) => <TwoLineCell main={r.testName} sub={fileLine(r)} className="max-w-64" />,
    },
    {
      id: 'category',
      header: 'Category',
      group: 'record',
      exportAs: [{ header: 'Category', value: categoryLabel }],
      cell: (r) => <CategoryBadge record={r} />,
    },
    {
      id: 'reportDate',
      header: 'Report date',
      group: 'record',
      exportAs: [{ header: 'Report Date', value: (r) => r.reportDate }],
      cell: (r) => (
        <TwoLineCell main={formatDate(r.reportDate)} sub={`Added ${timeAgo(r.createdAt)}`} />
      ),
    },
    {
      id: 'uploader',
      header: 'Uploaded by',
      group: 'people',
      exportAs: [
        { header: 'Uploaded By', value: (r) => r.uploadedBy },
        { header: 'Uploader Name', value: (r) => r.uploaderName },
      ],
      cell: (r) => (
        <div className="flex max-w-56 min-w-0 items-center gap-1.5">
          <UploaderBadge uploadedBy={r.uploadedBy} />
          <span className="truncate" title={r.uploaderName}>
            {r.uploaderName}
          </span>
        </div>
      ),
    },
    {
      id: 'prescriber',
      header: 'Prescribed by',
      group: 'people',
      hideBelow: 'xl',
      exportAs: [{ header: 'Prescribed By', value: prescriberOf }],
      cell: (r) => {
        const doctor = prescriberOf(r);
        return doctor ? (
          <TwoLineCell
            main={doctor}
            sub={r.prescriptionDate ? formatDate(r.prescriptionDate) : undefined}
            className="max-w-44"
          />
        ) : (
          <span className="ui-muted">—</span>
        );
      },
    },
    {
      id: 'notes',
      header: 'Notes',
      group: 'record',
      hideBelow: 'xl',
      exportAs: [{ header: 'Notes', value: (r) => r.notes }],
      cell: (r) =>
        r.notes ? (
          <div className="max-w-40 truncate" title={r.notes}>
            {r.notes}
          </div>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
  ];

  const exportDossier = () => {
    const records = dossier?.data.records ?? [];
    if (records.length === 0) {
      void message.info('This patient has no records to export.');
      return;
    }
    exportToCSV(
      'medical records',
      records,
      columns.flatMap((c) => c.exportAs ?? []).map(({ header, value }) => ({ header, key: value })),
    );
    void message.success(`Exported ${records.length} medical records to CSV`);
  };

  const patientPicker = (
    <div className="w-52 shrink-0">
      <SearchableSelect
        size="sm"
        variant="default"
        aria-label="Open a patient's records"
        placeholder="Filter by patient…"
        searchPlaceholder="Filter patient name or phone…"
        value={patientId ?? ''}
        onChange={(id) => {
          if (id) openDossier(id);
          else closeDossier();
        }}
        options={[{ value: '', label: 'All patients' }, ...patientOptions]}
      />
    </div>
  );

  return (
    <>
      {patientId !== null && (
        <div className={`ui-page ui-page--workspace ui-theme-teal ${CARD_SCROLL.page}`}>
          <WorkspaceHeader
            title={TITLE}
            icon={FileText}
            count={dossier ? dossier.data.records.length : null}
            syncedLabel={
              dossier ? `Last synced ${timeAgo(new Date(dossier.at).toISOString())}` : 'Syncing…'
            }
            actions={
              <>
                <button
                  type="button"
                  className={headerButtonClass.icon}
                  onClick={() => {
                    void refreshDossier();
                  }}
                  aria-label="Refresh"
                  title="Refresh"
                >
                  <RefreshCw
                    size={13}
                    className={isRefreshing || !dossier ? 'animate-spin' : ''}
                    aria-hidden="true"
                  />
                </button>
                {patientPicker}
                <button
                  type="button"
                  className={headerButtonClass.secondary}
                  onClick={exportDossier}
                  disabled={!dossier}
                  aria-label="Export"
                  title="Export"
                >
                  <FileSpreadsheet size={13} className="text-slate-500" aria-hidden="true" />
                  <span className="hidden xl:inline">Export</span>
                </button>
              </>
            }
          />
          <div className={`p-2.5 ${CARD_SCROLL.list}`}>
            {dossier ? (
              <PatientDossierView
                key={dossier.forId}
                dossier={dossier.data}
                onClose={closeDossier}
                onUploadClick={(test) => openUpload(test ?? null)}
                onPreviewClick={setPreviewRecord}
                onEditClick={setEditingRecord}
                onDeleteClick={setRecordToDelete}
              />
            ) : (
              <div className="p-16 text-center">
                <RefreshCw
                  size={24}
                  className="mx-auto mb-2 animate-spin text-blue-600"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-slate-600">
                  Loading patient dossier records…
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {listOpened && (
        <DataView
          moduleSlug="MEDICAL_RECORDS"
          fallbackSlugs={['PATIENTS']}
          layout="workspace"
          accent="teal"
          concealed={patientId !== null}
          columnGroups={COLUMN_GROUPS}
          summary={
            // Nothing to count when the list itself failed to load; the table shows the error.
            resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Medical records summary" items={stats} loading={!counts} />
            )
          }
          title={TITLE}
          subtitle="Upload, manage, and review patient lab reports and medical records directly."
          icon={FileText}
          noun="medical record"
          nounPlural="medical records"
          resource={resource}
          searchPlaceholder="Search record, file, patient…"
          searchFields={(r) => [r.testName, r.fileName, r.patientName, r.patientPhone]}
          facets={FACETS}
          dateOf={(r) => r.reportDate}
          dateLabel="Report"
          columns={columns}
          canCreate={isRecordCreatable}
          createLabel="Upload Record"
          onCreate={() => openUpload()}
          extraActions={patientPicker}
          nameOf={(r) => r.testName}
          onRowClick={setPreviewRecord}
          activeId={previewRecord?.id ?? null}
          minTableWidth={760}
          enableDesktopCardView
          desktopViewModePlacement="header"
          renderMobileCard={(r) => (
            <MedicalRecordCard
              key={r.id}
              record={r}
              onOpenDossier={() => openDossier(r.patientId)}
              {...actionsOf(r)}
            />
          )}
          rowActions={(r) => <RecordActionButtons record={r} {...actionsOf(r)} />}
        />
      )}

      <ConfigProvider theme={TEAL_THEME}>
        <UploadMedicalRecordModal
          teal
          open={isUploadOpen}
          onClose={() => {
            setIsUploadOpen(false);
            setUploadTest(null);
          }}
          onSuccess={refreshAll}
          defaultPatient={uploadPatient}
          defaultPrescribedTest={uploadTest}
        />

        <MedicalRecordPreviewDrawer
          teal
          record={previewRecord}
          open={Boolean(previewRecord)}
          onClose={() => setPreviewRecord(null)}
        />

        <EditMedicalRecordModal
          teal
          record={editingRecord}
          open={Boolean(editingRecord)}
          onClose={() => setEditingRecord(null)}
          onSuccess={refreshAll}
        />
      </ConfigProvider>

      <ConfirmDialog
        open={Boolean(recordToDelete)}
        title="Delete Medical Record"
        message={
          recordToDelete ? (
            <p>
              Are you sure you want to permanently delete medical record{' '}
              <strong>&quot;{recordToDelete.testName}&quot;</strong> for patient{' '}
              <strong>&quot;{recordToDelete.patientName}&quot;</strong>? This will remove the
              uploaded report document from the patient&apos;s records archive.
            </p>
          ) : null
        }
        confirmLabel="Delete Record"
        onConfirm={handleConfirmDelete}
        onClose={() => setRecordToDelete(null)}
      />
    </>
  );
}
