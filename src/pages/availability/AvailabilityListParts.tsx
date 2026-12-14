import {
  CalendarClock,
  CalendarX,
  Check,
  Clock,
  type LucideIcon,
  MapPin,
  Plus,
} from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { DoctorAvailabilitySlot, DoctorBlockedDate } from '../../api/doctorAvailabilityApi';
import { RecordAction, RecordCard } from '../../components/RecordCard';
import { StatusPill, type StatusTone } from '../../components/ui/CommonTable';
import type { Column, Facet } from '../../components/ui/DataView';
import { cx } from '../../components/ui/primitives';
import { ProfilePhoto } from '../../components/ui/ProfilePhoto';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { filled, titleCase } from '../../lib/format';
import {
  BLOCK_STATUS_LABELS,
  blockStatusOf,
  bookableOf,
  dayIndexOf,
  type DayOfWeek,
  formatSpan,
  formatTime12,
  isAllDay,
  minutesOf,
  sessionMinutesOf,
  SLOT_STATUS_LABELS,
  slotLengthOf,
} from './availabilityStats';

/** Columns, cards, headings and controls of the Availability & Slots page. */

export interface DoctorOption {
  id: string;
  name: string;
  specialization?: string | null;
  qualification?: string | null;
  profile_image_url?: string | null;
  hospital_id?: string | null;
  hospital_name?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
  status?: string | null;
  years_of_experience?: number | null;
  phone?: string | null;
  email?: string | null;
}

export interface BranchOption {
  id: string;
  name: string;
  hospital_id?: string | null;
  hospital_name?: string | null;
}

export const COMMON_SLOT_LENGTHS = [10, 15, 20, 30, 45, 60];

const PILL = 'rounded-full px-1.5 py-0.5 text-[10.5px] leading-none font-semibold tabular-nums';
const CHIP =
  'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] leading-none font-semibold whitespace-nowrap';

const windowOf = (from: string, to: string) => `${formatTime12(from)} – ${formatTime12(to)}`;
export const slotWindowOf = (s: DoctorAvailabilitySlot) => windowOf(s.start_time, s.end_time);
export const slotNameOf = (s: DoctorAvailabilitySlot) =>
  `${titleCase(s.day_of_week)} ${slotWindowOf(s)}`;
export const branchOf = (s: DoctorAvailabilitySlot) => filled(s.branch_name) ?? 'Main Clinic';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const SlotStatusPill = ({ slot }: { slot: DoctorAvailabilitySlot }) => (
  <StatusPill
    label={SLOT_STATUS_LABELS[slot.status]}
    tone={slot.status === 'ACTIVE' ? 'green' : 'gray'}
  />
);

const LengthChip = ({ minutes }: { minutes: number }) => (
  <span className={cx(CHIP, 'border-blue-100 bg-blue-50 text-blue-700')}>{minutes} min</span>
);

/* ── Weekly sessions ── */

export const SLOT_FACETS: Facet<DoctorAvailabilitySlot>[] = [
  {
    id: 'day',
    label: 'Day',
    allLabel: 'All days',
    quick: true,
    value: (s) => s.day_of_week,
    optionLabel: titleCase,
    order: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'],
  },
  { id: 'branch', label: 'Branch / clinic', allLabel: 'All branches', value: branchOf },
  {
    id: 'length',
    label: 'Slot length',
    allLabel: 'Any slot length',
    value: (s) => String(slotLengthOf(s)),
    optionLabel: (v) => `${v} minutes`,
  },
];

export const SLOT_COLUMN_GROUPS = [
  { id: 'when', label: 'When', description: 'Day, hours and length of each session.' },
  { id: 'where', label: 'Where & status', description: 'Branch and whether patients can book.' },
];

export const slotColumns: Column<DoctorAvailabilitySlot>[] = [
  {
    id: 'hours',
    header: 'Consultation hours',
    group: 'when',
    hideable: false,
    sort: (s) => dayIndexOf(s.day_of_week) * 24 * 60 + minutesOf(s.start_time),
    exportAs: [
      { header: 'Day', value: (s) => titleCase(s.day_of_week) },
      { header: 'Start', value: (s) => formatTime12(s.start_time) },
      { header: 'End', value: (s) => formatTime12(s.end_time) },
    ],
    cell: (s) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
          <Clock size={14} aria-hidden="true" />
        </span>
        <div className="min-w-0 whitespace-nowrap">
          <div className="text-[13px] font-semibold text-slate-900">{slotWindowOf(s)}</div>
          <div className="ui-cell-sub">{titleCase(s.day_of_week)}</div>
        </div>
      </div>
    ),
  },
  {
    id: 'length',
    header: 'Session',
    group: 'when',
    sort: sessionMinutesOf,
    exportValue: (s) => formatSpan(sessionMinutesOf(s)),
    cell: (s) => (
      <span className="font-semibold whitespace-nowrap text-slate-800 tabular-nums">
        {formatSpan(sessionMinutesOf(s))}
      </span>
    ),
  },
  {
    id: 'slot_length',
    header: 'Slot length',
    group: 'when',
    sort: slotLengthOf,
    exportValue: slotLengthOf,
    cell: (s) => <LengthChip minutes={slotLengthOf(s)} />,
  },
  {
    id: 'bookable',
    header: 'Appointments',
    group: 'when',
    hideBelow: 'xl',
    sort: bookableOf,
    exportValue: bookableOf,
    cell: (s) => (
      <span className="whitespace-nowrap text-slate-700">
        <span className="font-semibold text-slate-900 tabular-nums">{bookableOf(s)}</span> per
        session
      </span>
    ),
  },
  {
    id: 'branch_name',
    header: 'Branch / clinic',
    group: 'where',
    sort: (s) => branchOf(s).toLowerCase(),
    exportValue: branchOf,
    cell: (s) => (
      <span className="inline-flex max-w-48 min-w-0 items-center gap-1.5 text-slate-700">
        <MapPin size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
        <span className="truncate" title={branchOf(s)}>
          {branchOf(s)}
        </span>
      </span>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    group: 'where',
    sort: (s) => s.status,
    exportValue: (s) => SLOT_STATUS_LABELS[s.status],
    cell: (s) => <SlotStatusPill slot={s} />,
  },
];

/** Heading above the sessions of one weekday. */
export function DayHeading({
  day,
  slots,
  onAdd,
}: {
  day: DayOfWeek;
  /** All the doctor's sessions on that day, filtered or not. */
  slots: DoctorAvailabilitySlot[];
  onAdd?: (() => void) | undefined;
}) {
  const active = slots.filter((s) => s.status === 'ACTIVE');
  const minutes = active.reduce((sum, s) => sum + sessionMinutesOf(s), 0);
  const bookable = active.reduce((sum, s) => sum + bookableOf(s), 0);
  const name = titleCase(day);
  return (
    <div className="flex min-w-0 items-center justify-between gap-x-3 gap-y-1.5 text-left max-sm:flex-wrap">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={cx(
            'grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[11px] font-bold',
            active.length
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-400',
          )}
          aria-hidden="true"
        >
          {name.slice(0, 3)}
        </span>
        <span className="text-[13px] font-bold text-slate-900">{name}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:flex-wrap">
        {active.length ? (
          <>
            <span className={cx(PILL, 'bg-slate-200/70 text-slate-700')}>
              {plural(active.length, 'session')}
            </span>
            <span className={cx(PILL, 'bg-blue-50 text-blue-700')}>{formatSpan(minutes)}</span>
            <span className={cx(PILL, 'bg-emerald-50 text-emerald-700')}>
              {plural(bookable, 'appointment')}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-slate-500">
            {slots.length ? 'No active hours · inactive only' : 'Day off · no consultation hours'}
          </span>
        )}
        {onAdd && (
          <button
            type="button"
            className="ui-tap ml-1 inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            onClick={onAdd}
            aria-label={`Add to ${name}`}
          >
            <Plus size={11} aria-hidden="true" />
            <span>Add</span>
          </button>
        )}
      </div>
    </div>
  );
}

interface CardHelpers {
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  isUpdateAllowed: boolean;
  isDeleteAllowed: boolean;
}

function CardActions({
  name,
  onEdit,
  onDelete,
  isUpdateAllowed,
  isDeleteAllowed,
}: CardHelpers & { name: string }) {
  return (
    <>
      {isUpdateAllowed && onEdit && (
        <RecordAction icon={CalendarClock} label={`Edit ${name}`} text="Edit" onClick={onEdit} />
      )}
      {isDeleteAllowed && onDelete && (
        <RecordAction
          icon={CalendarX}
          label={`Delete ${name}`}
          text="Remove"
          onClick={onDelete}
          iconClassName="text-red-600"
        />
      )}
    </>
  );
}

export function SlotCard({ slot: s, ...helpers }: CardHelpers & { slot: DoctorAvailabilitySlot }) {
  return (
    <RecordCard
      testId={`slot-card-${s.id}`}
      icon={Clock}
      name={slotWindowOf(s)}
      sub={titleCase(s.day_of_week)}
      badge={<SlotStatusPill slot={s} />}
      details={[
        { label: 'Session', value: formatSpan(sessionMinutesOf(s)) },
        { label: 'Slot length', value: `${slotLengthOf(s)} minutes` },
        { label: 'Appointments', value: `${bookableOf(s)} per session` },
        { label: 'Branch / clinic', value: branchOf(s) },
      ]}
      footer={`Every ${titleCase(s.day_of_week)}`}
      actions={<CardActions name={slotNameOf(s)} {...helpers} />}
    />
  );
}

/* ── Blocked dates ── */

const BLOCK_TONES: Record<string, StatusTone> = { TODAY: 'amber', UPCOMING: 'blue', PAST: 'gray' };

const dateOfBlock = (b: DoctorBlockedDate) => {
  const [y = 1970, m = 1, d = 1] = b.blocked_date.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const blockDateLabel = (b: DoctorBlockedDate) =>
  dateOfBlock(b).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const weekdayOf = (b: DoctorBlockedDate) =>
  dateOfBlock(b).toLocaleDateString('en-GB', { weekday: 'long' });
export const blockHoursOf = (b: DoctorBlockedDate) =>
  isAllDay(b) ? 'Full day' : windowOf(b.start_time, b.end_time);
export const reasonOf = (b: DoctorBlockedDate) => filled(b.reason ?? undefined);

const BlockStatusPill = ({ block }: { block: DoctorBlockedDate }) => (
  <StatusPill
    label={BLOCK_STATUS_LABELS[blockStatusOf(block)]}
    tone={BLOCK_TONES[blockStatusOf(block)] ?? 'gray'}
  />
);

const ScopeChip = ({ block }: { block: DoctorBlockedDate }) =>
  isAllDay(block) ? (
    <span className={cx(CHIP, 'border-red-100 bg-red-50 text-red-700')}>Full day</span>
  ) : (
    <span className={cx(CHIP, 'border-amber-200 bg-amber-50 text-amber-800')}>Time range</span>
  );

export const BLOCK_FACETS: Facet<DoctorBlockedDate>[] = [
  {
    id: 'scope',
    label: 'Scope',
    allLabel: 'Full days and time ranges',
    quick: true,
    value: (b) => (isAllDay(b) ? 'DAY' : 'RANGE'),
    optionLabel: (v) => (v === 'DAY' ? 'Full day' : 'Time range'),
    order: ['DAY', 'RANGE'],
  },
];

export const blockColumns: Column<DoctorBlockedDate>[] = [
  {
    id: 'blocked_date',
    header: 'Date',
    hideable: false,
    sort: (b) => b.blocked_date,
    exportValue: (b) => b.blocked_date,
    cell: (b) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-red-100 bg-red-50 text-red-600">
          <CalendarX size={14} aria-hidden="true" />
        </span>
        <div className="min-w-0 whitespace-nowrap">
          <div className="text-[13px] font-semibold text-slate-900">{blockDateLabel(b)}</div>
          <div className="ui-cell-sub">{weekdayOf(b)}</div>
        </div>
      </div>
    ),
  },
  {
    id: 'scope',
    header: 'Blocked hours',
    sort: (b) => (isAllDay(b) ? -1 : minutesOf(b.start_time)),
    exportValue: blockHoursOf,
    cell: (b) => (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <ScopeChip block={b} />
        {!isAllDay(b) && <span className="font-semibold text-slate-800">{blockHoursOf(b)}</span>}
      </div>
    ),
  },
  {
    id: 'reason',
    header: 'Reason',
    sort: (b) => (reasonOf(b) ?? '').toLowerCase(),
    exportValue: (b) => reasonOf(b) ?? '',
    cell: (b) =>
      reasonOf(b) ? (
        <span className="block max-w-72 truncate text-slate-700" title={reasonOf(b)}>
          {reasonOf(b)}
        </span>
      ) : (
        <span className="text-slate-400">No reason given</span>
      ),
  },
  {
    id: 'status',
    header: 'Status',
    sort: (b) => ['TODAY', 'UPCOMING', 'PAST'].indexOf(blockStatusOf(b)),
    exportValue: (b) => BLOCK_STATUS_LABELS[blockStatusOf(b)],
    cell: (b) => <BlockStatusPill block={b} />,
  },
];

export function BlockCard({ block: b, ...helpers }: CardHelpers & { block: DoctorBlockedDate }) {
  return (
    <RecordCard
      testId={`block-card-${b.id}`}
      icon={CalendarX}
      name={blockDateLabel(b)}
      sub={weekdayOf(b)}
      badge={<BlockStatusPill block={b} />}
      details={[
        { label: 'Blocked hours', value: blockHoursOf(b) },
        { label: 'Reason', value: reasonOf(b) ?? 'No reason given' },
      ]}
      footer={isAllDay(b) ? 'No bookings all day' : 'No bookings in these hours'}
      actions={<CardActions name={blockDateLabel(b)} {...helpers} />}
    />
  );
}

/* ── Sections ── */

export type AvailabilitySection = 'schedule' | 'blocked';

/** The two parts of the page, in the row under the title. */
export function AvailabilityNav({
  active,
  onChange,
  counts,
}: {
  active: AvailabilitySection;
  onChange: (section: AvailabilitySection) => void;
  counts: Record<AvailabilitySection, number>;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  // The page starts afresh on a switch: keep the keyboard focus on the tabs.
  useEffect(() => {
    if (document.activeElement === document.body) activeButton.current?.focus();
  }, []);
  const sections: {
    id: AvailabilitySection;
    label: string;
    short: string;
    unit: string;
    icon: LucideIcon;
  }[] = [
    {
      id: 'schedule',
      label: 'Weekly Availability & Hours',
      short: 'Weekly hours',
      unit: 'Slots',
      icon: CalendarClock,
    },
    {
      id: 'blocked',
      label: 'Blocked Dates & Time Slots',
      short: 'Blocked dates',
      unit: 'Blocked',
      icon: CalendarX,
    },
  ];
  return (
    <div
      role="group"
      aria-label="Availability sections"
      className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-100 px-2.5"
    >
      {sections.map(({ id, label, short, unit, icon: Icon }) => (
        <button
          key={id}
          ref={active === id ? activeButton : undefined}
          type="button"
          aria-pressed={active === id}
          onClick={() => onChange(id)}
          className={cx(
            'ui-tap inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
            active === id
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <Icon size={13} aria-hidden="true" />
          <span className="max-sm:hidden">{label}</span>
          <span className="sm:hidden">{short}</span>
          <span
            className={cx(
              PILL,
              active === id ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500',
            )}
          >
            {counts[id]} {unit}
          </span>
        </button>
      ))}
    </div>
  );
}

/* ── Doctor and slot length ── */

export interface SlotLengthControl {
  value: number;
  custom: string;
  onPreset: (minutes: number) => void;
  onCustom: (text: string) => void;
  onApply: () => void;
  saving: boolean;
}

/** Whose availability the page shows, and the length of their appointment slots. */
export function DoctorBar({
  doctors,
  loading,
  doctorId,
  onDoctorChange,
  slotLength,
  canUpdate,
}: {
  doctors: DoctorOption[];
  loading: boolean;
  doctorId: string;
  onDoctorChange: (id: string) => void;
  slotLength: SlotLengthControl;
  canUpdate: boolean;
}) {
  const doctor = doctors.find((d) => d.id === doctorId);
  const place = doctor
    ? [filled(doctor.hospital_name ?? undefined), filled(doctor.branch_name ?? undefined)]
        .filter(Boolean)
        .join(' · ')
    : '';
  const initial = (doctor?.name ?? '?')
    .replace(/^Dr\.?\s*/i, '')
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 px-2.5 py-2">
      <div className="w-56 shrink-0 max-sm:w-full xl:w-64">
        <SearchableSelect
          size="sm"
          aria-label="Select Doctor Profile"
          value={doctorId}
          onChange={onDoctorChange}
          loading={loading}
          searchable
          placeholder="Select a doctor…"
          searchPlaceholder="Search doctor name or specialization…"
          options={doctors.map((d) => ({
            value: d.id,
            label: d.name,
            sublabel: d.specialization ?? 'General',
          }))}
        />
      </div>

      {doctor && (
        <div className="flex min-w-0 flex-1 items-center gap-2.5 max-xl:hidden">
          <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700">
            <ProfilePhoto
              src={doctor.profile_image_url}
              alt=""
              className="h-full w-full object-cover"
              fallback={initial}
            />
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[13px] font-bold text-slate-900" title={doctor.name}>
                {doctor.name}
              </span>
              <span className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10.5px] leading-none font-semibold text-blue-700">
                {doctor.specialization ?? 'Doctor'}
              </span>
            </div>
            <div className="truncate text-[11px] text-slate-500" title={place}>
              {[
                place,
                doctor.qualification,
                doctor.years_of_experience ? `${doctor.years_of_experience} yrs` : '',
              ]
                .filter(Boolean)
                .join(' · ') || 'No hospital set'}
            </div>
          </div>
        </div>
      )}

      <div
        role="group"
        aria-label="Slot length"
        className="ml-auto flex shrink-0 items-center gap-1.5 max-sm:ml-0 max-sm:w-full max-sm:flex-wrap"
      >
        <span className="text-[11px] font-semibold text-slate-500 max-xl:sr-only">Slot length</span>
        {canUpdate ? (
          <>
            <div className="flex overflow-hidden rounded-lg border border-slate-200 bg-white">
              {COMMON_SLOT_LENGTHS.map((len) => {
                const on = !slotLength.custom && slotLength.value === len;
                return (
                  <button
                    key={len}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${len} minutes`}
                    onClick={() => slotLength.onPreset(len)}
                    className={cx(
                      'ui-tap h-7 min-w-8 cursor-pointer border-l border-slate-200 px-1.5 text-[11px] font-semibold tabular-nums transition-colors first:border-l-0',
                      on ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {len}
                  </button>
                );
              })}
            </div>
            <input
              type="number"
              min={5}
              max={240}
              value={slotLength.custom}
              onChange={(e) => slotLength.onCustom(e.target.value)}
              placeholder="Other"
              aria-label="Custom slot length in minutes"
              className="ui-input h-7 px-2 text-[11px]"
              style={{ width: 64, minWidth: 64 }}
            />
            <span className="text-[11px] text-slate-500">min</span>
            <button
              type="button"
              onClick={slotLength.onApply}
              disabled={slotLength.saving || !doctorId}
              aria-label="Apply Slot Duration to All Schedules"
              title="Apply this slot length to every session of the doctor"
              className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-[11px] font-semibold whitespace-nowrap text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check size={12} aria-hidden="true" />
              {slotLength.saving ? 'Applying…' : 'Apply to all'}
            </button>
          </>
        ) : (
          <LengthChip minutes={slotLength.value} />
        )}
      </div>
    </div>
  );
}
