import { App } from 'antd';
import { Calendar, Download, Eye, FileText, FlaskConical } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  CommonFilterBar,
  CommonPageHeader,
  CommonPagination,
  CommonTable,
  type CommonTableColumn,
  StatusPill,
} from '../../components/ui/CommonTable';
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
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function PatientMedicalRecordsPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();

  const [records, setRecords] = useState<PatientMedicalRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<PatientPrescriptionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [prescriptionFilter, setPrescriptionFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const fetchMedicalRecords = useCallback(async () => {
    try {
      setLoading(true);
      const [recordsRes, rxRes] = await Promise.all([
        api.get('/patient-portal/medical-records'),
        api.get('/patient-portal/prescriptions'),
      ]);

      const recPayload = recordsRes.data?.data ?? recordsRes.data ?? {};
      setRecords(Array.isArray(recPayload.records) ? recPayload.records : []);

      const rxPayload = rxRes.data?.data ?? rxRes.data ?? [];
      setPrescriptions(Array.isArray(rxPayload) ? rxPayload : []);
    } catch (err: any) {
      void message.error(err?.response?.data?.error || 'Failed to load medical records.');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    void fetchMedicalRecords();
  }, [fetchMedicalRecords]);

  const prescriptionMap = useMemo(() => {
    const map = new Map<string, PatientPrescriptionSummary>();
    for (const rx of prescriptions) {
      map.set(rx.id, rx);
    }
    return map;
  }, [prescriptions]);

  const prescriptionOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const rec of records) {
      if (!rec.prescriptionId) continue;
      const rx = prescriptionMap.get(rec.prescriptionId);
      const label = rx?.prescription_number
        ? `Rx #${rx.prescription_number}`
        : `Visit (${formatDate(rec.prescriptionDate || rec.createdAt)})`;
      seen.set(rec.prescriptionId, label);
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
  }, [records, prescriptionMap]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((rec) => {
      const isLab = rec.uploadedBy?.toLowerCase().includes('lab');
      if (sourceFilter === 'lab' && !isLab) return false;
      if (sourceFilter === 'doctor' && isLab) return false;
      if (prescriptionFilter !== 'all' && rec.prescriptionId !== prescriptionFilter) return false;

      if (!q) return true;
      const rx = rec.prescriptionId ? prescriptionMap.get(rec.prescriptionId) : undefined;
      return [
        rec.testName,
        rec.fileName,
        rec.doctorName,
        rec.uploaderName,
        rec.notes,
        rx?.prescription_number,
        rx?.diagnosis,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [records, sourceFilter, prescriptionFilter, searchTerm, prescriptionMap]);

  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / perPage));
  const current = Math.min(page, pageCount);
  const startIdx = (current - 1) * perPage;
  const pageRows = filteredRecords.slice(startIdx, startIdx + perPage);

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

  const columns: CommonTableColumn<PatientMedicalRecord>[] = [
    {
      id: 'prescription',
      header: 'Prescription / Visit',
      cell: (rec: PatientMedicalRecord) => {
        const rx = rec.prescriptionId ? prescriptionMap.get(rec.prescriptionId) : undefined;
        if (!rec.prescriptionId) {
          return <span className="text-xs text-slate-400">General Document</span>;
        }
        return (
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/patient/prescriptions/${rec.prescriptionId}`);
              }}
              className="inline-flex items-center gap-1.5 text-left text-sm font-semibold text-blue-600 hover:text-blue-700 hover:underline bg-transparent border-0 p-0 cursor-pointer"
            >
              <FileText size={14} className="shrink-0" />
              <span>{rx?.prescription_number ? `Rx #${rx.prescription_number}` : 'View Prescription'}</span>
            </button>
            <span className="text-xs text-slate-500">
              {rec.doctorName ? `Dr. ${rec.doctorName.replace(/^Dr\.\s*/i, '')}` : 'Doctor Visit'}
              {rec.prescriptionDate ? ` · ${formatDate(rec.prescriptionDate)}` : ''}
            </span>
          </div>
        );
      },
    },
    {
      id: 'test',
      header: 'Test / Document',
      cell: (rec: PatientMedicalRecord) => (
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-center gap-1.5">
            <FlaskConical size={14} className="text-slate-500 shrink-0" />
            <span className="font-semibold text-slate-900 text-sm truncate">
              {rec.testName || rec.fileName}
            </span>
          </div>
          <span className="text-xs text-slate-500 truncate">
            {rec.fileName} · {formatBytes(rec.fileSize)}
          </span>
        </div>
      ),
    },
    {
      id: 'source',
      header: 'Uploaded By',
      cell: (rec: PatientMedicalRecord) => {
        const isLab = rec.uploadedBy?.toLowerCase().includes('lab');
        return (
          <div className="flex flex-col gap-1">
            <div>
              <StatusPill
                label={isLab ? 'Lab Report' : rec.uploadedBy || 'Doctor Upload'}
                tone={isLab ? 'green' : 'blue'}
              />
            </div>
            {rec.uploaderName && (
              <span className="text-xs text-slate-500">{rec.uploaderName}</span>
            )}
          </div>
        );
      },
    },
    {
      id: 'reportDate',
      header: 'Report Date',
      cell: (rec: PatientMedicalRecord) => (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <Calendar size={13} className="text-slate-400" />
          {formatDate(rec.reportDate || rec.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      <div className="shrink-0">
        <CommonPageHeader
          title="Medical Records"
          subtitle="View lab reports and medical documents uploaded by your doctors and labs, linked to your prescriptions."
          loading={loading}
          onRefresh={() => {
            void fetchMedicalRecords();
          }}
        />
      </div>

      <div className="bg-white border border-slate-200/90 rounded-lg shadow-2xs overflow-hidden flex flex-col flex-1 min-h-0">
        <CommonFilterBar
          className="!justify-start shrink-0"
          search={searchTerm}
          onSearchChange={(val) => {
            setSearchTerm(val);
            setPage(1);
          }}
          searchPlaceholder="Search test name, file, doctor, or prescription #..."
          dropdowns={[
            {
              id: 'source',
              label: 'Source',
              allLabel: 'All Sources',
              value: sourceFilter === 'all' ? '' : sourceFilter,
              onChange: (val) => {
                setSourceFilter(val || 'all');
                setPage(1);
              },
              options: [
                { value: 'lab', label: 'Lab Reports' },
                { value: 'doctor', label: 'Doctor Uploads' },
              ],
            },
            ...(prescriptionOptions.length > 0
              ? [
                {
                  id: 'prescription',
                  label: 'Prescription',
                  allLabel: 'All Prescriptions',
                  value: prescriptionFilter === 'all' ? '' : prescriptionFilter,
                  onChange: (val: string) => {
                    setPrescriptionFilter(val || 'all');
                    setPage(1);
                  },
                  options: prescriptionOptions,
                },
              ]
              : []),
          ]}
          hasActiveFilters={
            Boolean(searchTerm.trim()) || sourceFilter !== 'all' || prescriptionFilter !== 'all'
          }
          onReset={() => {
            setSearchTerm('');
            setSourceFilter('all');
            setPrescriptionFilter('all');
            setPage(1);
          }}
        />

        <div className="flex-1 min-h-0 overflow-y-auto [&>div]:border-0 [&>div]:rounded-none [&>div]:shadow-none">
          <CommonTable<PatientMedicalRecord>
            columns={columns}
            data={pageRows}
            loading={loading}
            onRowClick={(rec) => void handleOpenFile(rec, false)}
            rowActions={(rec) => (
              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  disabled={downloadingId === rec.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleOpenFile(rec, false);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-50"
                  title="View Document"
                  aria-label="View Document"
                >
                  <Eye size={13} />
                </button>
                <button
                  type="button"
                  disabled={downloadingId === rec.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleOpenFile(rec, true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  title="Download Document"
                  aria-label="Download Document"
                >
                  <Download size={12} /> Download
                </button>
              </div>
            )}
            emptyState={
              <div className="py-10 text-center">
                <FlaskConical size={36} className="text-slate-300 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-600">
                  No medical records found
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Lab reports and medical documents uploaded by your doctors or labs will appear here.
                </div>
              </div>
            }
          />
        </div>

        <CommonPagination
          total={filteredRecords.length}
          startIdx={filteredRecords.length === 0 ? 0 : startIdx + 1}
          endIdx={startIdx + pageRows.length}
          nounPlural="records"
          page={current}
          pageCount={pageCount}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={(n) => {
            setPerPage(n);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
}
