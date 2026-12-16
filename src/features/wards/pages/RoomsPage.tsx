import { App } from 'antd';
import { BedDouble, DoorClosed, DoorOpen, Eye, Hotel } from 'lucide-react';
import { useState } from 'react';

import { type Column, DataView, type Facet, PrimaryCell } from '../../../components/ui/DataView';
import { Badge, StatusDot } from '../../../components/ui/primitives';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import api from '../../../utils/api';
import RoomModal from '../components/RoomModal';
import { RoomDrawer } from '../components/WardDrawers';
import { RowAction, StatCards, WardCard } from '../components/WardUi';
import { type Room, ROOM_TYPE_TONE, ROOM_TYPES } from '../types';

const FACETS: Facet<Room>[] = [
  {
    id: 'hospital',
    label: 'Hospital',
    allLabel: 'All hospitals',
    value: (r) => r.hospital_name,
  },
  { id: 'branch', label: 'Branch', allLabel: 'All branches', value: (r) => r.branch_name },
  {
    id: 'room_type',
    label: 'Room Type',
    allLabel: 'All room types',
    value: (r) => r.room_type,
    order: ROOM_TYPES,
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (r) => r.status,
    order: ['Active', 'Inactive'],
  },
];

const bedSummary = (r: Room) =>
  r.bed_count === 0 ? 'No beds' : `${r.available_beds} of ${r.bed_count} available`;

export default function RoomsPage() {
  const resource = useResource<Room>('rooms', 'rooms');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [editing, setEditing] = useState<{ room: Room | null } | null>(null);
  const [viewing, setViewing] = useState<Room | null>(null);
  const rooms = resource.items;
  const active = rooms.filter((r) => r.status === 'Active').length;

  const columns: Column<Room>[] = [
    {
      id: 'room_number',
      header: 'Room',
      sort: (r) => r.room_number.toLowerCase(),
      exportValue: (r) => r.room_number,
      cell: (r) => (
        <PrimaryCell
          name={r.room_number}
          sub={r.room_name ?? <span className="ui-muted">No name</span>}
          onOpen={() => setViewing(r)}
        />
      ),
    },
    {
      id: 'room_type',
      header: 'Type',
      sort: (r) => r.room_type,
      exportValue: (r) => r.room_type,
      cell: (r) => <Badge tone={ROOM_TYPE_TONE[r.room_type]}>{r.room_type}</Badge>,
    },
    {
      id: 'hospital_name',
      header: 'Hospital',
      hideBelow: 'lg',
      sort: (r) => (r.hospital_name ?? '').toLowerCase(),
      exportValue: (r) => r.hospital_name ?? '',
      cell: (r) => r.hospital_name ?? '—',
    },
    {
      id: 'branch_name',
      header: 'Branch',
      hideBelow: 'md',
      sort: (r) => r.branch_name.toLowerCase(),
      exportValue: (r) => r.branch_name,
      cell: (r) => r.branch_name,
    },
    {
      id: 'floor',
      header: 'Floor',
      hideBelow: 'lg',
      sort: (r) => r.floor ?? '',
      exportValue: (r) => r.floor ?? '',
      cell: (r) => r.floor ?? '—',
    },
    {
      id: 'bed_count',
      header: 'Beds',
      sort: (r) => r.bed_count,
      exportValue: (r) => r.bed_count,
      cell: bedSummary,
    },
    {
      id: 'status',
      header: 'Status',
      sort: (r) => r.status,
      exportValue: (r) => r.status,
      cell: (r) => <StatusDot active={r.status === 'Active'} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ROOMS"
        title="Room Management"
        subtitle="Rooms of each hospital and branch."
        icon={Hotel}
        noun="room"
        nounPlural="rooms"
        resource={resource}
        stats={
          <StatCards
            ready={resource.syncedAt !== null}
            stats={[
              { label: 'Total Rooms', value: rooms.length, icon: Hotel },
              { label: 'Active Rooms', value: active, icon: DoorOpen },
              {
                label: 'Inactive Rooms',
                value: rooms.length - active,
                icon: DoorClosed,
              },
              {
                label: 'Total Beds',
                value: rooms.reduce((sum, r) => sum + r.bed_count, 0),
                icon: BedDouble,
              },
            ]}
          />
        }
        searchPlaceholder="Search room number, name, floor…"
        searchFields={(r) => [r.room_number, r.room_name, r.floor, r.hospital_name, r.branch_name]}
        facets={FACETS}
        columns={columns}
        createLabel="Add Room"
        onCreate={() => setEditing({ room: null })}
        onEdit={(room) => setEditing({ room })}
        onDelete={(r) => api.delete(`rooms/${r.id}`)}
        nameOf={(r) => `room ${r.room_number}`}
        view="own"
        rowActions={(r) => (
          <RowAction
            label={`View room ${r.room_number}`}
            title="View"
            icon={Eye}
            onClick={() => setViewing(r)}
          />
        )}
        keepDefaultActions
        onRowClick={setViewing}
        activeId={viewing?.id ?? null}
        minTableWidth={860}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(r, h) => (
          <WardCard
            key={r.id}
            name={`Room ${r.room_number}`}
            subtitle={r.room_name ?? r.branch_name}
            icon={Hotel}
            status={<StatusDot active={r.status === 'Active'} />}
            details={[
              { label: 'Type', value: r.room_type },
              { label: 'Beds', value: bedSummary(r) },
              { label: 'Hospital', value: r.hospital_name },
              { label: 'Branch', value: r.branch_name },
              { label: 'Floor', value: r.floor },
            ]}
            selected={h.isSel}
            onToggle={h.showCheckCol ? h.toggleRow : undefined}
            onView={() => setViewing(r)}
            onEdit={h.isUpdateAllowed ? h.onEdit : undefined}
            onDelete={h.isDeleteAllowed ? h.onDelete : undefined}
          />
        )}
      />

      {viewing && (
        <RoomDrawer
          room={viewing}
          onClose={() => setViewing(null)}
          onEdit={
            canUpdate('ROOMS')
              ? () => {
                  setEditing({ room: viewing });
                  setViewing(null);
                }
              : undefined
          }
        />
      )}

      {editing && (
        <RoomModal
          room={editing.room}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void message.success(editing.room ? 'Room updated' : 'Room created');
            setEditing(null);
            void resource.refresh();
          }}
        />
      )}
    </>
  );
}
