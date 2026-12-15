import { Download, Eye, FileText, FolderOpen, Loader2, Pencil, Phone, Trash2 } from 'lucide-react';

import { Badge, type BadgeTone, cx } from '../../../components/ui/primitives';
import { formatDate, titleCase } from '../../../lib/format';
import type { MedicalRecord } from '../types/medicalRecords';

/** Cells and card of the Medical Records list. */

const UPLOADER_TONE: Record<string, BadgeTone> = {
  ADMIN: 'violet',
  DOCTOR: 'blue',
  LAB: 'amber',
  PATIENT: 'green',
};

export const categoryLabel = (r: MedicalRecord): string =>
  r.isExternal ? 'External Record' : 'Prescribed Lab Test';

export function CategoryBadge({ record: r }: { record: MedicalRecord }) {
  return <Badge tone={r.isExternal ? 'violet' : 'blue'}>{categoryLabel(r)}</Badge>;
}

export function UploaderBadge({ uploadedBy }: { uploadedBy: string }) {
  return (
    <Badge tone={UPLOADER_TONE[uploadedBy.toUpperCase()] ?? 'neutral'}>
      {titleCase(uploadedBy)}
    </Badge>
  );
}

function formatFileSize(bytes: number): string {
  if (!bytes) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const fileLine = (r: MedicalRecord): string =>
  `${r.fileName} · ${formatFileSize(r.fileSize)}`;

export interface RecordActions {
  onPreview: () => void;
  /** Saves the file in place (see useDownloadMedicalRecord); no new tab is opened. */
  onDownload: () => void;
  /** True while this record's file is being downloaded. */
  downloading?: boolean | undefined;
  /** Left out when the user may not edit (or delete). */
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}

/** Preview, download, edit and delete buttons of one record, in the table and on its card. */
export function RecordActionButtons({
  record: r,
  onPreview,
  onDownload,
  downloading = false,
  onEdit,
  onDelete,
}: RecordActions & { record: MedicalRecord }) {
  const actions = [
    { label: 'Preview', title: 'Preview document', icon: Eye, onClick: onPreview },
    {
      label: 'Download',
      title: 'Download document',
      icon: downloading ? Loader2 : Download,
      onClick: downloading ? undefined : onDownload,
      busy: downloading,
    },
    { label: 'Edit', title: 'Edit metadata', icon: Pencil, onClick: onEdit },
    { label: 'Delete', title: 'Delete record', icon: Trash2, onClick: onDelete },
  ];
  return (
    // Clicks here must not also open the record.
    <div
      role="presentation"
      className="flex items-center gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      {actions.map(
        ({ label, title, icon: Icon, onClick, busy }) =>
          (onClick !== undefined || busy) && (
            <button
              key={label}
              type="button"
              className={cx(
                'ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors',
                label === 'Delete'
                  ? 'hover:bg-rose-50 hover:text-rose-600'
                  : 'hover:bg-blue-50 hover:text-blue-600',
              )}
              onClick={onClick}
              disabled={busy}
              aria-busy={busy ? true : undefined}
              title={title}
              aria-label={`${label} ${r.testName}`}
            >
              <Icon size={14} className={busy ? 'animate-spin' : undefined} aria-hidden="true" />
            </button>
          ),
      )}
    </div>
  );
}

/** One record in the Cards view; the same build as PatientCard. */
export function MedicalRecordCard({
  record: r,
  onOpenDossier,
  ...actions
}: RecordActions & {
  record: MedicalRecord; /** Left out on the patient's own page. */
  onOpenDossier?: () => void;
}) {
  return (
    // The buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={`record-card-${r.id}`}
      className="flex w-full min-w-0 cursor-pointer flex-col justify-between space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300"
      onClick={actions.onPreview}
    >
      <div className="min-w-0 space-y-3">
        {/* Header: document, file, category */}
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-linear-to-br from-emerald-500 to-teal-600 text-white">
              <FileText size={17} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h4
                className="truncate text-xs font-bold text-slate-900 sm:text-sm"
                title={r.testName}
              >
                {r.testName}
              </h4>
              <div className="mt-0.5 truncate text-[11px] text-slate-500" title={r.fileName}>
                {fileLine(r)}
              </div>
            </div>
          </div>
          <span className="shrink-0">
            <Badge tone={r.isExternal ? 'violet' : 'blue'}>
              {r.isExternal ? 'External' : 'Prescribed'}
            </Badge>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px]">
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Patient</span>
            <span className="block truncate font-medium text-slate-800" title={r.patientName}>
              {r.patientName}
            </span>
            <span className="flex items-center gap-1 text-[10px] text-slate-500">
              {r.patientPhone && <Phone size={10} className="shrink-0" aria-hidden="true" />}
              {r.patientPhone ?? 'No mobile number'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Report date</span>
            <span className="block truncate font-medium text-slate-800">
              {formatDate(r.reportDate)}
            </span>
            <span className="block truncate text-[10px] text-slate-500" title={r.uploaderName}>
              By {r.uploaderName || titleCase(r.uploadedBy)}
            </span>
          </div>
        </div>

        {r.notes && (
          <p className="m-0 line-clamp-2 text-[11px] text-slate-500" title={r.notes}>
            {r.notes}
          </p>
        )}
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-slate-100 pt-2">
        {onOpenDossier ? (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-teal-200/60 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDossier();
            }}
            title="Open patient dossier"
            aria-label={`Open dossier of ${r.patientName}`}
          >
            <FolderOpen size={12} aria-hidden="true" />
            <span>Dossier</span>
          </button>
        ) : (
          <span />
        )}
        <RecordActionButtons record={r} {...actions} />
      </div>
    </div>
  );
}
