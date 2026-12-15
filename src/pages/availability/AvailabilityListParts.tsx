import { CalendarClock, CalendarX } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { DoctorAvailabilitySlot, DoctorBlockedDate } from '../../api/doctorAvailabilityApi';
import { RecordAction, RecordCard } from '../../components/RecordCard';
import { StatusPill, type StatusTone } from '../../components/ui/CommonTable';
import type { Column, Facet } from '../../components/ui/DataView';
import { cx } from '../../components/ui/primitives';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { filled, titleCase } from '../../lib/format';
import {
  BLOCK_STATUS_LABELS,
  blockStatusOf,
  bookableOf,
  formatSpan,
  formatTime12,
  isAllDay,
  minutesOf,
  sessionMinutesOf,
  SLOT_STATUS_LABELS,
  slotLengthOf,
} from './availabilityStats';

/** Columns, cards and controls of the Availability & Slots page. */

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

export const COMMON_SLOT_LENGTHS = [5, 10, 15, 20, 30, 45, 60];

const CHIP =
  'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] leading-none font-semibold whitespace-nowrap';

const windowOf = (from: string, to: string) => `${formatTime12(from)} – ${formatTime12(to)}`;
export const slotWindowOf = (s: DoctorAvailabilitySlot) => windowOf(s.start_time, s.end_time);
export const slotNameOf = (s: DoctorAvailabilitySlot) =>
  `${titleCase(s.day_of_week)} ${slotWindowOf(s)}`;
export const branchOf = (s: DoctorAvailabilitySlot) => filled(s.branch_name) ?? 'Main Clinic';

/** CSV columns of the weekly hours. */
export const SLOT_EXPORT_COLUMNS: {
  header: string;
  key: (s: DoctorAvailabilitySlot) => string | number;
}[] = [
  { header: 'Day', key: (s) => titleCase(s.day_of_week) },
  { header: 'Start', key: (s) => formatTime12(s.start_time) },
  { header: 'End', key: (s) => formatTime12(s.end_time) },
  { header: 'Session', key: (s) => formatSpan(sessionMinutesOf(s)) },
  { header: 'Slot length', key: slotLengthOf },
  { header: 'Appointments', key: bookableOf },
  { header: 'Branch / clinic', key: branchOf },
  { header: 'Status', key: (s) => SLOT_STATUS_LABELS[s.status] },
];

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

/* ── Tabs and doctor ── */

export type AvailabilitySection = 'schedule' | 'blocked';

/** The row under the title: the two parts of the page, and whose availability it shows. */
export function AvailabilityNav({
  active,
  onChange,
  counts,
  doctors,
  loading,
  doctorId,
  onDoctorChange,
  keepFocus,
}: {
  active: AvailabilitySection;
  onChange: (section: AvailabilitySection) => void;
  counts: Record<AvailabilitySection, number>;
  doctors: DoctorOption[];
  loading: boolean;
  doctorId: string;
  onDoctorChange: (id: string) => void;
  /** Set once the user has switched tabs. */
  keepFocus: boolean;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  // The page starts afresh on a switch: keep the keyboard focus on the tabs.
  useEffect(() => {
    if (keepFocus && document.activeElement === document.body) activeButton.current?.focus();
  }, [keepFocus]);
  const sections: { id: AvailabilitySection; label: string; short: string; count: string }[] = [
    {
      id: 'schedule',
      label: 'Weekly Availability & Hours',
      short: 'Weekly hours',
      count: `${counts.schedule} ${counts.schedule === 1 ? 'slot' : 'slots'}`,
    },
    {
      id: 'blocked',
      label: 'Blocked Dates & Time Slots',
      short: 'Blocked dates',
      count: String(counts.blocked),
    },
  ];
  const doctor = doctors.find((d) => d.id === doctorId);
  const about = [
    filled(doctor?.hospital_name ?? undefined),
    doctor?.years_of_experience ? `${doctor.years_of_experience} yrs` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="availability-nav">
      <div
        role="group"
        aria-label="Availability sections"
        className="availability-tabs ui-scroll-x"
      >
        {sections.map(({ id, label, short, count }) => (
          <button
            key={id}
            ref={active === id ? activeButton : undefined}
            type="button"
            aria-pressed={active === id}
            onClick={() => onChange(id)}
            className={cx('availability-tab ui-tap', active === id && 'is-active')}
          >
            <span className="max-sm:hidden">{label}</span>
            <span className="sm:hidden">{short}</span>
            <span className="availability-tab-count">{count}</span>
          </button>
        ))}
      </div>
      <div className="availability-doctor">
        <div className="availability-doctor-select">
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
        {about && (
          <span className="availability-doctor-about" title={about}>
            {about}
          </span>
        )}
      </div>
    </div>
  );
}
