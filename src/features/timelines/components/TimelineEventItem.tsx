import { Button, Image, message } from 'antd';
import {
  Activity,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  FlaskConical,
  FolderOpen,
  type LucideIcon,
  Pill,
  ScanLine,
  ScrollText,
  Stethoscope,
  StickyNote,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  describeDocumentError,
  downloadFile,
  fetchProtectedFile,
  isProtectedFileUrl,
  openFile,
  resolveStoredDocumentUrl,
} from '@/utils/fileUrl';

import { temperatureText } from '../../prescriptions/utils/vitalUnits';
import type { TimelineEvent } from '../types/patientTimelines';

interface TimelineMedicineItem {
  name?: string;
  medicineName?: string;
  dosage?: string;
  strength?: string;
  frequency?: string;
  duration?: string | number;
  foodTiming?: string;
  instructions?: string;
  foodInstruction?: string;
}

interface BadgeTone {
  /** Category chip in the card header. */
  chip: string;
  /** Round icon node on the timeline rail. */
  node: string;
  /** Thin bar on the card's left edge. */
  accent: string;
}

interface BadgeConfig extends BadgeTone {
  icon: LucideIcon;
  label: string;
}

const TONES = {
  teal: { chip: 'bg-teal-50 text-teal-800 ring-teal-200', node: 'bg-teal-50 text-teal-700 ring-teal-200', accent: 'bg-teal-500' },
  cyan: { chip: 'bg-cyan-50 text-cyan-800 ring-cyan-200', node: 'bg-cyan-50 text-cyan-700 ring-cyan-200', accent: 'bg-cyan-500' },
  amber: { chip: 'bg-amber-50 text-amber-800 ring-amber-200', node: 'bg-amber-50 text-amber-700 ring-amber-200', accent: 'bg-amber-500' },
  sky: { chip: 'bg-sky-50 text-sky-800 ring-sky-200', node: 'bg-sky-50 text-sky-700 ring-sky-200', accent: 'bg-sky-500' },
  emerald: { chip: 'bg-emerald-50 text-emerald-800 ring-emerald-200', node: 'bg-emerald-50 text-emerald-700 ring-emerald-200', accent: 'bg-emerald-500' },
  violet: { chip: 'bg-violet-50 text-violet-800 ring-violet-200', node: 'bg-violet-50 text-violet-700 ring-violet-200', accent: 'bg-violet-500' },
  orange: { chip: 'bg-orange-50 text-orange-800 ring-orange-200', node: 'bg-orange-50 text-orange-700 ring-orange-200', accent: 'bg-orange-500' },
  slate: { chip: 'bg-slate-100 text-slate-700 ring-slate-200', node: 'bg-slate-100 text-slate-600 ring-slate-200', accent: 'bg-slate-400' },
} satisfies Record<string, BadgeTone>;

const statusTone = (status: string): string => {
  const value = status.toLowerCase();
  if (['completed', 'done', 'delivered', 'active'].includes(value)) return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  if (['cancelled', 'canceled', 'stopped', 'rejected', 'missed'].includes(value)) return 'bg-rose-50 text-rose-700 ring-rose-200';
  if (['pending', 'scheduled', 'ordered', 'in progress'].includes(value)) return 'bg-amber-50 text-amber-700 ring-amber-200';
  return 'bg-slate-100 text-slate-600 ring-slate-200';
};

interface TimelineEventItemProps {
  event: TimelineEvent;
  isLast?: boolean;
}

export const TimelineEventItem: React.FC<TimelineEventItemProps> = ({
  event,
  isLast = false,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [previewVisible, setPreviewVisible] = useState<boolean>(false);
  // Blob URL of a protected image: an <img> request cannot send the Authorization header.
  const [protectedImageSrc, setProtectedImageSrc] = useState<string>('');

  useEffect(
    () => () => {
      if (protectedImageSrc) URL.revokeObjectURL(protectedImageSrc);
    },
    [protectedImageSrc],
  );

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // Do not toggle if clicking on interactive elements or inside the expanded details area
    if (target.closest('button, a, [data-expanded-content]')) {
      return;
    }
    setIsExpanded((prev) => !prev);
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) {
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setIsExpanded((prev) => !prev);
    }
  };

  // Parse formatted clinical date
  const formatEventDate = (dateStr?: string) => {
    if (!dateStr) return { date: '—', time: '' };
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return { date: dateStr, time: '' };
      const date = d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      const time = d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return { date, time };
    } catch {
      return { date: dateStr, time: '' };
    }
  };

  const { date: formattedDate, time: formattedTime } = formatEventDate(event.occurred_at);

  // Event category styling tokens: each type keeps its own colour so the feed scans quickly.
  const getBadgeConfig = (): BadgeConfig => {
    switch (event.type) {
      case 'CONSULTATION':
        return { icon: Stethoscope, label: 'Consultation', ...TONES.teal };
      case 'PRESCRIPTION':
        return { icon: ScrollText, label: 'Prescription', ...TONES.cyan };
      case 'MEDICINE_STARTED':
      case 'MEDICINE_CHANGED':
      case 'MEDICINE_STOPPED':
        return {
          icon: Pill,
          label:
            event.type === 'MEDICINE_STARTED'
              ? 'Medicine Started'
              : event.type === 'MEDICINE_CHANGED'
                ? 'Medicine Changed'
                : 'Medicine Stopped',
          ...TONES.amber,
        };
      case 'LAB_TEST_ORDERED':
        return { icon: FlaskConical, label: 'Investigation Ordered', ...TONES.sky };
      case 'LAB_REPORT':
        return { icon: FileCheck, label: 'Lab Report', ...TONES.emerald };
      case 'IMAGING':
        return { icon: ScanLine, label: 'Imaging Scan', ...TONES.violet };
      case 'APPOINTMENT':
      case 'FOLLOW_UP':
        return {
          icon: CalendarClock,
          label: event.type === 'FOLLOW_UP' ? 'Follow-up Scheduled' : 'Appointment',
          ...TONES.orange,
        };
      case 'DOCTOR_NOTE':
        return { icon: StickyNote, label: 'Doctor Note', ...TONES.slate };
      case 'MEDICAL_RECORD':
      default:
        return { icon: FolderOpen, label: 'Medical Record', ...TONES.teal };
    }
  };

  const badge = getBadgeConfig();
  const BadgeIcon = badge.icon;
  const details = event.details ?? {};
  const medicines: TimelineMedicineItem[] = (event.medicines as TimelineMedicineItem[] | undefined) ?? (details.medicines as TimelineMedicineItem[] | undefined) ?? [];
  const vitals = details.vitals as Record<string, string | number | undefined> | undefined;
  const rawDoc = (details.documentUrl ?? details.document_url ?? details.prescriptionUrl ?? details.imageUrl) as string | undefined;
  // Keys and unsigned bucket URLs resolve through the authenticated backend
  // proxy; the bucket is private and is never addressed directly.
  const documentUrl = resolveStoredDocumentUrl(rawDoc);

  // Test the stored reference, not the resolved URL: a proxied key carries its
  // file extension inside the query string.
  const isImage = typeof documentUrl === 'string' && (
    /\.(png|jpe?g|webp|gif|svg)$/i.test(String(rawDoc).split('?')[0] ?? '') ||
    String(details.file_type ?? details.fileType ?? '').toLowerCase().startsWith('image/')
  );
  const documentName = details.fileName ? String(details.fileName) : undefined;
  const imageSrc = isProtectedFileUrl(documentUrl) ? protectedImageSrc : documentUrl;

  const handleViewDocument = async () => {
    if (!documentUrl) return;
    if (!isImage) {
      await openFile(documentUrl, documentName);
      return;
    }
    if (!imageSrc) {
      try {
        setProtectedImageSrc(URL.createObjectURL(await fetchProtectedFile(documentUrl)));
      } catch (err) {
        void message.error(await describeDocumentError(err));
        return;
      }
    }
    setPreviewVisible(true);
  };

  return (
    <div className="relative pl-9 sm:pl-11 pb-2.5">
      {/* Vertical Rail Connector Line */}
      {!isLast && (
        <div className="absolute left-[13px] sm:left-[15px] top-8 bottom-0 w-px bg-slate-200" />
      )}

      {/* Chronological Icon Node */}
      <div
        className={`absolute left-0 sm:left-0.5 top-2 w-7 h-7 rounded-full ring-1 ${badge.node} flex items-center justify-center shadow-[0_0_0_3px_#f8fafc]`}
        aria-hidden="true"
      >
        <BadgeIcon className="w-3.5 h-3.5" />
      </div>

      {/* Event Card Container with Click-to-Expand */}
      <div
        className={`relative bg-white rounded-lg border shadow-2xs transition-all overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
          isExpanded
            ? 'border-teal-300 shadow-[0_4px_14px_rgba(15,118,110,0.08)]'
            : 'border-slate-200 hover:border-teal-200 hover:shadow-[0_2px_10px_rgba(15,23,42,0.06)]'
        }`}
        onClick={handleCardClick}
        onKeyDown={handleCardKeyDown}
        tabIndex={0}
        role="button"
        aria-expanded={isExpanded}
        aria-label={`${event.title} timeline event`}
      >
        <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${badge.accent}`} aria-hidden="true" />
        {/* Event Header Row */}
        <div className="pl-3.5 pr-2.5 sm:pr-3 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-slate-100 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ring-1 ring-inset ${badge.chip}`}
            >
              <BadgeIcon className="w-3 h-3" />
              <span>{badge.label}</span>
            </span>

            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-slate-700 tabular-nums">
              <Calendar className="w-3 h-3 text-slate-400" />
              {formattedDate}
            </span>
            {formattedTime && (
              <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-500 tabular-nums">
                <Clock3 className="w-3 h-3 text-slate-400" />
                {formattedTime}
              </span>
            )}

            {event.status && (
              <span
                className={`inline-flex items-center px-1.5 py-px rounded text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${statusTone(event.status)}`}
              >
                {event.status}
              </span>
            )}
          </div>

          {/* Doctor Info */}
          {event.doctor && (
            <div className="flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
              <span className="w-5 h-5 rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-100 flex items-center justify-center shrink-0">
                <Stethoscope className="w-3 h-3" />
              </span>
              <span className="font-semibold text-slate-800 truncate">{event.doctor.name}</span>
              {event.doctor.specialization && (
                <span className="text-slate-400 truncate hidden md:inline">· {event.doctor.specialization}</span>
              )}
            </div>
          )}
        </div>

        {/* Event Summary Body - Compact 2-Column Layout */}
        <div className="pl-3.5 pr-2.5 sm:pr-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {/* Left Section: Event Title, Summary & Diagnosis */}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-[13.5px] font-semibold text-slate-900 tracking-tight leading-snug">
              {event.title}
            </div>

            {event.summary && (
              <div className="text-xs text-slate-500 leading-normal line-clamp-2">
                {event.summary}
              </div>
            )}

            {details.diagnosis && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Diagnosis</span>
                <span className="inline-flex items-center px-1.5 py-px rounded bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 text-[11px] font-medium">
                  {details.diagnosis}
                </span>
              </div>
            )}
          </div>

          {/* Right Section: Medicine Count / Document Action & View Details */}
          <div className="shrink-0 flex flex-row flex-wrap sm:flex-col items-center sm:items-end justify-start sm:justify-center gap-1.5 sm:text-right">
            {/* Prescriptions: Medicine count indicator */}
            {event.type === 'PRESCRIPTION' && medicines.length > 0 && (
              <div className="text-[11px] text-cyan-800 font-semibold whitespace-nowrap flex items-center gap-1 bg-cyan-50 ring-1 ring-inset ring-cyan-200 px-2 py-0.5 rounded-md">
                <Pill className="w-3 h-3 text-cyan-700" />
                <span>
                  {medicines.length} {medicines.length === 1 ? 'medicine prescribed' : 'medicines prescribed'}
                </span>
              </div>
            )}

            {/* Document button if present */}
            {documentUrl && (
              <div className="flex items-center gap-2">
                {isImage && imageSrc && (
                  <Image
                    style={{ display: 'none' }}
                    src={imageSrc}
                    preview={{
                      visible: previewVisible,
                      src: imageSrc,
                      onVisibleChange: (value) => setPreviewVisible(value),
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleViewDocument();
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-teal-800 bg-white hover:bg-teal-50 px-2 py-1 rounded-md border border-teal-200 hover:border-teal-300 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  View Document
                </button>
              </div>
            )}

            {/* View / Hide Details Action */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsExpanded((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-teal-700 hover:text-teal-900 hover:bg-teal-50 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer"
              aria-label={isExpanded ? 'Hide details' : 'View details'}
            >
              <span>{isExpanded ? 'Hide Details' : 'View Details'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-teal-700" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-teal-700" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Expanded Clinical Details */}
        {isExpanded && (
          <div
            data-expanded-content="true"
            className="pl-3.5 pr-2.5 sm:pr-3 pb-3 pt-2.5 border-t border-slate-100 bg-slate-50/60 space-y-2.5 text-xs cursor-default"
          >
            {/* Consultation Notes */}
            {Boolean(details.consultation_notes ?? details.notes) && (
              <div className="space-y-1">
                <div className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] flex items-center gap-1">
                  <FileText className="w-3 h-3 text-slate-400" />
                  Clinical & Consultation Notes
                </div>
                <div className="p-2 bg-white border border-slate-200 rounded-md text-slate-800 leading-relaxed font-normal">
                  {details.consultation_notes ?? details.notes}
                </div>
              </div>
            )}

            {/* Vitals Summary */}
            {vitals && Object.keys(vitals).length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] flex items-center gap-1">
                  <Activity className="w-3 h-3 text-teal-600" />
                  Recorded Patient Vitals
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {vitals.bp && (
                    <div className="p-1.5 bg-white border border-slate-200 rounded text-center">
                      <div className="text-[10px] text-slate-400">Blood Pressure</div>
                      <div className="font-bold text-slate-800">{vitals.bp}</div>
                    </div>
                  )}
                  {vitals.pulse && (
                    <div className="p-1.5 bg-white border border-slate-200 rounded text-center">
                      <div className="text-[10px] text-slate-400">Pulse</div>
                      <div className="font-bold text-slate-800">{vitals.pulse} bpm</div>
                    </div>
                  )}
                  {vitals.weight_kg && (
                    <div className="p-1.5 bg-white border border-slate-200 rounded text-center">
                      <div className="text-[10px] text-slate-400">Weight</div>
                      <div className="font-bold text-slate-800">{vitals.weight_kg} kg</div>
                    </div>
                  )}
                  {vitals.temp && (
                    <div className="p-1.5 bg-white border border-slate-200 rounded text-center">
                      <div className="text-[10px] text-slate-400">Temperature</div>
                      <div className="font-bold text-slate-800">{temperatureText(vitals.temp)}</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Prescribed Medicines Table */}
            {medicines.length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] flex items-center gap-1">
                  <Pill className="w-3 h-3 text-cyan-700" />
                  Prescribed Medicines Breakdown
                </div>
                <div className="overflow-auto max-h-[300px] bg-white border border-slate-200 rounded-md no-scrollbar">
                  <table className="w-full text-left text-xs" style={{ minWidth: 460 }}>
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold shadow-xs">
                      <tr>
                        <th className="py-2 px-3 sticky top-0 z-10 bg-slate-50">Medicine</th>
                        <th className="py-2 px-3 sticky top-0 z-10 bg-slate-50">Dosage / Strength</th>
                        <th className="py-2 px-3 sticky top-0 z-10 bg-slate-50">Frequency</th>
                        <th className="py-2 px-3 sticky top-0 z-10 bg-slate-50">Duration</th>
                        <th className="py-2 px-3 sticky top-0 z-10 bg-slate-50">Instructions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {medicines.map((m, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/50">
                          <td className="py-1.5 px-2 font-semibold text-slate-900">
                            {m.name ?? m.medicineName}
                          </td>
                          <td className="py-1.5 px-2 text-slate-600">
                            {m.dosage ?? m.strength ?? '1 Tab'}
                          </td>
                          <td className="py-1.5 px-2 text-slate-600">
                            {m.frequency ?? 'Once Daily'}
                          </td>
                          <td className="py-1.5 px-2 text-slate-600">
                            {m.duration ? `${m.duration} Days` : '—'}
                          </td>
                          <td className="py-1.5 px-2 text-slate-500 italic">
                            {m.foodTiming ?? m.instructions ?? m.foodInstruction ?? 'After food'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Lab Test Reports or Investigation Details */}
            {(event.type === 'LAB_REPORT' || event.type === 'LAB_TEST_ORDERED' || event.type === 'IMAGING') && (
              <div className="p-2 bg-white border border-slate-200 rounded-md space-y-1.5">
                <div className="font-semibold text-slate-700 text-xs flex items-center justify-between">
                  <span>Investigation Details:</span>
                  <span className="text-slate-400 font-normal">Reference ID: #{event.reference_id?.slice(0, 8) ?? 'N/A'}</span>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                  {details.testName && <div><strong>Test:</strong> {details.testName}</div>}
                  {details.status && <div><strong>Status:</strong> {details.status}</div>}
                  {details.fileName && <div><strong>File:</strong> {details.fileName}</div>}
                </div>
                {documentUrl && (
                  <div className="pt-1 flex items-center gap-3">
                    <Button
                      size="small"
                      type="link"
                      onClick={() => { void handleViewDocument(); }}
                      icon={<ExternalLink className="w-3.5 h-3.5" />}
                      className="!p-0 !text-teal-800 font-semibold"
                    >
                      {isImage ? 'Preview Attached Report' : 'Open Attached Document'}
                    </Button>
                    <Button
                      size="small"
                      type="link"
                      onClick={() => { void downloadFile(documentUrl, documentName); }}
                      icon={<Download className="w-3.5 h-3.5" />}
                      className="!p-0 !text-teal-700 font-semibold"
                    >
                      Download File
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Follow-up Details */}
            {details.follow_up_date && (
              <div className="p-2 bg-amber-50/60 border border-amber-200 rounded-md space-y-1">
                <div className="font-semibold text-amber-900 text-xs flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-700" />
                  Scheduled Follow-up Date: {details.follow_up_date}
                </div>
                {details.instructions && (
                  <div className="text-amber-800 text-xs">
                    Instructions: {details.instructions}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
