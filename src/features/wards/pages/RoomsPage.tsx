import { App } from 'antd';
import { Eye, Hotel } from 'lucide-react';
import { useMemo, useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { addedFacet } from '../../../components/ui/facets';
import { ActivityCell, Badge, StatusDot } from '../../../components/ui/primitives';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { filled, timeAgo } from '../../../lib/format';
import api from '../../../utils/api';
import { AdmissionLocationBar, inBranch, useAdmissionLocation } from '../admissionLocation';
import RoomModal from '../components/RoomModal';
import { RoomDrawer } from '../components/WardDrawers';
import { CardActions, OccupancyCell, RowAction } from '../components/WardUi';
import { deleteShown, showSaved } from '../savedRows';
import { type Room, ROOM_TYPE_TONE, ROOM_TYPES, wardLabel } from '../types';
import { roomStats } from '../wardStats';

/** Rooms with beds, by how full they are; for the Occupancy filter. */
function occupancyBand(r: Room): string {
  if (r.bed_count === 0) return 'No beds';
  if (r.available_beds === 0) return 'Full';
  if (r.occupied_beds === 0) return 'Empty';
  return 'Partly occupied';
}

const FACETS: Facet<Room>[] = [
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    quick: true,
    value: (r) => filled(r.hospital_name) ?? 'Unknown hospital',
  },
  { id: 'branch', label: 'Branches', allLabel: 'All branches', value: (r) => r.branch_name },
  {
    id: 'ward',
    label: 'Ward',
    allLabel: 'All wards',
    quick: true,
    // Ward names repeat across branches, so the branch is part of the choice.
    value: (r) => (r.ward_name ? `${wardLabel(r)} (${r.branch_name})` : 'No ward'),
  },
  {
    id: 'room_type',
    label: 'Room type',
    allLabel: 'All room types',
    quick: true,
    value: (r) => r.room_type,
    order: ROOM_TYPES,
  },
  {
    id: 'occupancy',
    label: 'Occupancy',
    allLabel: 'Any occupancy',
    value: occupancyBand,
    order: ['Empty', 'Partly occupied', 'Full', 'No beds'],
  },
  {
    id: 'floor',
    label: 'Floor',
    allLabel: 'All floors',
    value: (r) => filled(r.floor) ?? 'Not set',
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (r) => r.status,
    order: ['Active', 'Inactive'],
  },
  addedFacet<Room>(),
];

const COLUMN_GROUPS = [
  { id: 'room', label: 'Room details', description: 'Which room it is and its type.' },
  { id: 'location', label: 'Location', description: 'Ward, hospital, branch and floor.' },
  { id: 'beds', label: 'Beds & status', description: 'Occupancy and recent changes.' },
];

const bedSummary = (r: Room) =>
  r.bed_count === 0 ? 'No beds' : `${r.available_beds} of ${r.bed_count} available`;

const capacityNote = (r: Room) =>
  `${r.bed_count} of ${r.capacity} placed · ${r.layout_rows} × ${r.layout_columns} layout`;

const lastActivity = (r: Room) =>
  r.updated_at && r.updated_at !== r.created_at
    ? { label: 'Room updated', when: timeAgo(r.updated_at) }
    : { label: 'Room added', when: timeAgo(r.created_at) };

export default function RoomsPage() {
  const location = useAdmissionLocation();
  const resource = useResource<Room>(inBranch('rooms', location), 'rooms');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [editing, setEditing] = useState<{ room: Room | null } | null>(null);
  const [viewing, setViewing] = useState<Room | null>(null);
  const stats = useMemo(() => roomStats(resource.items), [resource.items]);

  const columns: Column<Room>[] = [
    {
      id: 'room_number',
      header: 'Room',
      group: 'room',
      hideable: false,
      sort: (r) => r.room_number.toLowerCase(),
      exportAs: [
        { header: 'Room Number', value: (r) => r.room_number },
        { header: 'Room Name', value: (r) => r.room_name },
      ],
      cell: (r) => (
        <NetworkNameCell
          name={`Room ${r.room_number}`}
          sub={r.room_name ?? 'No name'}
          onOpen={() => setViewing(r)}
        />
      ),
    },
    {
      id: 'room_type',
      header: 'Type',
      group: 'room',
      sort: (r) => ROOM_TYPES.indexOf(r.room_type),
      exportValue: (r) => r.room_type,
      cell: (r) => <Badge tone={ROOM_TYPE_TONE[r.room_type]}>{r.room_type}</Badge>,
    },
    {
      id: 'ward',
      header: 'Ward',
      group: 'location',
      sort: (r) => (r.ward_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Ward', value: (r) => r.ward_name },
        { header: 'Ward Code', value: (r) => r.ward_code },
      ],
      cell: (r) => (
        <TwoLineCell
          main={r.ward_name}
          empty="No ward"
          sub={r.ward_status === 'Inactive' ? 'Ward inactive' : r.ward_code}
        />
      ),
    },
    {
      id: 'location',
      header: 'Hospital & branch',
      group: 'location',
      sort: (r) => (r.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (r) => r.hospital_name },
        { header: 'Branch', value: (r) => r.branch_name },
      ],
      cell: (r) => <TwoLineCell main={filled(r.hospital_name) ?? 'Unknown'} sub={r.branch_name} />,
    },
    {
      id: 'floor',
      header: 'Floor',
      group: 'location',
      hideBelow: 'lg',
      sort: (r) => r.floor ?? '',
      exportValue: (r) => r.floor ?? '',
      cell: (r) => filled(r.floor) ?? <span className="ui-muted">—</span>,
    },
    {
      id: 'beds',
      header: 'Beds',
      group: 'beds',
      sort: (r) => (r.bed_count ? r.occupied_beds / r.bed_count : -1),
      exportAs: [
        { header: 'Capacity', value: (r) => r.capacity },
        { header: 'Layout', value: (r) => `${r.layout_rows} x ${r.layout_columns}` },
        { header: 'Total Beds', value: (r) => r.bed_count },
        { header: 'Available Beds', value: (r) => r.available_beds },
        { header: 'Occupied Beds', value: (r) => r.occupied_beds },
      ],
      cell: (r) => (
        <OccupancyCell
          total={r.bed_count}
          occupied={r.occupied_beds}
          available={r.available_beds}
          note={capacityNote(r)}
        />
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'beds',
      sort: (r) => r.status,
      exportValue: (r) => r.status,
      cell: (r) => <StatusDot active={r.status === 'Active'} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'beds',
      hideBelow: 'xl',
      sort: (r) => new Date(r.updated_at || r.created_at).getTime(),
      export: false,
      cell: (r) => <ActivityCell {...lastActivity(r)} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ROOMS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          <>
            <AdmissionLocationBar />
            {/* Nothing to count when the list itself failed to load; the table shows the error. */}
            {resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Room summary" items={stats} loading={!resource.syncedAt} />
            )}
          </>
        }
        title="Room Management"
        subtitle="Rooms of each hospital and branch, and how full they are."
        icon={Hotel}
        noun="room"
        nounPlural="rooms"
        resource={resource}
        searchPlaceholder="Search room number, name, ward, floor…"
        searchFields={(r) => [
          r.room_number,
          r.room_name,
          r.room_type,
          r.floor,
          r.ward_name,
          r.ward_code,
          r.hospital_name,
          r.branch_name,
        ]}
        // The branch is set for the whole Admission module, so no Hospital or Branch filter.
        facets={location ? FACETS.filter((f) => f.id !== 'hospital' && f.id !== 'branch') : FACETS}
        dateOf={(r) => r.created_at}
        dateLabel="Added"
        columns={location ? columns.filter((c) => c.id !== 'location') : columns}
        createLabel="Add Room"
        onCreate={() => setEditing({ room: null })}
        onEdit={(room) => setEditing({ room })}
        onDelete={(r) => deleteShown(resource, r.id, () => api.delete(`rooms/${r.id}`))}
        nameOf={(r) => `room ${r.room_number}`}
        deleteWarning="A room with beds cannot be deleted. Delete or move its beds first, or mark it Inactive."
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
          <RecordCard
            key={r.id}
            testId={`room-card-${r.id}`}
            icon={Hotel}
            name={`Room ${r.room_number}`}
            sub={r.room_name ?? r.branch_name}
            badge={<StatusDot active={r.status === 'Active'} />}
            isActive={viewing?.id === r.id}
            onOpen={() => setViewing(r)}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            details={[
              {
                label: 'Type',
                value: <Badge tone={ROOM_TYPE_TONE[r.room_type]}>{r.room_type}</Badge>,
              },
              { label: 'Beds', value: bedSummary(r), sub: capacityNote(r) },
              { label: 'Ward', value: r.ward_name ?? 'No ward', sub: r.ward_code ?? undefined },
              { label: 'Hospital', value: r.hospital_name ?? 'Unknown', sub: r.branch_name },
              { label: 'Floor', value: filled(r.floor) ?? 'Not set' },
            ]}
            footer={`${lastActivity(r).label} ${lastActivity(r).when}`}
            actions={
              <CardActions
                name={`room ${r.room_number}`}
                onView={() => setViewing(r)}
                onEdit={h.isUpdateAllowed ? h.onEdit : undefined}
                onDelete={h.isDeleteAllowed ? h.onDelete : undefined}
              />
            }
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
          // The page lists every room of the Admission branch: the form checks numbers against it.
          {...(location && resource.syncedAt !== null ? { branchRooms: resource.items } : {})}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            void message.success(editing.room ? 'Room updated' : 'Room created');
            setEditing(null);
            // The answer is the list's row: no reload.
            showSaved(resource, saved, location);
          }}
        />
      )}
    </>
  );
}
