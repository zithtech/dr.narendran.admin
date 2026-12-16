import { Eye, Mail, Phone } from 'lucide-react';
import type { ReactNode } from 'react';

import { initials, titleCase } from '../lib/format';
import type { Appointment, AppointmentStatus } from '../types/appointment';
import { CopyableCode } from './ui/CopyableCode';
import { cx } from './ui/primitives';

/** Cells and card of the Appointments list. */

const STATUS_TONE: Record<AppointmentStatus, [pill: string, dot: string]> = {
  scheduled: ['bg-emerald-50 text-emerald-700', 'bg-emerald-500'],
  confirmed: ['bg-emerald-50 text-emerald-700', 'bg-emerald-500'],
  rescheduled: ['bg-amber-50 text-amber-800', 'bg-amber-500'],
  completed: ['bg-slate-100 text-slate-600', 'bg-slate-400'],
  cancelled: ['bg-red-50 text-red-800', 'bg-red-500'],
  no_show: ['bg-slate-100 text-slate-600', 'bg-slate-400'],
};

export function AppointmentStatusPill({ status }: { status: AppointmentStatus }) {
  const [pill, dot] = STATUS_TONE[status] ?? STATUS_TONE.completed;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        pill,
      )}
    >
      <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', dot)} />
      {titleCase(status.replace('_', ' '))}
    </span>
  );
}

/** A main line with a quieter line under it, both cut off when too long. */
export function TwoLineCell({
  main,
  sub,
  className = 'max-w-56',
}: {
  main: string;
  sub?: string | undefined;
  className?: string;
}) {
  return (
    <div className={cx('min-w-0', className)}>
      <div className="truncate" style={{ fontWeight: 500, color: 'var(--ui-text)' }} title={main}>
        {main}
      </div>
      {sub && (
        <div className="ui-cell-sub truncate" title={sub}>
          {sub}
        </div>
      )}
    </div>
  );
}

/** One appointment in the Cards view; the same build as PatientCard. */
export function AppointmentCard({
  appointment: a,
  name,
  code,
  location,
  note,
  menu,
  onOpen,
}: {
  appointment: Appointment;
  name: string;
  code: string | null;
  location: string;
  note: string | undefined;
  /** The "more actions" button with its menu. */
  menu: ReactNode;
  onOpen: () => void;
}) {
  return (
    // The buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={`appointment-card-${a.id}`}
      className="flex w-full min-w-0 cursor-pointer flex-col justify-between space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300"
      onClick={onOpen}
    >
      <div className="min-w-0 space-y-3">
        {/* Header: patient, code, token, status */}
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-200 bg-linear-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
              {initials(name)}
            </div>
            <div className="min-w-0">
              <h4 className="truncate text-xs font-bold text-slate-900 sm:text-sm" title={name}>
                {name}
              </h4>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                {code && (
                  <CopyableCode
                    code={code}
                    label="patient code"
                    codeClassName="text-[10.5px] font-mono font-bold text-[#1447e6] bg-[#eff6ff] px-2 py-0.5 rounded border border-[#bedbff]/80"
                  />
                )}
                <span className="text-[11px] font-semibold text-slate-600">
                  Token {a.tokenNumber}
                </span>
              </div>
            </div>
          </div>
          <AppointmentStatusPill status={a.status} />
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px] text-slate-600">
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Doctor</span>
            <span className="block truncate font-medium text-slate-800" title={a.doctorName}>
              {a.doctorName}
            </span>
            <span className="block truncate text-[10px] text-slate-500">
              {a.doctorSpecialty ?? 'General Practitioner'}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Date & time</span>
            <span className="block truncate font-medium text-slate-800">{a.date}</span>
            <span className="block truncate text-[10px] text-slate-500">{a.time}</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[11px] text-slate-600">
          {a.purpose && (
            <p className="m-0 line-clamp-2 font-medium text-slate-800" title={a.purpose}>
              {a.purpose}
            </p>
          )}
          {note && (
            <p className="m-0 line-clamp-2 text-slate-500" title={note}>
              {note}
            </p>
          )}
          {a.patientPhone && (
            <div className="flex items-center gap-1.5">
              <Phone size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span>{a.patientPhone}</span>
            </div>
          )}
          {a.patientEmail && (
            <div className="flex min-w-0 items-center gap-1.5">
              <Mail size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">{a.patientEmail}</span>
            </div>
          )}
        </div>
      </div>

      {/* Footer: place and actions; clicks here must not open the appointment. */}
      <div
        role="presentation"
        className="flex min-w-0 items-center justify-between gap-2 border-t border-slate-100 pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="min-w-0 truncate text-[10px] text-slate-500" title={location}>
          {location}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-teal-200/60 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
            onClick={onOpen}
            aria-label={`View details for ${name}`}
          >
            <Eye size={12} aria-hidden="true" />
            <span>Details</span>
          </button>
          {menu}
        </div>
      </div>
    </div>
  );
}
