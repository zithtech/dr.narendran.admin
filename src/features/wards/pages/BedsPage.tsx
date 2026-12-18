import { App } from 'antd';
import { BedDouble, Eye } from 'lucide-react';
import { useMemo, useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { addedFacet } from '../../../components/ui/facets';
import { ActivityCell, Badge } from '../../../components/ui/primitives';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { filled, timeAgo } from '../../../lib/format';
import api from '../../../utils/api';
import BedModal from '../components/BedModal';
import { BedDrawer } from '../components/WardDrawers';
import { CardActions, RowAction } from '../components/WardUi';
import {
  type Bed,
  BED_STATUS_TONE,
  BED_STATUSES,
  type BedStatus,
  ROOM_TYPES,
  roomLabel,
} from '../types';
import { bedStats } from '../wardStats';

const FACETS: Facet<Bed>[] = [
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    value: (b) => filled(b.hospital_name) ?? 'Unknown hospital',
  },
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    quick: true,
    value: (b) => b.branch_name,
  },
  {
    id: 'room',
    label: 'Room',
    allLabel: 'All rooms',
    // Room numbers repeat across branches, so the branch is part of the choice.
    value: (b) => `${roomLabel(b)} (${b.branch_name})`,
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
    id: 'bed_type',
    label: 'Bed type',
    allLabel: 'All bed types',
    value: (b) => b.bed_type ?? 'Not specified',
    order: [...ROOM_TYPES, 'Not specified'],
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (b) => b.status,
    order: BED_STATUSES,
  },
  addedFacet<Bed>(),
];

const COLUMN_GROUPS = [
  { id: 'bed', label: 'Bed details', description: 'Which bed it is and its type.' },
  { id: 'location', label: 'Room & location', description: 'The room, hospital and branch.' },
  { id: 'status', label: 'Status', description: 'Whether it can be booked, and recent changes.' },
];

const StatusBadge = ({ status }: { status: BedStatus }) => (
  <Badge tone={BED_STATUS_TONE[status]}>{status}</Badge>
);

const lastActivity = (b: Bed) =>
  b.updated_at && b.updated_at !== b.created_at
    ? { label: 'Bed updated', when: timeAgo(b.updated_at) }
    : { label: 'Bed added', when: timeAgo(b.created_at) };

export default function BedsPage() {
  const resource = useResource<Bed>('beds', 'beds');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [editing, setEditing] = useState<{ bed: Bed | null } | null>(null);
  const [viewing, setViewing] = useState<Bed | null>(null);
  const stats = useMemo(
    () => bedStats(resource.items, new Date(resource.syncedAt ?? 0)),
    [resource.items, resource.syncedAt],
  );

  const columns: Column<Bed>[] = [
    {
      id: 'bed_number',
      header: 'Bed',
      group: 'bed',
      hideable: false,
      sort: (b) => b.bed_number.toLowerCase(),
      exportAs: [
        { header: 'Bed Number', value: (b) => b.bed_number },
        { header: 'Bed Type', value: (b) => b.bed_type },
      ],
      cell: (b) => (
        <NetworkNameCell
          name={`Bed ${b.bed_number}`}
          sub={b.bed_type ? `${b.bed_type} bed` : 'No type'}
          onOpen={() => setViewing(b)}
        />
      ),
    },
    {
      id: 'room',
      header: 'Room',
      group: 'location',
      sort: (b) => b.room_number.toLowerCase(),
      exportAs: [
        { header: 'Room', value: roomLabel },
        { header: 'Room Type', value: (b) => b.room_type },
      ],
      cell: (b) => (
        <TwoLineCell
          main={`Room ${roomLabel(b)}${b.room_status === 'Inactive' ? ' (inactive)' : ''}`}
          sub={[b.room_type, b.floor].filter(Boolean).join(' · ')}
        />
      ),
    },
    {
      id: 'location',
      header: 'Hospital & branch',
      group: 'location',
      hideBelow: 'md',
      sort: (b) => (b.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (b) => b.hospital_name },
        { header: 'Branch', value: (b) => b.branch_name },
      ],
      cell: (b) => <TwoLineCell main={filled(b.hospital_name) ?? 'Unknown'} sub={b.branch_name} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'status',
      sort: (b) => BED_STATUSES.indexOf(b.status),
      exportValue: (b) => b.status,
      cell: (b) => <StatusBadge status={b.status} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'status',
      hideBelow: 'xl',
      sort: (b) => new Date(b.updated_at || b.created_at).getTime(),
      export: false,
      cell: (b) => <ActivityCell {...lastActivity(b)} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="BEDS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Bed summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Bed Management"
        subtitle="Beds in each room and whether they can be booked."
        icon={BedDouble}
        noun="bed"
        nounPlural="beds"
        resource={resource}
        searchPlaceholder="Search bed, room, branch…"
        searchFields={(b) => [
          b.bed_number,
          b.bed_type,
          b.room_number,
          b.room_name,
          b.floor,
          b.hospital_name,
          b.branch_name,
          b.status,
        ]}
        facets={FACETS}
        dateOf={(b) => b.created_at}
        dateLabel="Added"
        columns={columns}
        createLabel="Add Bed"
        onCreate={() => setEditing({ bed: null })}
        onEdit={(bed) => setEditing({ bed })}
        onDelete={(b) => api.delete(`beds/${b.id}`)}
        nameOf={(b) => `bed ${b.bed_number}`}
        deleteWarning="A bed with booking history cannot be deleted. Mark it Inactive instead."
        view="own"
        rowActions={(b) => (
          <RowAction
            label={`View bed ${b.bed_number}`}
            title="View"
            icon={Eye}
            onClick={() => setViewing(b)}
          />
        )}
        keepDefaultActions
        onRowClick={setViewing}
        activeId={viewing?.id ?? null}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(b, h) => (
          <RecordCard
            key={b.id}
            testId={`bed-card-${b.id}`}
            icon={BedDouble}
            name={`Bed ${b.bed_number}`}
            sub={`Room ${roomLabel(b)}`}
            badge={<StatusBadge status={b.status} />}
            isActive={viewing?.id === b.id}
            onOpen={() => setViewing(b)}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            details={[
              { label: 'Bed type', value: b.bed_type ?? 'Not specified' },
              { label: 'Room type', value: b.room_type, sub: filled(b.floor) },
              { label: 'Hospital', value: b.hospital_name ?? 'Unknown', sub: b.branch_name },
              {
                label: 'Room status',
                value: b.room_status === 'Active' ? 'Active' : 'Inactive',
              },
            ]}
            footer={`${lastActivity(b).label} ${lastActivity(b).when}`}
            actions={
              <CardActions
                name={`bed ${b.bed_number}`}
                onView={() => setViewing(b)}
                onEdit={h.isUpdateAllowed ? h.onEdit : undefined}
                onDelete={h.isDeleteAllowed ? h.onDelete : undefined}
              />
            }
          />
        )}
      />

      {viewing && (
        <BedDrawer
          bed={viewing}
          onClose={() => setViewing(null)}
          onEdit={
            canUpdate('BEDS')
              ? () => {
                  setEditing({ bed: viewing });
                  setViewing(null);
                }
              : undefined
          }
        />
      )}

      {editing && (
        <BedModal
          bed={editing.bed}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void message.success(editing.bed ? 'Bed updated' : 'Bed created');
            setEditing(null);
            void resource.refresh();
          }}
        />
      )}
    </>
  );
}
