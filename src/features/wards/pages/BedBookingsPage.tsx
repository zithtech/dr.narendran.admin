import { App } from 'antd';
import { Ban, ClipboardList, Eye, LogOut, Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { ActivityCell, Badge } from '../../../components/ui/primitives';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { filled, formatExportDate, monthKey, monthLabel, timeAgo } from '../../../lib/format';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import BedBookingModal from '../components/BedBookingModal';
import { BookingDrawer, stayLength } from '../components/WardDrawers';
import { CardActions, RowAction } from '../components/WardUi';
import {
  type Bed,
  type BedBooking,
  BOOKING_STATUS_TONE,
  BOOKING_STATUSES,
  type BookingStatus,
  formatDateTime,
  ROOM_TYPES,
  roomLabel,
} from '../types';
import { bookingStats } from '../wardStats';

// Names and numbers repeat across patients and branches, so each choice also
// carries what tells them apart.
const FACETS: Facet<BedBooking>[] = [
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    quick: true,
    value: (b) => b.branch_name,
  },
  {
    id: 'room_type',
    label: 'Room type',
    allLabel: 'All room types',
    quick: true,
    value: (b) => b.room_type,
    order: ROOM_TYPES,
  },
  {
    id: 'booking_status',
    label: 'Booking status',
    allLabel: 'All statuses',
    quick: true,
    value: (b) => b.booking_status,
    order: BOOKING_STATUSES,
  },
  {
    id: 'patient',
    label: 'Patient',
    allLabel: 'All patients',
    value: (b) => [b.patient_name, b.patient_code].filter(Boolean).join(' · '),
  },
  {
    id: 'room',
    label: 'Room',
    allLabel: 'All rooms',
    value: (b) => `${roomLabel(b)} (${b.branch_name})`,
  },
  {
    id: 'bed',
    label: 'Bed',
    allLabel: 'All beds',
    value: (b) => `${b.bed_number} · Room ${b.room_number} (${b.branch_name})`,
  },
  {
    id: 'admitted',
    label: 'Admitted',
    allLabel: 'All months',
    value: (b) => monthKey(b.admission_date),
    optionLabel: monthLabel,
    sortBy: 'value-desc',
  },
];

const COLUMN_GROUPS = [
  { id: 'patient', label: 'Patient', description: 'Who is admitted.' },
  { id: 'allocation', label: 'Bed allocation', description: 'Room, bed, hospital and branch.' },
  { id: 'stay', label: 'Stay & status', description: 'Admission, discharge and recent changes.' },
];

const StatusBadge = ({ status }: { status: BookingStatus }) => (
  <Badge tone={BOOKING_STATUS_TONE[status]}>{status}</Badge>
);

/** "3 days so far", "stayed 2 days", or nothing for a cancelled booking. */
function stayNote(b: BedBooking): string {
  if (b.booking_status === 'Cancelled') return 'Cancelled';
  if (b.booking_status === 'Active') return `${stayLength(b.admission_date, Date.now())} so far`;
  return b.discharge_date
    ? `Stayed ${stayLength(b.admission_date, new Date(b.discharge_date).getTime())}`
    : '—';
}

function lastActivity(b: BedBooking) {
  if (b.booking_status === 'Discharged' && b.discharge_date) {
    return { label: 'Discharged', when: timeAgo(b.discharge_date) };
  }
  if (b.booking_status === 'Cancelled') return { label: 'Cancelled', when: timeAgo(b.updated_at) };
  if (b.updated_at && b.updated_at !== b.created_at) {
    return { label: 'Booking updated', when: timeAgo(b.updated_at) };
  }
  return { label: 'Bed booked', when: timeAgo(b.created_at) };
}

export default function BedBookingsPage() {
  const resource = useResource<BedBooking>('bed-bookings', 'bed bookings');
  const availableBeds = useResource<Bed>('beds?bookable=true', 'available beds');
  const { message, modal } = App.useApp();
  const { canUpdate, canDelete } = usePermission();
  const [editing, setEditing] = useState<{ booking: BedBooking | null } | null>(null);
  const [viewing, setViewing] = useState<BedBooking | null>(null);
  const stats = useMemo(
    () =>
      bookingStats(
        resource.items,
        availableBeds.syncedAt ? availableBeds.items.length : null,
        new Date(resource.syncedAt ?? 0),
      ),
    [resource.items, resource.syncedAt, availableBeds.items, availableBeds.syncedAt],
  );

  const refresh = () => Promise.all([resource.refresh(), availableBeds.refresh()]);

  const close = (b: BedBooking, action: 'discharge' | 'cancel') => {
    const discharge = action === 'discharge';
    modal.confirm({
      title: discharge ? `Discharge ${b.patient_name}?` : 'Cancel this booking?',
      content: discharge
        ? `The discharge time is recorded as now and bed ${b.bed_number} in room ${b.room_number} becomes available.`
        : `The booking of ${b.patient_name} is cancelled and bed ${b.bed_number} in room ${b.room_number} becomes available.`,
      okText: discharge ? 'Discharge' : 'Cancel Booking',
      cancelText: discharge ? 'Not now' : 'Keep Booking',
      okButtonProps: { danger: !discharge },
      onOk: async () => {
        try {
          await api.post(`bed-bookings/${b.id}/${action}`);
          void message.success(discharge ? 'Patient discharged' : 'Booking cancelled');
        } catch (err: unknown) {
          void message.error(getErrorMessage(err, `Failed to ${action} the booking.`));
        }
        setViewing(null);
        await refresh();
      },
    });
  };

  // Only an active booking can be changed, discharged or cancelled.
  const isActive = (b: BedBooking) => b.booking_status === 'Active';
  const mayUpdate = (b: BedBooking) => isActive(b) && canUpdate('BED_BOOKINGS');
  const mayCancel = (b: BedBooking) => isActive(b) && canDelete('BED_BOOKINGS');

  const closeActions = (b: BedBooking) => (
    <span className="inline-flex items-center gap-1">
      {mayUpdate(b) && (
        <RecordAction
          icon={LogOut}
          label={`Discharge ${b.patient_name}`}
          text="Discharge"
          iconClassName="text-emerald-600"
          onClick={() => close(b, 'discharge')}
        />
      )}
      {mayCancel(b) && (
        <RecordAction
          icon={Ban}
          label={`Cancel booking of ${b.patient_name}`}
          text="Cancel"
          iconClassName="text-rose-600"
          onClick={() => close(b, 'cancel')}
        />
      )}
    </span>
  );

  const columns: Column<BedBooking>[] = [
    {
      id: 'patient_name',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      sort: (b) => b.patient_name.toLowerCase(),
      exportAs: [
        { header: 'Patient Name', value: (b) => b.patient_name },
        { header: 'Patient Code', value: (b) => b.patient_code },
        { header: 'Mobile Number', value: (b) => b.patient_phone },
      ],
      cell: (b) => (
        <NetworkNameCell
          name={b.patient_name}
          {...(b.patient_code ? { code: b.patient_code } : {})}
          codeLabel="patient code"
          sub="No patient code"
          onOpen={() => setViewing(b)}
        />
      ),
    },
    {
      id: 'room_bed',
      header: 'Room & bed',
      group: 'allocation',
      sort: (b) => `${b.room_number}-${b.bed_number}`.toLowerCase(),
      exportAs: [
        { header: 'Room', value: roomLabel },
        { header: 'Bed', value: (b) => b.bed_number },
        { header: 'Room Type', value: (b) => b.room_type },
      ],
      cell: (b) => (
        <TwoLineCell
          main={`Room ${b.room_number} · Bed ${b.bed_number}`}
          sub={[b.room_name, b.room_type].filter(Boolean).join(' · ')}
        />
      ),
    },
    {
      id: 'location',
      header: 'Hospital & branch',
      group: 'allocation',
      hideBelow: 'xl',
      sort: (b) => (b.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (b) => b.hospital_name },
        { header: 'Branch', value: (b) => b.branch_name },
      ],
      cell: (b) => <TwoLineCell main={filled(b.hospital_name) ?? 'Unknown'} sub={b.branch_name} />,
    },
    {
      id: 'admission_date',
      header: 'Admitted',
      group: 'stay',
      hideBelow: 'md',
      sort: (b) => new Date(b.admission_date).getTime(),
      exportValue: (b) => formatExportDate(b.admission_date, true),
      cell: (b) => <TwoLineCell main={formatDateTime(b.admission_date)} sub={stayNote(b)} />,
    },
    {
      id: 'discharge_date',
      header: 'Discharged',
      group: 'stay',
      hideBelow: 'lg',
      sort: (b) => (b.discharge_date ? new Date(b.discharge_date).getTime() : 0),
      exportValue: (b) => formatExportDate(b.discharge_date, true),
      cell: (b) =>
        b.discharge_date ? formatDateTime(b.discharge_date) : <span className="ui-muted">—</span>,
    },
    {
      id: 'booking_status',
      header: 'Status',
      group: 'stay',
      sort: (b) => BOOKING_STATUSES.indexOf(b.booking_status),
      exportValue: (b) => b.booking_status,
      cell: (b) => <StatusBadge status={b.booking_status} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'stay',
      hideBelow: 'xl',
      sort: (b) => new Date(b.updated_at || b.created_at).getTime(),
      export: false,
      cell: (b) => <ActivityCell {...lastActivity(b)} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="BED_BOOKINGS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Bed booking summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Bed Booking"
        subtitle="Admit patients to beds, discharge them and cancel bookings."
        icon={ClipboardList}
        noun="booking"
        nounPlural="bookings"
        resource={resource}
        searchPlaceholder="Search patient, phone, room, bed…"
        searchFields={(b) => [
          b.patient_name,
          b.patient_code,
          b.patient_phone,
          b.room_number,
          b.room_name,
          b.bed_number,
          b.branch_name,
          b.hospital_name,
          b.remarks,
        ]}
        facets={FACETS}
        dateOf={(b) => b.admission_date}
        dateLabel="Admitted"
        columns={columns}
        createLabel="Add Booking"
        onCreate={() => setEditing({ booking: null })}
        nameOf={(b) => `booking of ${b.patient_name}`}
        view="own"
        rowActions={(b) => (
          <>
            <RowAction
              label={`View booking of ${b.patient_name}`}
              title="View"
              icon={Eye}
              onClick={() => setViewing(b)}
            />
            {mayUpdate(b) && (
              <RowAction
                label={`Edit booking of ${b.patient_name}`}
                title="Edit"
                icon={Pencil}
                onClick={() => setEditing({ booking: b })}
              />
            )}
            {closeActions(b)}
          </>
        )}
        onRowClick={setViewing}
        activeId={viewing?.id ?? null}
        minTableWidth={900}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(b) => (
          <RecordCard
            key={b.id}
            testId={`booking-card-${b.id}`}
            icon={ClipboardList}
            name={b.patient_name}
            code={b.patient_code}
            codeLabel="patient code"
            sub={b.patient_phone}
            badge={<StatusBadge status={b.booking_status} />}
            isActive={viewing?.id === b.id}
            onOpen={() => setViewing(b)}
            details={[
              { label: 'Room', value: `Room ${roomLabel(b)}`, sub: b.room_type },
              { label: 'Bed', value: b.bed_number, sub: b.bed_type ?? undefined },
              { label: 'Admitted', value: formatDateTime(b.admission_date), sub: stayNote(b) },
              {
                label: 'Discharged',
                value: b.discharge_date ? formatDateTime(b.discharge_date) : '—',
              },
            ]}
            footer={`${lastActivity(b).label} ${lastActivity(b).when}`}
            actions={
              <CardActions
                name={`booking of ${b.patient_name}`}
                onView={() => setViewing(b)}
                onEdit={mayUpdate(b) ? () => setEditing({ booking: b }) : undefined}
              >
                {closeActions(b)}
              </CardActions>
            }
          />
        )}
      />

      {viewing && (
        <BookingDrawer
          booking={viewing}
          onClose={() => setViewing(null)}
          onEdit={
            mayUpdate(viewing)
              ? () => {
                  setEditing({ booking: viewing });
                  setViewing(null);
                }
              : undefined
          }
          onDischarge={mayUpdate(viewing) ? () => close(viewing, 'discharge') : undefined}
          onCancel={mayCancel(viewing) ? () => close(viewing, 'cancel') : undefined}
        />
      )}

      {editing && (
        <BedBookingModal
          booking={editing.booking}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void message.success(editing.booking ? 'Booking updated' : 'Bed booked');
            setEditing(null);
            void refresh();
          }}
        />
      )}
    </>
  );
}
