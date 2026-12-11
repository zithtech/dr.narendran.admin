import {
  CalendarClock,
  Clock,
  Eye,
  type LucideIcon,
  Mail,
  Pencil,
  Phone,
  Trash2,
} from 'lucide-react';

import { initials, timeAgo } from '../lib/format';
import type { Doctor } from './DoctorModal';
import { DoctorQualificationTable } from './DoctorQualificationBadge';
import { CopyableCode } from './ui/CopyableCode';
import { Badge, cx, StatusDot } from './ui/primitives';
import { ProfilePhoto } from './ui/ProfilePhoto';

export function experienceLabel(years: number | null | undefined): string | null {
  return years == null ? null : `${years} ${years === 1 ? 'year' : 'years'}`;
}

function IconButton({
  icon: Icon,
  title,
  label,
  className = 'hover:bg-blue-50 hover:text-blue-600',
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  label: string;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cx(
        'cursor-pointer rounded-md border border-slate-200 p-1.5 text-slate-500 transition-colors',
        className,
      )}
      onClick={onClick}
      title={title}
      aria-label={label}
    >
      <Icon size={12} aria-hidden="true" />
    </button>
  );
}

/** One doctor in the Cards view; the same build as PatientCard. */
export function DoctorCard({
  doctor: d,
  onOpen,
  onSchedule,
  onSlots,
  onEdit,
  onDelete,
}: {
  doctor: Doctor;
  onOpen: () => void;
  onSchedule: () => void;
  /** These are left out when the user may not do them. */
  onSlots?: (() => void) | undefined;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  return (
    // The buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={`doctor-card-${d.id}`}
      className="flex w-full min-w-0 cursor-pointer flex-col justify-between space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300"
      onClick={onOpen}
    >
      <div className="min-w-0 space-y-3">
        {/* Header: avatar, name, code, specialization, status */}
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-linear-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
              <ProfilePhoto
                src={d.profile_image_url}
                alt={d.name}
                className="h-full w-full object-cover"
                fallback={initials(d.name)}
              />
            </div>
            <div className="min-w-0">
              <h4 className="truncate text-xs font-bold text-slate-900 sm:text-sm" title={d.name}>
                {d.name}
              </h4>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                {d.doctor_code && (
                  <CopyableCode
                    code={d.doctor_code}
                    label="doctor code"
                    codeClassName="text-[10.5px] font-mono font-bold text-[#1447e6] bg-[#eff6ff] px-2 py-0.5 rounded border border-[#bedbff]/80"
                  />
                )}
                <Badge tone="green">
                  {d.specialization?.trim() ? d.specialization : 'General'}
                </Badge>
              </div>
            </div>
          </div>
          <StatusDot active={d.status === 'ACTIVE'} />
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="min-w-0 text-slate-600">
            {d.qualification?.trim() ? (
              <DoctorQualificationTable qualification={d.qualification} maxVisible={2} />
            ) : (
              'No qualification'
            )}
            {d.medical_registration_number && (
              <span className="text-slate-500"> · Reg: {d.medical_registration_number}</span>
            )}
          </span>
          <Badge tone={d.user_account_id ? 'blue' : 'neutral'}>
            {d.user_account_id ? 'Account linked' : 'No account'}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px] text-slate-600">
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Hospital & branch</span>
            <span className="block truncate font-medium text-slate-800" title={d.hospital_name}>
              {d.hospital_name ?? 'Unknown'}
            </span>
            <span className="block truncate text-[10px] text-slate-500" title={d.branch_name}>
              {d.branch_name ?? 'No specific branch'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Experience</span>
            <span className="block truncate font-medium text-slate-800">
              {experienceLabel(d.years_of_experience) ?? 'Not added'}
            </span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[11px] text-slate-600">
          {d.phone && (
            <div className="flex items-center gap-1.5">
              <Phone size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span>{d.phone}</span>
            </div>
          )}
          {d.email && (
            <div className="flex min-w-0 items-center gap-1.5">
              <Mail size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate" title={d.email}>
                {d.email}
              </span>
            </div>
          )}
          {!d.phone && !d.email && <span className="text-slate-500">No contact info</span>}
        </div>
      </div>

      {/* Footer: last change and actions; clicks here must not open the doctor. */}
      <div
        role="presentation"
        className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-[10px] text-slate-500">
          {d.updated_at && d.updated_at !== d.created_at
            ? `Updated ${timeAgo(d.updated_at)}`
            : `Added ${timeAgo(d.created_at)}`}
        </span>

        <div className="flex items-center gap-1" role="group" aria-label={`Actions for ${d.name}`}>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-teal-200/60 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
            onClick={onSchedule}
            title="Weekly Schedule"
            aria-label={`Weekly Schedule for ${d.name}`}
          >
            <CalendarClock size={12} aria-hidden="true" />
            <span>Schedule</span>
          </button>
          {onSlots && (
            <IconButton
              icon={Clock}
              title="Availability & Slots"
              label={`Slots for ${d.name}`}
              onClick={onSlots}
            />
          )}
          {onEdit && (
            <IconButton
              icon={Pencil}
              title="Edit doctor"
              label={`Edit ${d.name}`}
              onClick={onEdit}
            />
          )}
          {onDelete && (
            <IconButton
              icon={Trash2}
              title="Delete doctor"
              label={`Delete ${d.name}`}
              className="hover:bg-rose-50 hover:text-rose-600"
              onClick={onDelete}
            />
          )}
          <IconButton
            icon={Eye}
            title="View details"
            label={`View ${d.name}`}
            className="hover:bg-slate-100 hover:text-slate-900"
            onClick={onOpen}
          />
        </div>
      </div>
    </div>
  );
}
