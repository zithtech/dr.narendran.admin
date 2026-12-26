import { Eye, type LucideIcon, Mail, Pencil, Phone, Trash2 } from 'lucide-react';

import { formatDate, formatPatientAge, timeAgo, titleCase } from '../lib/format';
import { CopyableCode } from './ui/CopyableCode';
import { PrimaryCell } from './ui/DataView';
import { Badge, StatusDot } from './ui/primitives';
import { ProfilePhoto } from './ui/ProfilePhoto';

/**
 * Cells and card shared by the All Patients and Existing Patients lists. The Doctors list uses
 * the name and contact cells too.
 */

type Text = string | null | undefined;

/** Underlined name, then the code with its copy button. */
export function PatientNameCell({
  name,
  code,
  avatarSrc,
  codeLabel = 'patient code',
  onOpen,
}: {
  name: string;
  code: Text;
  avatarSrc?: Text;
  /** What the copy button copies. */
  codeLabel?: string;
  onOpen: () => void;
}) {
  return (
    <PrimaryCell
      name={name}
      nameClassName="pb-0.5 text-sm underline decoration-slate-400 underline-offset-3 hover:decoration-current"
      sub={
        <span className="block min-w-36 font-mono font-semibold text-[#1447e6]">
          {code ? <CopyableCode code={code} label={codeLabel} className="flex! h-4" /> : '—'}
        </span>
      }
      avatarSrc={avatarSrc}
      onOpen={onOpen}
    />
  );
}

export function PatientContactCell({ phone, email }: { phone?: Text; email?: Text }) {
  // Empty strings count as missing too.
  const hasPhone = Boolean(phone);
  const hasEmail = Boolean(email);
  return (
    <div>
      <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
        {hasPhone ? phone : <span className="ui-muted">No mobile number</span>}
      </div>
      <div className="ui-cell-sub max-w-56 truncate" title={email ?? undefined}>
        {hasEmail ? email : 'No email'}
      </div>
    </div>
  );
}

export function PatientAgeGenderCell({
  dateOfBirth,
  gender,
}: {
  dateOfBirth?: Text;
  gender?: Text;
}) {
  return (
    <div>
      <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
        {formatPatientAge(dateOfBirth)}
        {gender && (
          <span style={{ color: 'var(--ui-muted)', fontWeight: 400 }}> · {titleCase(gender)}</span>
        )}
      </div>
      <div className="ui-cell-sub">
        {dateOfBirth ? `Born ${formatDate(dateOfBirth)}` : 'DOB not set'}
      </div>
    </div>
  );
}

export function PatientBloodCell({ bloodGroup }: { bloodGroup?: Text }) {
  return bloodGroup ? <Badge tone="red">{bloodGroup}</Badge> : <span className="ui-muted">—</span>;
}

const CARD_ICON_BUTTON =
  'p-1.5 text-slate-500 rounded-md border border-slate-200 transition-colors cursor-pointer';

/** One patient in the Cards view. */
export function PatientCard({
  patient: p,
  code,
  avatarSrc,
  detail,
  link,
  onOpen,
  onView,
  onEdit,
  onDelete,
  showViewButton = true,
}: {
  patient: {
    id: string;
    name: string;
    phone?: Text;
    email?: Text;
    date_of_birth?: Text;
    gender?: Text;
    blood_group?: Text;
    status: string;
    created_at: string;
    updated_at?: Text;
  };
  code: Text;
  avatarSrc?: Text;
  /** The box beside Age & Gender. */
  detail: { label: string; value: string; sub: string };
  /** The labelled button in the footer. */
  link: { label: string; title: string; icon: LucideIcon; onClick: () => void };
  onOpen: () => void;
  /** Optional override for the eye button; defaults to `onOpen`. */
  onView?: (() => void) | undefined;
  /** Left out when the user may not edit (or delete). */
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  /** Set false when `link` already opens the same page as the card. */
  showViewButton?: boolean;
}) {
  const initials = p.name
    ? p.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'PT';
  const ageDisplay = formatPatientAge(p.date_of_birth);
  const LinkIcon = link.icon;

  return (
    // The name, code and buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={`patient-card-${p.id}`}
      className="flex w-full min-w-0 cursor-pointer flex-col justify-between space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300"
      onClick={onOpen}
    >
      <div className="min-w-0 space-y-3">
        {/* Header: avatar, name, code, status */}
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-linear-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
              <ProfilePhoto
                src={avatarSrc}
                alt={p.name}
                className="h-full w-full object-cover"
                fallback={initials}
              />
            </div>
            <div className="min-w-0">
              <h4 className="truncate text-xs font-bold text-slate-900 sm:text-sm">{p.name}</h4>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <CopyableCode
                  code={code ?? `#${p.id.slice(0, 8).toUpperCase()}`}
                  label="patient code"
                  codeClassName="text-[10.5px] font-mono font-bold text-[#1447e6] bg-[#eff6ff] px-2 py-0.5 rounded border border-[#bedbff]/80"
                />
                {p.blood_group && <Badge tone="red">{p.blood_group}</Badge>}
              </div>
            </div>
          </div>
          <StatusDot active={p.status === 'ACTIVE'} />
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px] text-slate-600">
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-400">Age & Gender</span>
            <span className="block truncate font-medium text-slate-800">
              {ageDisplay || 'Age N/A'} {p.gender ? `• ${titleCase(p.gender)}` : ''}
            </span>
            <span className="block truncate text-[10px] text-slate-400">
              {p.date_of_birth ? `Born ${formatDate(p.date_of_birth)}` : 'DOB not set'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-400">{detail.label}</span>
            <span className="block truncate font-medium text-slate-800">{detail.value}</span>
            <span className="block truncate text-[10px] text-slate-400">{detail.sub}</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[11px] text-slate-600">
          {p.phone && (
            <div className="flex items-center gap-1.5">
              <Phone size={11} className="shrink-0 text-slate-400" />
              <span>{p.phone}</span>
            </div>
          )}
          {p.email && (
            <div className="flex items-center gap-1.5 truncate">
              <Mail size={11} className="shrink-0 text-slate-400" />
              <span className="truncate">{p.email}</span>
            </div>
          )}
          {!p.phone && !p.email && (
            <span className="text-[10.5px] text-slate-400">No contact info</span>
          )}
        </div>
      </div>

      {/* Footer: last change and actions; clicks here must not open the patient. */}
      <div
        role="presentation"
        className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-[10px] text-slate-400">
          {p.updated_at && p.updated_at !== p.created_at
            ? `Updated ${timeAgo(p.updated_at)}`
            : p.created_at
              ? `Registered ${timeAgo(p.created_at)}`
              : ''}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-teal-200/60 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
            onClick={link.onClick}
            title={link.title}
            aria-label={`${link.label} for ${p.name}`}
          >
            <LinkIcon size={12} />
            <span>{link.label}</span>
          </button>

          {onEdit && (
            <button
              type="button"
              className={`${CARD_ICON_BUTTON} hover:bg-blue-50 hover:text-blue-600`}
              onClick={onEdit}
              title="Edit patient"
              aria-label={`Edit ${p.name}`}
            >
              <Pencil size={12} />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              className={`${CARD_ICON_BUTTON} hover:bg-rose-50 hover:text-rose-600`}
              onClick={onDelete}
              title="Delete patient"
              aria-label={`Delete ${p.name}`}
            >
              <Trash2 size={12} />
            </button>
          )}

          {showViewButton && (
            <button
              type="button"
              className={`${CARD_ICON_BUTTON} hover:bg-slate-100 hover:text-slate-900`}
              onClick={onView ?? onOpen}
              title="View details"
              aria-label={`View ${p.name}`}
            >
              <Eye size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
