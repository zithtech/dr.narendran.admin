import { App } from 'antd';
import {
  Calendar,
  CalendarRange,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  FolderOpen,
  Link2,
  ScrollText,
  Stethoscope,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { StatusPill } from '../../components/ui/CommonTable';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import { usePortalList } from '../../hooks/usePortalList';
import { monthKey } from '../../lib/format';
import api from '../../utils/api';

interface PatientMedicalRecord {
  id: string;
  prescriptionLabTestId: string | null;
  patientId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  reportDate: string;
  documentUrl: string;
  notes: string | null;
  uploadedBy: string;
  uploaderName: string;
  isExternal: boolean;
  testName: string;
  prescriptionId: string | null;
  prescriptionDate: string | null;
  doctorName: string | null;
  createdAt: string;
}

interface PatientPrescriptionSummary {
  id: string;
  prescription_number?: string;
  created_at?: string;
  doctor_name?: string;
  diagnosis?: string;
}

interface RecordsResponse {
  data?: { records?: PatientMedicalRecord[] };
  records?: PatientMedicalRecord[];
}

type PrescriptionsResponse = PatientPrescriptionSummary[] | { data?: PatientPrescriptionSummary[] };

/** A record with the prescription it belongs to, when there is one. */
type Row = PatientMedicalRecord & { rx: PatientPrescriptionSummary | null };

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

const isLab = (rec: PatientMedicalRecord) => Boolean(rec.uploadedBy?.toLowerCase().includes('lab'));
const sourceOf = (rec: PatientMedicalRecord) => (isLab(rec) ? 'Lab reports' : 'Doctor uploads');
const doctorText = (rec: PatientMedicalRecord) =>
  rec.doctorName ? `Dr. ${rec.doctorName.replace(/^Dr\.\s*/i, '')}` : 'Doctor Visit';

function visitLabel(rec: Row): string | null {
  if (!rec.prescriptionId) return null;
  return rec.rx?.prescription_number
    ? `Rx #${rec.rx.prescription_number}`
    : `Visit (${formatDate([rec.prescriptionDate, rec.createdAt].find(Boolean))})`;
}

const FACETS: Facet<Row>[] = [
  { id: 'source', label: 'Sources', allLabel: 'All sources', quick: true, value: sourceOf },
  {
    id: 'prescription',
    label: 'Prescriptions',
    allLabel: 'All prescriptions',
    value: (rec) => visitLabel(rec) ?? 'General documents',
  },
];

/** The figures above the list. They cover every record, whatever is filtered. */
function recordStats(rows: Row[]): StatItem[] {
  const thisMonth = monthKey(new Date().toISOString());
  const visits = new Set(rows.map((r) => r.prescriptionId).filter(Boolean)).size;
  const latest = [...rows].sort((a, b) =>
    String(b.reportDate || b.createdAt).localeCompare(String(a.reportDate || a.createdAt)),
  )[0];
  return [
    {
      id: 'total',
      label: 'Medical records',
      value: rows.length,
      note: latest ? `Latest on ${formatDate(latest.reportDate || latest.createdAt)}` : 'None yet',
      icon: FolderOpen,
    },
    {
      id: 'lab',
      label: 'Lab reports',
      value: rows.filter(isLab).length,
      note: 'Uploaded by the lab',
      icon: FlaskConical,
    },
    {
      id: 'doctor',
      label: 'Doctor uploads',
      value: rows.filter((r) => !isLab(r)).length,
      note: 'Shared by your doctors',
      icon: Stethoscope,
    },
    {
      id: 'linked',
      label: 'Linked to a visit',
      value: rows.filter((r) => r.prescriptionId).length,
      note: 'Attached to a prescription',
      icon: Link2,
    },
    {
      id: 'visits',
      label: 'Prescriptions covered',
      value: visits,
      note: 'Visits with a report or document',
      icon: ScrollText,
    },
    {
      id: 'month',
      label: 'This month',
      value: rows.filter((r) => monthKey([r.reportDate, r.createdAt].find(Boolean)) === thisMonth)
        .length,
      note: 'Reports dated this month',
      icon: CalendarRange,
    },
  ];
}

export default function PatientMedicalRecordsPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadRecords = useCallback(async (): Promise<Row[]> => {
    // Both endpoints answer `{ data: … }`; older ones answered with the payload itself.
    const [recordsRes, rxRes] = await Promise.all([
      api.get<RecordsResponse>('/patient-portal/medical-records'),
      api.get<PrescriptionsResponse>('/patient-portal/prescriptions'),
    ]);
    const recPayload = recordsRes.data.data ?? recordsRes.data;
    const records = Array.isArray(recPayload.records) ? recPayload.records : [];
    const rxPayload = Array.isArray(rxRes.data) ? rxRes.data : rxRes.data.data;
    const prescriptions = Array.isArray(rxPayload) ? rxPayload : [];
    const byId = new Map(prescriptions.map((rx) => [rx.id, rx]));
    return records.map((rec) => ({
      ...rec,
      rx: rec.prescriptionId ? (byId.get(rec.prescriptionId) ?? null) : null,
    }));
  }, []);
  const resource = usePortalList(loadRecords, 'medical records');
  const stats = useMemo(() => recordStats(resource.items), [resource.items]);

  const handleOpenFile = async (record: PatientMedicalRecord, download: boolean) => {
    try {
      setDownloadingId(record.id);
      const response = await api.get(
        `/patient-portal/medical-records/${record.id}/file${download ? '?download=true' : ''}`,
        { responseType: 'blob' },
      );
      const mimeType =
        record.fileType ||
        (typeof response.headers['content-type'] === 'string'
          ? response.headers['content-type']
          : 'application/pdf');
      const blob = new Blob([response.data], { type: mimeType });
      const url = window.URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', record.fileName || 'medical-report.pdf');
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
    } catch {
      void message.error('Unable to open this medical document.');
    } finally {
      setDownloadingId(null);
    }
  };

  const columns: Column<Row>[] = [
    {
      id: 'test',
      header: 'Test / document',
      hideable: false,
      sort: (rec) => (rec.testName || rec.fileName).toLowerCase(),
      exportAs: [
        { header: 'Test / document', value: (rec) => rec.testName || rec.fileName },
        { header: 'File', value: (rec) => rec.fileName },
      ],
      cell: (rec) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <FlaskConical size={14} className="shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate text-sm font-semibold text-slate-900">
              {rec.testName || rec.fileName}
            </span>
          </div>
          <span className="truncate text-xs text-slate-500">
            {rec.fileName} · {formatBytes(rec.fileSize)}
          </span>
        </div>
      ),
    },
    {
      id: 'prescription',
      header: 'Prescription / visit',
      sort: (rec) => visitLabel(rec) ?? '',
      exportAs: [
        { header: 'Prescription / visit', value: (rec) => visitLabel(rec) ?? 'General document' },
        { header: 'Doctor', value: (rec) => rec.doctorName },
      ],
      cell: (rec) =>
        rec.prescriptionId ? (
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void navigate(`/patient/prescriptions/${rec.prescriptionId}`);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-sm font-semibold text-blue-600 hover:text-blue-700 hover:underline"
            >
              <FileText size={14} className="shrink-0" aria-hidden="true" />
              <span>
                {rec.rx?.prescription_number
                  ? `Rx #${rec.rx.prescription_number}`
                  : 'View Prescription'}
              </span>
            </button>
            <span className="text-xs text-slate-500">
              {doctorText(rec)}
              {rec.prescriptionDate ? ` · ${formatDate(rec.prescriptionDate)}` : ''}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">General Document</span>
        ),
    },
    {
      id: 'source',
      header: 'Uploaded by',
      sort: (rec) => sourceOf(rec),
      exportAs: [
        { header: 'Source', value: sourceOf },
        { header: 'Uploaded by', value: (rec) => rec.uploaderName },
      ],
      cell: (rec) => (
        <div className="flex flex-col gap-1">
          <div>
            <StatusPill
              label={isLab(rec) ? 'Lab Report' : rec.uploadedBy || 'Doctor Upload'}
              tone={isLab(rec) ? 'green' : 'blue'}
            />
          </div>
          {rec.uploaderName && <span className="text-xs text-slate-500">{rec.uploaderName}</span>}
        </div>
      ),
    },
    {
      id: 'reportDate',
      header: 'Report date',
      sort: (rec) => String(rec.reportDate || rec.createdAt),
      exportValue: (rec) => formatDate(rec.reportDate || rec.createdAt),
      cell: (rec) => (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <Calendar size={13} className="text-slate-400" aria-hidden="true" />
          {formatDate(rec.reportDate || rec.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <DataView<Row>
      prefsKey="patient-medical-records"
      layout="workspace"
      accent="teal"
      summary={
        resource.error && !resource.syncedAt ? null : (
          <StatStrip label="Medical record summary" items={stats} loading={!resource.syncedAt} />
        )
      }
      title="Medical Records"
      subtitle="Lab reports and medical documents uploaded by your doctors and labs, linked to your prescriptions."
      icon={FolderOpen}
      noun="record"
      nounPlural="records"
      resource={resource}
      searchPlaceholder="Search test name, file, doctor, or prescription #…"
      searchFields={(rec) => [
        rec.testName,
        rec.fileName,
        rec.doctorName,
        rec.uploaderName,
        rec.notes,
        rec.rx?.prescription_number,
        rec.rx?.diagnosis,
      ]}
      facets={FACETS}
      dateOf={(rec) => rec.reportDate || rec.createdAt}
      dateLabel="Report"
      columns={columns}
      canCreate={false}
      canUpdate={false}
      canDelete={false}
      nameOf={(rec) => rec.testName || rec.fileName}
      // Clicking a row opens the document; the View button shows the record in a drawer.
      onRowClick={(rec) => {
        void handleOpenFile(rec, false);
      }}
      view="drawer"
      viewProfile={(rec) => ({
        name: rec.testName || rec.fileName,
        sub: visitLabel(rec) ?? 'General document',
        status: { label: isLab(rec) ? 'Lab report' : 'Doctor upload', active: true },
      })}
      viewOpenLabel="Open document"
      viewExtra={(rec) => (
        <div className="space-y-3">
          {rec.notes && (
            <div>
              <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                Notes
              </div>
              <p className="m-0 mt-0.5 text-sm whitespace-pre-wrap text-slate-800">{rec.notes}</p>
            </div>
          )}
          <button
            type="button"
            disabled={downloadingId === rec.id}
            onClick={() => {
              void handleOpenFile(rec, true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50"
          >
            <Download size={13} aria-hidden="true" /> Download
          </button>
        </div>
      )}
      emptyTitle="No medical records yet"
      emptyHint="Lab reports and medical documents uploaded by your doctors or labs will appear here."
      rowActions={(rec) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={downloadingId === rec.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleOpenFile(rec, false);
            }}
            className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50"
            title="Open Document"
            aria-label="Open Document"
          >
            <ExternalLink size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={downloadingId === rec.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleOpenFile(rec, true);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50"
            title="Download Document"
            aria-label="Download Document"
          >
            <Download size={12} aria-hidden="true" /> Download
          </button>
        </div>
      )}
      keepDefaultActions
      minTableWidth={760}
    />
  );
}
