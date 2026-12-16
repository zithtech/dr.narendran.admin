import {
  Ban,
  BedDouble,
  Building2,
  CalendarCheck,
  CalendarClock,
  CircleCheck,
  ClipboardList,
  Clock,
  Hotel,
  LogOut,
  Pencil,
  Phone,
  UserRound,
  Wrench,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { DetailRow, Drawer, DrawerContactLine, DrawerSection } from '../../../components/ui/Drawer';
import { Badge, StatusDot } from '../../../components/ui/primitives';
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

function Details({
  title,
  items,
}: {
  title: string;
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <DrawerSection title={title}>
      <dl className="ui-dl" style={{ marginTop: 0 }}>
        {items.map((item) => (
          <DetailRow key={item.label} label={item.label} value={item.value} />
        ))}
      </dl>
    </DrawerSection>
  );
}

/** A related list: loading, its error, an empty message or the rows. */
function RelatedList<T>({
  loading,
  error,
  items,
  empty,
  render,
}: {
  loading: boolean;
  error: string;
  items: T[];
  empty: string;
  render: (item: T) => ReactNode;
}) {
  if (loading) return <p className="ui-muted m-0 text-xs">Loading…</p>;
  if (error) return <p className="m-0 text-xs text-rose-600">{error}</p>;
  if (items.length === 0) return <p className="ui-muted m-0 text-xs">{empty}</p>;
  return (
    <ul className="m-0 list-none divide-y divide-slate-100 rounded-lg border border-slate-200/70 p-0">
      {items.map(render)}
    </ul>
  );
}

function ListRow({ title, sub, aside }: { title: ReactNode; sub?: ReactNode; aside: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
      <div className="min-w-0">
        <div className="truncate font-semibold text-slate-800">{title}</div>
        {sub && <div className="truncate text-slate-500">{sub}</div>}
      </div>
      <div className="shrink-0">{aside}</div>
    </li>
  );
}

function Record({ added, updated }: { added: string; updated: string }) {
  return (
    <Details
      title="Record"
      items={[
        { label: 'Added', value: formatDateTime(added) },
        { label: 'Last updated', value: formatDateTime(updated) },
      ]}
    />
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="ui-btn ui-btn-primary" onClick={onClick}>
      <Pencil size={14} /> {label}
    </button>
  );
}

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
    <Drawer
      open
      className="ui-theme-teal"
      onClose={onClose}
      label="Room details"
      title={`Room ${room.room_number}`}
      subtitle={[room.room_name, room.hospital_name, room.branch_name].filter(Boolean).join(' · ')}
      icon={<Hotel size={22} />}
      tags={
        <>
          <Badge tone={ROOM_TYPE_TONE[room.room_type]}>{room.room_type}</Badge>
          <StatusDot active={room.status === 'Active'} />
        </>
      }
      stats={[
        { label: 'Beds', value: room.bed_count, icon: <BedDouble size={12} /> },
        { label: 'Available', value: room.available_beds, icon: <CircleCheck size={12} /> },
        { label: 'Occupied', value: room.occupied_beds, icon: <UserRound size={12} /> },
        { label: 'Occupancy', value: `${occupancy}%`, icon: <ClipboardList size={12} /> },
      ]}
      footer={
        <>
          <button type="button" className="ui-btn" onClick={onClose}>
            Close
          </button>
          {onEdit && <EditButton label="Edit Room" onClick={onEdit} />}
        </>
      }
    >
      <div className="space-y-4">
        {room.bed_count > 0 && (
          <DrawerSection title="Occupancy">
            <div
              className="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Occupancy"
              aria-valuenow={occupancy}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-blue-600" style={{ width: `${occupancy}%` }} />
            </div>
            <p className="mt-2 mb-0 text-xs text-slate-500">
              {room.occupied_beds} of {room.bed_count} beds occupied, {room.available_beds}{' '}
              available.
            </p>
          </DrawerSection>
        )}

        <Details
          title="Location"
          items={[
            { label: 'Hospital', value: room.hospital_name },
            { label: 'Branch', value: room.branch_name },
            { label: 'Floor', value: room.floor },
            { label: 'Room name', value: room.room_name },
          ]}
        />

        {canSeeBeds && (
          <DrawerSection title={`Beds in this room (${room.bed_count})`}>
            <RelatedList
              loading={beds.loading}
              error={beds.error}
              items={sortedBeds}
              empty="No beds have been added to this room yet."
              render={(bed) => {
                const stay = occupantOf.get(bed.id);
                return (
                  <ListRow
                    key={bed.id}
                    title={`Bed ${bed.bed_number}`}
                    sub={
                      stay
                        ? `${stay.patient_name} · since ${formatDateTime(stay.admission_date)}`
                        : (bed.bed_type ?? undefined)
                    }
                    aside={<Badge tone={BED_STATUS_TONE[bed.status]}>{bed.status}</Badge>}
                  />
                );
              }}
            />
          </DrawerSection>
        )}

        {room.description && (
          <DrawerSection title="Description">
            <p className="m-0 text-xs whitespace-pre-line text-slate-700">{room.description}</p>
          </DrawerSection>
        )}

        <Record added={room.created_at} updated={room.updated_at} />
      </div>
    </Drawer>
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

  return (
    <Drawer
      open
      className="ui-theme-teal"
      onClose={onClose}
      label="Bed details"
      title={`Bed ${bed.bed_number}`}
      subtitle={`Room ${roomLabel(bed)} · ${bed.branch_name}`}
      icon={<BedDouble size={22} />}
      tags={
        <>
          <Badge tone={BED_STATUS_TONE[bed.status]}>{bed.status}</Badge>
          {bed.room_status === 'Inactive' && <Badge tone="neutral">Room inactive</Badge>}
        </>
      }
      stats={[
        { label: 'Status', value: bed.status, icon: <CircleCheck size={12} /> },
        { label: 'Bed type', value: bed.bed_type ?? '—', icon: <BedDouble size={12} /> },
        {
          label: 'Stays',
          value: history.loading || history.error ? '—' : history.items.length,
          icon: <CalendarCheck size={12} />,
        },
        {
          label: 'Discharged',
          value: history.loading || history.error ? '—' : completed,
          icon: <LogOut size={12} />,
        },
      ]}
      footer={
        <>
          <button type="button" className="ui-btn" onClick={onClose}>
            Close
          </button>
          {onEdit && <EditButton label="Edit Bed" onClick={onEdit} />}
        </>
      }
    >
      <div className="space-y-4">
        {current && (
          <DrawerSection title="Current patient">
            <div className="space-y-2 [&>*]:block">
              <div className="text-sm font-semibold text-slate-900">{current.patient_name}</div>
              <DrawerContactLine
                icon={<ClipboardList size={14} />}
                label="Patient ID"
                value={current.patient_code}
              />
              <DrawerContactLine
                icon={<Phone size={14} />}
                label="Phone"
                value={current.patient_phone}
                href={current.patient_phone ? `tel:${current.patient_phone}` : null}
              />
              <DrawerContactLine
                icon={<CalendarClock size={14} />}
                label="Admitted"
                value={`${formatDateTime(current.admission_date)} (${bookingStay(current, now)})`}
              />
            </div>
          </DrawerSection>
        )}

        {bed.status === 'Maintenance' && (
          <DrawerSection title="Maintenance">
            <p className="m-0 flex items-center gap-1.5 text-xs text-amber-700">
              <Wrench size={14} /> This bed is under maintenance and cannot be booked.
            </p>
          </DrawerSection>
        )}

        <Details
          title="Location"
          items={[
            { label: 'Hospital', value: bed.hospital_name },
            { label: 'Branch', value: bed.branch_name },
            { label: 'Room', value: roomLabel(bed) },
            { label: 'Room type', value: bed.room_type },
            { label: 'Floor', value: bed.floor },
            { label: 'Room status', value: bed.room_status },
          ]}
        />

        {canSeeHistory && (
          <DrawerSection title="Booking history">
            <RelatedList
              loading={history.loading}
              error={history.error}
              items={history.items.slice(0, 10)}
              empty="This bed has not been booked yet."
              render={(b) => (
                <ListRow
                  key={b.id}
                  title={b.patient_name}
                  sub={[formatDateTime(b.admission_date), bookingStay(b, now)]
                    .filter(Boolean)
                    .join(' · ')}
                  aside={
                    <Badge tone={BOOKING_STATUS_TONE[b.booking_status]}>{b.booking_status}</Badge>
                  }
                />
              )}
            />
            {history.items.length > 10 && (
              <p className="ui-muted mt-2 mb-0 text-xs">
                Showing the latest 10 of {history.items.length} bookings.
              </p>
            )}
          </DrawerSection>
        )}

        {bed.description && (
          <DrawerSection title="Description">
            <p className="m-0 text-xs whitespace-pre-line text-slate-700">{bed.description}</p>
          </DrawerSection>
        )}

        <Record added={bed.created_at} updated={bed.updated_at} />
      </div>
    </Drawer>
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
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${tone}`}
      >
        {icon}
      </span>
      <div className="text-xs">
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
    <Drawer
      open
      className="ui-theme-teal"
      onClose={onClose}
      label="Bed booking"
      title={b.patient_name}
      subtitle={[b.patient_code, b.patient_phone].filter(Boolean).join(' · ') || undefined}
      icon={<ClipboardList size={22} />}
      tags={<Badge tone={BOOKING_STATUS_TONE[b.booking_status]}>{b.booking_status}</Badge>}
      stats={[
        { label: 'Room', value: b.room_number, icon: <Hotel size={12} /> },
        { label: 'Bed', value: b.bed_number, icon: <BedDouble size={12} /> },
        {
          label: b.booking_status === 'Active' ? 'Stay so far' : 'Length of stay',
          value: stay ?? '—',
          icon: <Clock size={12} />,
        },
      ]}
      footer={
        <>
          <button type="button" className="ui-btn" onClick={onClose}>
            Close
          </button>
          {onCancel && (
            <button type="button" className="ui-btn" onClick={onCancel}>
              <Ban size={14} /> Cancel Booking
            </button>
          )}
          {onEdit && (
            <button type="button" className="ui-btn" onClick={onEdit}>
              <Pencil size={14} /> Edit
            </button>
          )}
          {onDischarge && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={onDischarge}>
              <LogOut size={14} /> Discharge
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <DrawerSection title="Patient">
          <div className="space-y-2 [&>*]:block">
            <DrawerContactLine icon={<UserRound size={14} />} label="Name" value={b.patient_name} />
            <DrawerContactLine
              icon={<ClipboardList size={14} />}
              label="Patient ID"
              value={b.patient_code}
            />
            <DrawerContactLine
              icon={<Phone size={14} />}
              label="Phone"
              value={b.patient_phone}
              href={b.patient_phone ? `tel:${b.patient_phone}` : null}
            />
          </div>
        </DrawerSection>

        <Details
          title="Bed allocation"
          items={[
            { label: 'Hospital', value: b.hospital_name },
            { label: 'Branch', value: b.branch_name },
            { label: 'Room', value: roomLabel(b) },
            { label: 'Room type', value: b.room_type },
            { label: 'Floor', value: b.floor },
            { label: 'Bed', value: b.bed_number },
            { label: 'Bed type', value: b.bed_type },
          ]}
        />

        <DrawerSection title="Stay timeline">
          <ol className="m-0 list-none space-y-3 p-0">
            <TimelineItem
              icon={<CalendarCheck size={12} />}
              title="Booked"
              when={formatDateTime(b.created_at)}
              tone="bg-slate-100 text-slate-600"
            />
            <TimelineItem
              icon={<Building2 size={12} />}
              title="Admitted"
              when={formatDateTime(b.admission_date)}
              tone="bg-blue-50 text-blue-600"
            />
            {b.booking_status === 'Discharged' && (
              <TimelineItem
                icon={<LogOut size={12} />}
                title="Discharged"
                when={`${formatDateTime(b.discharge_date)} · stayed ${stay}`}
                tone="bg-emerald-50 text-emerald-600"
              />
            )}
            {b.booking_status === 'Cancelled' && (
              <TimelineItem
                icon={<Ban size={12} />}
                title="Cancelled"
                when={formatDateTime(b.updated_at)}
                tone="bg-rose-50 text-rose-600"
              />
            )}
            {b.booking_status === 'Active' && (
              <TimelineItem
                icon={<Clock size={12} />}
                title="Currently admitted"
                when={`${stay} so far`}
                tone="bg-amber-50 text-amber-600"
              />
            )}
          </ol>
        </DrawerSection>

        {b.remarks && (
          <DrawerSection title="Remarks">
            <p className="m-0 text-xs whitespace-pre-line text-slate-700">{b.remarks}</p>
          </DrawerSection>
        )}
      </div>
    </Drawer>
  );
}
