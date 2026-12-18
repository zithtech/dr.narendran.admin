import { Ban, Building2, CalendarCheck, Clock, LogOut, Pencil, Wrench } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';

import { Badge } from '../../../components/ui/primitives';
import {
  activeStatus,
  phoneRow,
  ProfileDrawer,
  type ProfileRowData,
  ProfileSection,
} from '../../../components/ui/ProfileDrawer';
import { usePermission } from '../../../context/PermissionContext';
import {
  type Bed,
  BED_STATUS_TONE,
  type BedBooking,
  BOOKING_STATUS_TONE,
  formatDateTime,
  type Room,
  ROOM_TYPE_TONE,
  roomLabel,
} from '../types';
import { useOptions } from '../useOptions';

/*
 * The view drawers of Room Management, Bed Management and Bed Booking, in the build of the
 * Client Portals view drawer: the record's name on the teal header, then cards of labelled
 * rows, Close and Edit in the footer.
 */

const HOUR = 3_600_000;

/** "Under an hour", "5 hours", "3 days". */
export function stayLength(from: string, to: number): string {
  const hours = (to - new Date(from).getTime()) / HOUR;
  if (!Number.isFinite(hours) || hours < 0) return '—';
  if (hours < 1) return 'Under an hour';
  if (hours < 24) return `${Math.floor(hours)} hour${Math.floor(hours) === 1 ? '' : 's'}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/** How long a booking lasted, or has lasted so far; nothing for a cancelled one. */
function bookingStay(b: BedBooking, now: number): string | null {
  if (b.booking_status === 'Cancelled') return null;
  return stayLength(
    b.admission_date,
    b.discharge_date ? new Date(b.discharge_date).getTime() : now,
  );
}

/** The moment the drawer opened, so durations stay put while it is shown. */
const useOpenedAt = () => useState(() => Date.now())[0];

/** Rendered into <body>, like the Client Portals drawer, so no list styles reach it. */
function WardProfileDrawer(props: Parameters<typeof ProfileDrawer>[0]) {
  return createPortal(<ProfileDrawer {...props} />, document.body);
}

/** Close, then the record's own actions; the last one is the main one. */
function Footer({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  return (
    <>
      <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
        Close
      </button>
      {children}
    </>
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="ui-btn ui-btn-primary" onClick={onClick}>
      <Pencil size={13} aria-hidden="true" /> {label}
    </button>
  );
}

interface ListRow {
  id: string;
  mark: string;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  aside: ReactNode;
}

/**
 * Related records as rows of a profile card, e.g. the beds of a room. The same markup as
 * `ProfileSection`'s rows, keyed by id because names repeat.
 */
function ProfileList({
  loading,
  error,
  empty,
  rows,
}: {
  loading: boolean;
  error: string;
  empty: string;
  rows: ListRow[];
}) {
  if (loading || error || rows.length === 0) {
    return (
      <p className={error ? 'm-0 text-[13px] text-rose-600' : 'profile-row-empty m-0 text-[13px]'}>
        {loading ? 'Loading…' : error || empty}
      </p>
    );
  }
  return (
    <dl className="profile-rows -mx-4">
      {rows.map((row) => (
        <div key={row.id} className="profile-row">
          <span className="profile-row-mark" aria-hidden="true">
            {row.mark}
          </span>
          <div className="profile-row-text">
            <dt>{row.label}</dt>
            <dd>
              {row.value}
              {row.sub && <div className="profile-row-sub">{row.sub}</div>}
            </dd>
          </div>
          <div className="shrink-0">{row.aside}</div>
        </div>
      ))}
    </dl>
  );
}

/** First two letters or digits, for the circle beside a row. */
const markOf = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || '·';

const recordRows = (added: string, updated: string): ProfileRowData[] => [
  { label: 'Added', mark: 'Nw', value: formatDateTime(added) },
  { label: 'Last updated', mark: 'Up', value: formatDateTime(updated) },
];

const noteRow = (label: string, text: string | null): ProfileRowData => ({
  label,
  value: text && <span className="profile-row-note">{text}</span>,
  empty: 'None',
});

/* ───────────────────────────── Room ───────────────────────────── */

export function RoomDrawer({
  room,
  onClose,
  onEdit,
}: {
  room: Room;
  onClose: () => void;
  /** Left out when the user may not edit rooms. */
  onEdit?: (() => void) | undefined;
}) {
  const { canView } = usePermission();
  const canSeeBookings = canView('BED_BOOKINGS');
  // The beds list is open to anyone who may see beds or bookings.
  const canSeeBeds = canView('BEDS') || canSeeBookings;
  const beds = useOptions<Bed>(canSeeBeds ? `beds?room_id=${room.id}` : null);
  const occupants = useOptions<BedBooking>(
    canSeeBookings ? `bed-bookings?room_id=${room.id}&booking_status=Active` : null,
  );
  const occupantOf = new Map(occupants.items.map((b) => [b.bed_id, b]));
  const occupancy = room.bed_count ? Math.round((room.occupied_beds / room.bed_count) * 100) : 0;
  const sortedBeds = [...beds.items].sort((a, b) =>
    a.bed_number.localeCompare(b.bed_number, undefined, { numeric: true }),
  );

  return (
    <WardProfileDrawer
      open
      onClose={onClose}
      label="Room details"
      profile={{
        name: `Room ${room.room_number}`,
        sub: room.room_name ?? room.room_type,
        status: activeStatus(room.status === 'Active'),
      }}
      footer={
        <Footer onClose={onClose}>
          {onEdit && <EditButton label="Edit room" onClick={onEdit} />}
        </Footer>
      }
    >
      <ProfileSection
        title="Room details"
        rows={[
          {
            label: 'Room type',
            mark: 'Ty',
            value: <Badge tone={ROOM_TYPE_TONE[room.room_type]}>{room.room_type}</Badge>,
          },
          { label: 'Room name', value: room.room_name, empty: 'No name' },
          noteRow('Description', room.description),
        ]}
      />

      <ProfileSection
        title="Location"
        rows={[
          { label: 'Hospital', value: room.hospital_name },
          { label: 'Branch', value: room.branch_name },
          { label: 'Floor', value: room.floor, empty: 'Not set' },
        ]}
      />

      <ProfileSection
        title="Occupancy"
        rows={[
          { label: 'Beds', value: room.bed_count, empty: 'No beds' },
          { label: 'Available', mark: 'Av', value: room.available_beds },
          { label: 'Occupied', mark: 'Oc', value: room.occupied_beds },
        ]}
      >
        {room.bed_count > 0 && (
          <>
            <div
              className="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Occupancy"
              aria-valuenow={occupancy}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-teal-600" style={{ width: `${occupancy}%` }} />
            </div>
            <p className="mt-2 mb-0 text-[13px] text-slate-500">
              {occupancy}% occupied: {room.occupied_beds} of {room.bed_count} beds,{' '}
              {room.available_beds} available.
            </p>
          </>
        )}
      </ProfileSection>

      {canSeeBeds && (
        <ProfileSection title={`Beds in this room (${room.bed_count})`}>
          <ProfileList
            loading={beds.loading}
            error={beds.error}
            empty="No beds have been added to this room yet."
            rows={sortedBeds.map((bed) => {
              const stay = occupantOf.get(bed.id);
              return {
                id: bed.id,
                mark: markOf(bed.bed_number),
                label: bed.bed_type ? `${bed.bed_type} bed` : 'Bed',
                value: `Bed ${bed.bed_number}`,
                sub: stay
                  ? `${stay.patient_name} · since ${formatDateTime(stay.admission_date)}`
                  : undefined,
                aside: <Badge tone={BED_STATUS_TONE[bed.status]}>{bed.status}</Badge>,
              };
            })}
          />
        </ProfileSection>
      )}

      <ProfileSection title="Record" rows={recordRows(room.created_at, room.updated_at)} />
    </WardProfileDrawer>
  );
}

/* ───────────────────────────── Bed ───────────────────────────── */

export function BedDrawer({
  bed,
  onClose,
  onEdit,
}: {
  bed: Bed;
  onClose: () => void;
  onEdit?: (() => void) | undefined;
}) {
  const { canView } = usePermission();
  const now = useOpenedAt();
  const canSeeHistory = canView('BED_BOOKINGS');
  const history = useOptions<BedBooking>(canSeeHistory ? `bed-bookings?bed_id=${bed.id}` : null);
  const current = history.items.find((b) => b.booking_status === 'Active');
  const completed = history.items.filter((b) => b.booking_status === 'Discharged').length;
  const historyKnown = !history.loading && !history.error;

  return (
    <WardProfileDrawer
      open
      onClose={onClose}
      label="Bed details"
      profile={{
        name: `Bed ${bed.bed_number}`,
        sub: `Room ${roomLabel(bed)}`,
        status: { label: bed.status, active: bed.status === 'Available' },
      }}
      footer={
        <Footer onClose={onClose}>
          {onEdit && <EditButton label="Edit bed" onClick={onEdit} />}
        </Footer>
      }
    >
      {current && (
        <>
          <ProfileSection title="Reach out" rows={[phoneRow(current.patient_phone)]} />
          <ProfileSection
            title="Current patient"
            rows={[
              {
                label: 'Patient',
                mark: markOf(current.patient_name),
                value: current.patient_name,
                sub: current.patient_code,
              },
              {
                label: 'Admitted',
                mark: 'Ad',
                value: formatDateTime(current.admission_date),
                sub: `${bookingStay(current, now)} so far`,
              },
            ]}
          />
        </>
      )}

      {bed.status === 'Maintenance' && (
        <ProfileSection title="Maintenance">
          <p className="m-0 flex items-center gap-1.5 text-[13px] text-amber-700">
            <Wrench size={14} aria-hidden="true" /> This bed is under maintenance and cannot be
            booked.
          </p>
        </ProfileSection>
      )}

      <ProfileSection
        title="Bed details"
        rows={[
          {
            label: 'Status',
            value: <Badge tone={BED_STATUS_TONE[bed.status]}>{bed.status}</Badge>,
          },
          { label: 'Bed type', mark: 'Ty', value: bed.bed_type, empty: 'Not specified' },
          ...(canSeeHistory
            ? [
                { label: 'Stays', value: historyKnown ? history.items.length : '—' },
                { label: 'Discharged', mark: 'Dc', value: historyKnown ? completed : '—' },
              ]
            : []),
          noteRow('Description', bed.description),
        ]}
      />

      <ProfileSection
        title="Location"
        rows={[
          { label: 'Hospital', value: bed.hospital_name },
          { label: 'Branch', value: bed.branch_name },
          { label: 'Room', value: roomLabel(bed), sub: bed.room_type },
          { label: 'Floor', value: bed.floor, empty: 'Not set' },
          {
            label: 'Room status',
            mark: 'RS',
            value: bed.room_status === 'Active' ? 'Active' : 'Inactive',
          },
        ]}
      />

      {canSeeHistory && (
        <ProfileSection title="Booking history">
          <ProfileList
            loading={history.loading}
            error={history.error}
            empty="This bed has not been booked yet."
            rows={history.items.slice(0, 10).map((b) => ({
              id: b.id,
              mark: markOf(b.patient_name),
              label: formatDateTime(b.admission_date),
              value: b.patient_name,
              sub: bookingStay(b, now) ?? undefined,
              aside: <Badge tone={BOOKING_STATUS_TONE[b.booking_status]}>{b.booking_status}</Badge>,
            }))}
          />
          {history.items.length > 10 && (
            <p className="profile-row-empty mt-2 mb-0 text-[13px]">
              Showing the latest 10 of {history.items.length} bookings.
            </p>
          )}
        </ProfileSection>
      )}

      <ProfileSection title="Record" rows={recordRows(bed.created_at, bed.updated_at)} />
    </WardProfileDrawer>
  );
}

/* ─────────────────────────── Bed booking ─────────────────────────── */

function TimelineItem({
  icon,
  title,
  when,
  tone,
}: {
  icon: ReactNode;
  title: string;
  when: string;
  tone: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone}`}
      >
        {icon}
      </span>
      <div className="text-[13px]">
        <div className="font-semibold text-slate-800">{title}</div>
        <div className="text-slate-500">{when}</div>
      </div>
    </li>
  );
}

export function BookingDrawer({
  booking: b,
  onClose,
  onEdit,
  onDischarge,
  onCancel,
}: {
  booking: BedBooking;
  onClose: () => void;
  /** Each action is left out when it is not allowed. */
  onEdit?: (() => void) | undefined;
  onDischarge?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
}) {
  const now = useOpenedAt();
  const stay = bookingStay(b, now);

  return (
    <WardProfileDrawer
      open
      onClose={onClose}
      label="Bed booking"
      profile={{
        name: b.patient_name,
        sub: b.patient_code,
        status: { label: b.booking_status, active: b.booking_status === 'Active' },
      }}
      footer={
        <Footer onClose={onClose}>
          {onCancel && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={onCancel}>
              <Ban size={13} aria-hidden="true" /> Cancel Booking
            </button>
          )}
          {onEdit && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={onEdit}>
              <Pencil size={13} aria-hidden="true" /> Edit
            </button>
          )}
          {onDischarge && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={onDischarge}>
              <LogOut size={13} aria-hidden="true" /> Discharge
            </button>
          )}
        </Footer>
      }
    >
      <ProfileSection title="Reach out" rows={[phoneRow(b.patient_phone)]} />

      <ProfileSection
        title="Bed allocation"
        rows={[
          { label: 'Room', value: roomLabel(b), sub: b.room_type },
          { label: 'Bed', value: b.bed_number, sub: b.bed_type },
          { label: 'Hospital', value: b.hospital_name },
          { label: 'Branch', value: b.branch_name },
          { label: 'Floor', value: b.floor, empty: 'Not set' },
        ]}
      />

      <ProfileSection
        title="Stay"
        rows={[
          {
            label: 'Status',
            value: <Badge tone={BOOKING_STATUS_TONE[b.booking_status]}>{b.booking_status}</Badge>,
          },
          { label: 'Admitted', mark: 'Ad', value: formatDateTime(b.admission_date) },
          ...(b.discharge_date
            ? [{ label: 'Discharged', mark: 'Dc', value: formatDateTime(b.discharge_date) }]
            : []),
          {
            label: b.booking_status === 'Active' ? 'Stay so far' : 'Length of stay',
            mark: 'St',
            value: stay,
            empty: 'Cancelled',
          },
        ]}
      />

      <ProfileSection title="Stay timeline">
        <ol className="m-0 list-none space-y-3 p-0">
          <TimelineItem
            icon={<CalendarCheck size={13} />}
            title="Booked"
            when={formatDateTime(b.created_at)}
            tone="bg-slate-100 text-slate-600"
          />
          <TimelineItem
            icon={<Building2 size={13} />}
            title="Admitted"
            when={formatDateTime(b.admission_date)}
            tone="bg-teal-50 text-teal-700"
          />
          {b.booking_status === 'Discharged' && (
            <TimelineItem
              icon={<LogOut size={13} />}
              title="Discharged"
              when={`${formatDateTime(b.discharge_date)} · stayed ${stay}`}
              tone="bg-emerald-50 text-emerald-600"
            />
          )}
          {b.booking_status === 'Cancelled' && (
            <TimelineItem
              icon={<Ban size={13} />}
              title="Cancelled"
              when={formatDateTime(b.updated_at)}
              tone="bg-rose-50 text-rose-600"
            />
          )}
          {b.booking_status === 'Active' && (
            <TimelineItem
              icon={<Clock size={13} />}
              title="Currently admitted"
              when={`${stay} so far`}
              tone="bg-amber-50 text-amber-600"
            />
          )}
        </ol>
      </ProfileSection>

      <ProfileSection title="Remarks" rows={[noteRow('Remarks', b.remarks)]} />

      <ProfileSection title="Record" rows={recordRows(b.created_at, b.updated_at)} />
    </WardProfileDrawer>
  );
}
