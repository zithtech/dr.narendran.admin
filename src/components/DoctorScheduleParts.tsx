import { ChevronLeft, ChevronRight, MapPin, Plus } from 'lucide-react';

import { countByStatus, remarksOf, type VisitRemarks } from '../lib/schedule';
import type { DoctorScheduleSummary } from '../types/appointment';
import { headerButtonClass } from './ui/PageHeader';
import { cx } from './ui/primitives';
import { ProfilePhoto } from './ui/ProfilePhoto';

/** Parts of the Today's Schedule page. */

/** "Previous day | Today | Next day" and the date itself. */
export function DayPicker({
  date,
  isToday,
  onShift,
  onToday,
  onChange,
}: {
  date: string;
  isToday: boolean;
  onShift: (days: number) => void;
  onToday: () => void;
  onChange: (date: string) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Schedule date">
      <button
        type="button"
        className={headerButtonClass.icon}
        onClick={() => onShift(-1)}
        title="Previous Day"
        aria-label="Previous day"
      >
        <ChevronLeft size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={cx(
          headerButtonClass.secondary,
          isToday && 'border-blue-200! bg-blue-50! text-blue-700!',
        )}
        onClick={onToday}
        aria-pressed={isToday}
      >
        Today
      </button>
      <button
        type="button"
        className={headerButtonClass.icon}
        onClick={() => onShift(1)}
        title="Next Day"
        aria-label="Next day"
      >
        <ChevronRight size={14} aria-hidden="true" />
      </button>
      <input
        id="doctor-today-date-input"
        type="date"
        value={date}
        // Clearing the field would leave no day to show.
        onChange={(e) => e.target.value && onChange(e.target.value)}
        aria-label="Date"
        className="h-8 w-28 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-semibold text-slate-700 shadow-2xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 xl:w-32 xl:px-2"
      />
    </div>
  );
}

const PILL =
  'rounded-full px-2 py-0.5 text-[11px] leading-none font-semibold whitespace-nowrap tabular-nums';

/** Heading above one doctor's appointments. */
export function DoctorGroupHeading({
  doctor: d,
  onBook,
}: {
  doctor: DoctorScheduleSummary;
  /** Left out when the user may not schedule appointments. */
  onBook?: (() => void) | undefined;
}) {
  const total = d.appointments.length;
  const counts = countByStatus(d.appointments);
  const place = [d.branchName, d.hospitalName].find(Boolean);
  const contact = [d.phone, d.email].filter(Boolean).join(' · ');

  return (
    <div className="flex min-w-0 items-center justify-between gap-x-3 gap-y-1.5 text-left max-sm:flex-wrap">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700">
          <ProfilePhoto
            src={d.profileImageUrl}
            alt=""
            className="h-full w-full object-cover"
            fallback={d.name
              .replace(/^Dr\.?\s*/i, '')
              .slice(0, 1)
              .toUpperCase()}
          />
        </span>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[13px] font-bold text-slate-900" title={d.name}>
              {d.name}
            </span>
            <span className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10.5px] leading-none font-semibold text-blue-700">
              {d.specialization}
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-slate-500">
            {place && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <MapPin size={10} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{place}</span>
              </span>
            )}
            {contact && (
              <span className="hidden truncate md:inline" title={contact}>
                {contact}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:flex-wrap">
        {total === 0 ? (
          <span className="text-[11px] text-slate-500">No appointments on this day</span>
        ) : (
          <span className={cx(PILL, 'bg-slate-200/70 text-slate-700')}>{total} total</span>
        )}
        {counts.scheduled > 0 && (
          <span className={cx(PILL, 'bg-emerald-50 text-emerald-700')}>
            {counts.scheduled} scheduled
          </span>
        )}
        {counts.completed > 0 && (
          <span className={cx(PILL, 'bg-slate-100 text-slate-600')}>{counts.completed} done</span>
        )}
        {counts.cancelled > 0 && (
          <span className={cx(PILL, 'bg-red-50 text-red-800')}>{counts.cancelled} cancelled</span>
        )}
        {counts.no_show > 0 && (
          <span className={cx(PILL, 'bg-slate-100 text-slate-600')}>{counts.no_show} no-show</span>
        )}
        {onBook && (
          <button
            type="button"
            className="ui-tap ml-1 inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            onClick={onBook}
            aria-label={`Book for ${d.name}`}
          >
            <Plus size={11} aria-hidden="true" />
            <span>Book</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function PurposeCell({ appointment: a }: { appointment: VisitRemarks }) {
  return (
    <div className="max-w-72 min-w-0">
      <div
        className="truncate"
        style={{ fontWeight: 500, color: 'var(--ui-text)' }}
        title={a.purpose}
      >
        {a.purpose || 'General Consultation'}
      </div>
      {remarksOf(a).map(({ text, className }) => (
        <div key={text} className={cx('ui-cell-sub truncate', className)} title={text}>
          {text}
        </div>
      ))}
    </div>
  );
}
