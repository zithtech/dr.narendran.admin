import { App } from 'antd';
import { Ban, BedDouble, ClipboardList, Eye, LogOut, Pencil, UserCheck } from 'lucide-react';
import { useState } from 'react';

import { type Column, DataView, type Facet, PrimaryCell } from '../../../components/ui/DataView';
import { Badge } from '../../../components/ui/primitives';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { formatExportDate } from '../../../lib/format';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import BedBookingModal from '../components/BedBookingModal';
import { BookingDrawer } from '../components/WardDrawers';
import { RowAction, StatCards, WardCard } from '../components/WardUi';
import {
  type Bed,
  type BedBooking,
  BOOKING_STATUS_TONE,
  BOOKING_STATUSES,
  type BookingStatus,
  formatDateTime,
  roomLabel,
} from '../types';

// Names and numbers repeat across patients and branches, so each choice also
// carries what tells them apart.
const FACETS: Facet<BedBooking>[] = [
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
    id: 'booking_status',
    label: 'Booking Status',
    allLabel: 'All statuses',
    value: (b) => b.booking_status,
    order: BOOKING_STATUSES,
  },
];

const StatusBadge = ({ status }: { status: BookingStatus }) => (
  <Badge tone={BOOKING_STATUS_TONE[status]}>{status}</Badge>
);

export default function BedBookingsPage() {
  const resource = useResource<BedBooking>('bed-bookings', 'bed bookings');
  const availableBeds = useResource<Bed>('beds?bookable=true', 'available beds');
  const { message, modal } = App.useApp();
  const { canUpdate, canDelete } = usePermission();
  const [editing, setEditing] = useState<{ booking: BedBooking | null } | null>(null);
  const [viewing, setViewing] = useState<BedBooking | null>(null);
  const bookings = resource.items;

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
    <>
      {mayUpdate(b) && (
        <RowAction
          label={`Discharge ${b.patient_name}`}
          title="Discharge"
          icon={LogOut}
          tone="green"
          onClick={() => close(b, 'discharge')}
        />
      )}
      {mayCancel(b) && (
        <RowAction
          label={`Cancel booking of ${b.patient_name}`}
          title="Cancel booking"
          icon={Ban}
          tone="red"
          onClick={() => close(b, 'cancel')}
        />
      )}
    </>
  );

  const columns: Column<BedBooking>[] = [
    {
      id: 'patient_name',
      header: 'Patient',
      sort: (b) => b.patient_name.toLowerCase(),
      exportValue: (b) => b.patient_name,
      cell: (b) => (
        <PrimaryCell
          name={b.patient_name}
          sub={b.patient_code ?? b.patient_phone ?? ''}
          onOpen={() => setViewing(b)}
        />
      ),
    },
    {
      id: 'room_number',
      header: 'Room',
      sort: (b) => b.room_number.toLowerCase(),
      exportValue: roomLabel,
      cell: roomLabel,
    },
    {
      id: 'bed_number',
      header: 'Bed',
      sort: (b) => b.bed_number.toLowerCase(),
      exportValue: (b) => b.bed_number,
      cell: (b) => b.bed_number,
    },
    {
      id: 'branch_name',
      header: 'Branch',
      hideBelow: 'xl',
      sort: (b) => b.branch_name.toLowerCase(),
      exportValue: (b) => b.branch_name,
      cell: (b) => b.branch_name,
    },
    {
      id: 'admission_date',
      header: 'Admitted',
      hideBelow: 'md',
      sort: (b) => new Date(b.admission_date).getTime(),
      exportValue: (b) => formatExportDate(b.admission_date, true),
      cell: (b) => formatDateTime(b.admission_date),
    },
    {
      id: 'discharge_date',
      header: 'Discharged',
      hideBelow: 'lg',
      sort: (b) => (b.discharge_date ? new Date(b.discharge_date).getTime() : 0),
      exportValue: (b) => formatExportDate(b.discharge_date, true),
      cell: (b) => formatDateTime(b.discharge_date),
    },
    {
      id: 'booking_status',
      header: 'Status',
      sort: (b) => BOOKING_STATUSES.indexOf(b.booking_status),
      exportValue: (b) => b.booking_status,
      cell: (b) => <StatusBadge status={b.booking_status} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="BED_BOOKINGS"
        title="Bed Booking"
        subtitle="Admit patients to beds, discharge them and cancel bookings."
        icon={ClipboardList}
        noun="booking"
        nounPlural="bookings"
        resource={resource}
        stats={
          <StatCards
            ready={resource.syncedAt !== null && availableBeds.syncedAt !== null}
            stats={[
              {
                label: 'Total Bookings',
                value: bookings.length,
                icon: ClipboardList,
              },
              {
                label: 'Active Admissions',
                value: bookings.filter(isActive).length,
                icon: UserCheck,
              },
              {
                label: 'Available Beds',
                value: availableBeds.items.length,
                icon: BedDouble,
              },
            ]}
          />
        }
        searchPlaceholder="Search patient, room, bed…"
        searchFields={(b) => [
          b.patient_name,
          b.patient_code,
          b.patient_phone,
          b.room_number,
          b.room_name,
          b.bed_number,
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
        minTableWidth={860}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(b) => (
          <WardCard
            key={b.id}
            name={b.patient_name}
            subtitle={b.patient_code ?? b.patient_phone ?? ''}
            icon={ClipboardList}
            status={<StatusBadge status={b.booking_status} />}
            details={[
              { label: 'Room', value: roomLabel(b) },
              { label: 'Bed', value: b.bed_number },
              { label: 'Admitted', value: formatDateTime(b.admission_date) },
              { label: 'Discharged', value: formatDateTime(b.discharge_date) },
            ]}
            onView={() => setViewing(b)}
            onEdit={mayUpdate(b) ? () => setEditing({ booking: b }) : undefined}
            actions={closeActions(b)}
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
