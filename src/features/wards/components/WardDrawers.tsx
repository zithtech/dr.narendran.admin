import {
  ArrowRightLeft,
  Ban,
  CalendarCheck,
  ClipboardList,
  Clock,
  LogOut,
  Pencil,
  Undo2,
  UserPlus,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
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
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import {
  ageOf,
  type Bed,
  type BedBooking,
  bedLabel,
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  type BookingEvent,
  type BookingHistory,
  formatDateTime,
  inBed,
  OCCUPANCY_TONE,
  placeLabel,
  type Room,
  ROOM_TYPE_TONE,
  roomLabel,
  type Ward,
  wardLabel,
} from '../types';
import { useOptions } from '../useOptions';
import { BedLayout } from './BedLayout';

/*
 * The view drawers of Ward, Room and Bed Management and Bed Booking, in the build of the
 * Client Portals view drawer: the record's name on the teal header, then cards of labelled
 * rows, Close and the record's actions in the footer.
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

/** How long a patient has been in a bed, or was; nothing before admission or when cancelled. */
export function bookingStay(b: BedBooking, now: number): string | null {
  if (b.booking_status === 'Cancelled' || b.booking_status === 'Requested') return null;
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

export function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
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
 * Related records as rows of a profile card, e.g. the rooms of a ward. The same markup as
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

function OccupancyBar({ occupied, total }: { occupied: number; total: number }) {
  if (total === 0) return null;
  const occupancy = Math.round((occupied / total) * 100);
  return (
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
        {occupancy}% occupied: {occupied} of {total} beds.
      </p>
    </>
  );
}

/* ───────────────────────────── Ward ───────────────────────────── */

export function WardDrawer({
  ward,
  onClose,
  onEdit,
}: {
  ward: Ward;
  onClose: () => void;
  onEdit?: (() => void) | undefined;
}) {
  const rooms = useOptions<Room>(`rooms?ward_id=${ward.id}`);
  const sorted = [...rooms.items].sort((a, b) =>
    a.room_number.localeCompare(b.room_number, undefined, { numeric: true }),
  );

  return (
    <WardProfileDrawer
      open
      onClose={onClose}
      label="Ward details"
      profile={{
        name: ward.ward_name,
        sub: ward.ward_code,
        status: activeStatus(ward.status === 'Active'),
      }}
      footer={
        <Footer onClose={onClose}>
          {onEdit && <EditButton label="Edit ward" onClick={onEdit} />}
        </Footer>
      }
    >
      <ProfileSection
        title="Ward details"
        rows={[{ label: 'Ward code', mark: 'Cd', value: ward.ward_code }]}
      />
      <ProfileSection
        title="Location"
        rows={[
          { label: 'Hospital', value: ward.hospital_name },
          { label: 'Branch', value: ward.branch_name },
        ]}
      />
      <ProfileSection
        title="Occupancy"
        rows={[
          { label: 'Rooms', value: ward.room_count, sub: `${ward.active_rooms} active` },
          { label: 'Capacity', mark: 'Cp', value: `${ward.capacity} beds` },
          { label: 'Beds', value: ward.bed_count, empty: 'No beds' },
          { label: 'Available', mark: 'Av', value: ward.available_beds },
          { label: 'Occupied', mark: 'Oc', value: ward.occupied_beds },
        ]}
      >
        <OccupancyBar occupied={ward.occupied_beds} total={ward.bed_count} />
      </ProfileSection>
      <ProfileSection title={`Rooms in this ward (${ward.room_count})`}>
        <ProfileList
          loading={rooms.loading}
          error={rooms.error}
          empty="No rooms have been added to this ward yet."
          rows={sorted.map((r) => ({
            id: r.id,
            mark: markOf(r.room_number),
            label: r.room_type,
            value: `Room ${roomLabel(r)}`,
            sub: `${r.available_beds} of ${r.bed_count} beds free · capacity ${r.capacity}`,
            aside: <Badge tone={r.status === 'Active' ? 'green' : 'neutral'}>{r.status}</Badge>,
          }))}
        />
      </ProfileSection>
      <ProfileSection title="Record" rows={recordRows(ward.created_at, ward.updated_at)} />
    </WardProfileDrawer>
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
  // The layout is open to anyone who may see beds or bookings.
  const canSeeBeds = canView('BEDS') || canSeeBookings;
  const beds = useOptions<Bed>(canSeeBeds ? `beds?room_id=${room.id}` : null);
  const occupants = useOptions<BedBooking>(
    canSeeBookings ? `bed-bookings?room_id=${room.id}` : null,
  );
  const occupantOf = new Map(occupants.items.filter(inBed).map((b) => [b.bed_id, b.patient_name]));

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
          {
            label: 'Capacity',
            mark: 'Cp',
            value: `${room.capacity} beds`,
            sub: `Layout ${room.layout_rows} × ${room.layout_columns}`,
          },
        ]}
      />

      <ProfileSection
        title="Location"
        rows={[
          { label: 'Hospital', value: room.hospital_name },
          { label: 'Branch', value: room.branch_name },
          { label: 'Ward', value: wardLabel(room), empty: 'No ward' },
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
        <OccupancyBar occupied={room.occupied_beds} total={room.bed_count} />
      </ProfileSection>

      {canSeeBeds && (
        <ProfileSection title={`Bed layout (${room.bed_count} of ${room.capacity} beds)`}>
          {beds.loading || beds.error ? (
            <p className={beds.error ? 'm-0 text-[13px] text-rose-600' : 'm-0 text-[13px]'}>
              {beds.error || 'Loading…'}
            </p>
          ) : (
            <BedLayout
              label={`Bed layout of room ${room.room_number}`}
              rows={room.layout_rows}
              columns={room.layout_columns}
              beds={beds.items}
              noteOf={(bed) => occupantOf.get(bed.id)}
            />
          )}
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
  const current = history.items.find(inBed);
  const completed = history.items.filter((b) => b.booking_status === 'Discharged').length;
  const historyKnown = !history.loading && !history.error;

  return (
    <WardProfileDrawer
      open
      onClose={onClose}
      label="Bed details"
      profile={{
        name: `Bed ${bed.bed_number}`,
        sub: bed.bed_name ?? `Room ${roomLabel(bed)}`,
        status: { label: bed.occupancy, active: bed.bookable },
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

      <ProfileSection
        title="Bed details"
        rows={[
          {
            label: 'Occupancy',
            mark: 'Oc',
            value: <Badge tone={OCCUPANCY_TONE[bed.occupancy]}>{bed.occupancy}</Badge>,
            sub: bed.bookable
              ? 'Can take a patient now'
              : bed.occupancy === 'Available'
                ? 'Cannot take a patient: the bed, its room or its ward is inactive'
                : undefined,
          },
          {
            label: 'Status',
            value: <Badge tone={bed.status === 'Active' ? 'green' : 'neutral'}>{bed.status}</Badge>,
          },
          { label: 'Bed name', value: bed.bed_name, empty: 'No name' },
          { label: 'Bed type', mark: 'Ty', value: bed.bed_type, empty: 'Not specified' },
          {
            label: 'Tags',
            mark: 'Tg',
            value:
              bed.tags.length > 0 ? (
                <span className="flex flex-wrap gap-1">
                  {bed.tags.map((t) => (
                    <Badge key={t.id} tone="violet">
                      {t.name}
                    </Badge>
                  ))}
                </span>
              ) : null,
            empty: 'No tags',
          },
          {
            label: 'Position',
            mark: 'Ps',
            value: `Row ${bed.row_position}, column ${bed.column_position}`,
          },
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
          { label: 'Ward', value: wardLabel(bed), empty: 'No ward' },
          { label: 'Room', value: roomLabel(bed), sub: bed.room_type },
          { label: 'Floor', value: bed.floor, empty: 'Not set' },
          { label: 'Room status', mark: 'RS', value: bed.room_status },
        ]}
      />

      {canSeeHistory && (
        <ProfileSection title="Admission history">
          <ProfileList
            loading={history.loading}
            error={history.error}
            empty="No patient has been admitted to this bed yet."
            rows={history.items.slice(0, 10).map((b) => ({
              id: b.id,
              mark: markOf(b.patient_name),
              label: formatDateTime(b.admission_date),
              value: b.patient_name,
              sub: bookingStay(b, now) ?? undefined,
              aside: (
                <Badge tone={BOOKING_STATUS_TONE[b.booking_status]}>
                  {BOOKING_STATUS_LABEL[b.booking_status]}
                </Badge>
              ),
            }))}
          />
          {history.items.length > 10 && (
            <p className="profile-row-empty mt-2 mb-0 text-[13px]">
              Showing the latest 10 of {history.items.length} admissions.
            </p>
          )}
        </ProfileSection>
      )}

      <ProfileSection title="Record" rows={recordRows(bed.created_at, bed.updated_at)} />
    </WardProfileDrawer>
  );
}

/* ─────────────────────────── Bed booking ─────────────────────────── */

function useHistory(bookingId: string, version: string) {
  const [state, setState] = useState<{ key: string; data: BookingHistory | null; error: string }>({
    key: '',
    data: null,
    error: '',
  });
  const key = `${bookingId}#${version}`;
  useEffect(() => {
    let current = true;
    api
      .get<BookingHistory>(`bed-bookings/${bookingId}/history`)
      .then((res) => {
        if (current) setState({ key, data: res.data, error: '' });
      })
      .catch((err: unknown) => {
        if (current) {
          setState({ key, data: null, error: getErrorMessage(err, 'Failed to load the history.') });
        }
      });
    return () => {
      current = false;
    };
  }, [bookingId, key]);
  const ready = state.key === key;
  return { data: ready ? state.data : null, error: ready ? state.error : '', loading: !ready };
}

const EVENT_LOOK: Record<
  BookingEvent['event_type'],
  { title: string; icon: typeof Clock; tone: string }
> = {
  Requested: { title: 'Added to To Admit', icon: UserPlus, tone: 'bg-amber-50 text-amber-700' },
  Admitted: { title: 'Admitted', icon: CalendarCheck, tone: 'bg-teal-50 text-teal-700' },
  Edited: { title: 'Details corrected', icon: Pencil, tone: 'bg-slate-100 text-slate-600' },
  Transferred: { title: 'Transferred', icon: ArrowRightLeft, tone: 'bg-blue-50 text-blue-700' },
  DischargeRequested: {
    title: 'Discharge requested',
    icon: ClipboardList,
    tone: 'bg-violet-50 text-violet-700',
  },
  DischargeRequestWithdrawn: {
    title: 'Discharge request withdrawn',
    icon: Undo2,
    tone: 'bg-slate-100 text-slate-600',
  },
  Discharged: { title: 'Discharged', icon: LogOut, tone: 'bg-emerald-50 text-emerald-600' },
  Cancelled: { title: 'Cancelled', icon: Ban, tone: 'bg-rose-50 text-rose-600' },
};

const eventPlace = (ward: string | null, room: string | null, bed: string | null): string | null =>
  bed ? placeLabel({ ward_name: ward, room_number: room, bed_number: bed }) : null;

/** A patient as staff tell them apart: name and patient code, else the record id. */
const eventPatient = (
  name: string | null | undefined,
  code: string | null | undefined,
  id: string | null | undefined,
): string => `${name ?? 'Unknown patient'} (${code ?? id ?? '—'})`;

function EventItem({ event: e }: { event: BookingEvent }) {
  const look = EVENT_LOOK[e.event_type];
  const Icon = look.icon;
  const from = eventPlace(e.from_ward_name, e.from_room_number, e.from_bed_number);
  const to = eventPlace(e.to_ward_name, e.to_room_number, e.to_bed_number);
  const where =
    e.event_type === 'Transferred' ? `${from ?? '—'} → ${to ?? '—'}` : (to ?? from ?? null);
  return (
    <li className="flex items-start gap-3">
      <span
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${look.tone}`}
      >
        <Icon size={13} aria-hidden="true" />
      </span>
      <div className="min-w-0 text-[13px]">
        <div className="font-semibold text-slate-800">{look.title}</div>
        <div className="text-slate-500">
          {formatDateTime(e.occurred_at)}
          {e.performed_by_name && ` · by ${e.performed_by_name}`}
        </div>
        {where && <div className="text-slate-600">{where}</div>}
        {e.from_patient_id && e.to_patient_id && (
          <div className="text-slate-600" data-testid="event-patient-change">
            Patient:{' '}
            <span className="font-medium text-slate-700">
              {eventPatient(e.from_patient_name, e.from_patient_code, e.from_patient_id)}
            </span>{' '}
            →{' '}
            <span className="font-medium text-slate-700">
              {eventPatient(e.to_patient_name, e.to_patient_code, e.to_patient_id)}
            </span>
          </div>
        )}
        {e.reason && <div className="text-slate-600 italic">“{e.reason}”</div>}
      </div>
    </li>
  );
}

export function BookingDrawer({
  booking: b,
  onClose,
  actions,
}: {
  booking: BedBooking;
  onClose: () => void;
  /** The buttons allowed for this admission, after Close. */
  actions?: ReactNode;
}) {
  const now = useOpenedAt();
  const stay = bookingStay(b, now);
  const history = useHistory(b.id, b.updated_at);
  const age = ageOf(b.patient_date_of_birth, now);

  return (
    <WardProfileDrawer
      open
      onClose={onClose}
      label="Admission"
      profile={{
        name: b.patient_name,
        sub: [b.patient_code, b.patient_gender, age].filter(Boolean).join(' · ') || null,
        status: { label: BOOKING_STATUS_LABEL[b.booking_status], active: inBed(b) },
      }}
      footer={<Footer onClose={onClose}>{actions}</Footer>}
    >
      <ProfileSection title="Reach out" rows={[phoneRow(b.patient_phone)]} />

      <ProfileSection
        title="Current location"
        rows={[
          { label: 'Ward', value: wardLabel(b), empty: b.bed_id ? 'No ward' : 'Not admitted yet' },
          {
            label: 'Room',
            value: b.room_number ? roomLabel(b) : null,
            sub: b.room_type,
            empty: 'Not admitted yet',
          },
          {
            label: 'Bed',
            value: b.bed_number ? bedLabel(b) : null,
            sub: b.bed_type,
            empty: 'Not admitted yet',
          },
          { label: 'Hospital', value: b.hospital_name },
          { label: 'Branch', value: b.branch_name },
        ]}
      />

      <ProfileSection
        title="Admission"
        rows={[
          {
            label: 'Admission number',
            mark: 'No',
            value: b.admission_number,
            empty: 'Not numbered',
          },
          {
            label: 'Status',
            value: (
              <Badge tone={BOOKING_STATUS_TONE[b.booking_status]}>
                {BOOKING_STATUS_LABEL[b.booking_status]}
              </Badge>
            ),
          },
          {
            label: b.booking_status === 'Requested' ? 'Planned admission' : 'Admitted',
            mark: 'Ad',
            value: formatDateTime(b.admission_date),
          },
          { label: 'Admission type', mark: 'Ty', value: b.admission_type, empty: 'Not set' },
          noteRow('Reason', b.admission_reason),
          {
            label: 'Attending doctor',
            mark: 'Dr',
            value: b.attending_doctor_name,
            empty: 'Not set',
          },
          {
            label: 'Assigned nurse',
            mark: 'Nu',
            value: b.assigned_nurse_name,
            sub:
              [b.assigned_nurse_role, b.assigned_nurse_phone].filter(Boolean).join(' · ') ||
              undefined,
            empty: 'Not assigned',
          },
          { label: 'Department', mark: 'Dp', value: b.department, empty: 'Not set' },
          ...(stay
            ? [
                {
                  label: inBed(b) ? 'Stay so far' : 'Length of stay',
                  mark: 'St',
                  value: stay,
                },
              ]
            : []),
          noteRow('Notes', b.remarks),
        ]}
      />

      {(b.discharge_requested_at ?? b.discharge_date) && (
        <ProfileSection
          title="Discharge"
          rows={[
            ...(b.discharge_requested_at
              ? [
                  {
                    label: 'Requested',
                    mark: 'Rq',
                    value: formatDateTime(b.discharge_requested_at),
                    sub: b.discharge_requested_by_name
                      ? `by ${b.discharge_requested_by_name}`
                      : undefined,
                  },
                  {
                    label: 'Planned for',
                    mark: 'Pl',
                    value: formatDateTime(b.discharge_planned_date),
                  },
                  noteRow('Reason', b.discharge_reason),
                ]
              : []),
            ...(b.discharge_date
              ? [
                  { label: 'Discharged', mark: 'Dc', value: formatDateTime(b.discharge_date) },
                  noteRow('Discharge notes', b.discharge_notes),
                ]
              : []),
          ]}
        />
      )}

      {b.booking_status === 'Cancelled' && (
        <ProfileSection
          title="Cancellation"
          rows={[
            {
              label: 'Cancelled',
              mark: 'Cx',
              value: formatDateTime(b.cancelled_at ?? b.updated_at),
              sub: b.cancelled_by_name ? `by ${b.cancelled_by_name}` : undefined,
            },
            noteRow('Reason', b.cancel_reason),
          ]}
        />
      )}

      <ProfileSection title="History">
        {history.loading || history.error || !history.data ? (
          <p className={history.error ? 'm-0 text-[13px] text-rose-600' : 'm-0 text-[13px]'}>
            {history.error || 'Loading…'}
          </p>
        ) : (
          <ol className="m-0 list-none space-y-3 p-0" aria-label="Admission history">
            {history.data.events.map((e) => (
              <EventItem key={e.id} event={e} />
            ))}
            {inBed(b) && (
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                  <Clock size={13} aria-hidden="true" />
                </span>
                <div className="text-[13px]">
                  <div className="font-semibold text-slate-800">Currently admitted</div>
                  <div className="text-slate-500">{stay} so far</div>
                </div>
              </li>
            )}
          </ol>
        )}
      </ProfileSection>

      {history.data && history.data.assignments.length > 0 && (
        <ProfileSection title={`Beds held (${history.data.assignments.length})`}>
          <ProfileList
            loading={false}
            error=""
            empty=""
            rows={history.data.assignments.map((a) => ({
              id: a.id,
              mark: markOf(a.bed_number),
              label: `${formatDateTime(a.started_at)} → ${a.ended_at ? formatDateTime(a.ended_at) : 'now'}`,
              value: placeLabel(a),
              sub: a.transfer_reason ? `Moved here: ${a.transfer_reason}` : undefined,
              aside: (
                <Badge tone={a.ended_at ? 'neutral' : 'blue'}>
                  {a.ended_at ? (a.end_reason ?? 'Ended') : 'Current'}
                </Badge>
              ),
            }))}
          />
        </ProfileSection>
      )}

      <ProfileSection
        title="Record"
        rows={[
          ...recordRows(b.created_at, b.updated_at),
          { label: 'Created by', mark: 'By', value: b.created_by_name, empty: 'Not recorded' },
        ]}
      />
    </WardProfileDrawer>
  );
}
