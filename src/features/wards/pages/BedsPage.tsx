import { App } from 'antd';
import { BedDouble, Eye, Shapes, Tags } from 'lucide-react';
import { useMemo, useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { addedFacet } from '../../../components/ui/facets';
import { headerButtonClass } from '../../../components/ui/PageHeader';
import { ActivityCell, Badge, StatusDot } from '../../../components/ui/primitives';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { filled, timeAgo } from '../../../lib/format';
import api from '../../../utils/api';
import { AdmissionLocationBar, inBranch, useAdmissionLocation } from '../admissionLocation';
import { BedCatalogDrawer } from '../components/BedCatalogDrawer';
import BedModal from '../components/BedModal';
import { BedDrawer } from '../components/WardDrawers';
import { CardActions, RowAction } from '../components/WardUi';
import { deleteShown, showSaved } from '../savedRows';
import {
  type Bed,
  BED_OCCUPANCY,
  type BedOccupancy,
  OCCUPANCY_TONE,
  ROOM_TYPES,
  roomLabel,
  wardLabel,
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
    value: (b) => b.branch_name,
  },
  {
    id: 'ward',
    label: 'Ward',
    allLabel: 'All wards',
    quick: true,
    value: (b) => (b.ward_name ? `${wardLabel(b)} (${b.branch_name})` : 'No ward'),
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
    value: (b) => b.room_type,
    order: ROOM_TYPES,
  },
  {
    id: 'bed_type',
    label: 'Bed type',
    allLabel: 'All bed types',
    quick: true,
    value: (b) => b.bed_type ?? 'Not specified',
  },
  {
    id: 'occupancy',
    label: 'Occupancy',
    allLabel: 'Any occupancy',
    quick: true,
    value: (b) => b.occupancy,
    order: BED_OCCUPANCY,
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (b) => b.status,
    order: ['Active', 'Inactive'],
  },
  addedFacet<Bed>(),
];

const COLUMN_GROUPS = [
  { id: 'bed', label: 'Bed details', description: 'Which bed it is, its type and tags.' },
  { id: 'location', label: 'Room & location', description: 'The ward, room and position.' },
  {
    id: 'status',
    label: 'Status',
    description: 'Occupancy, whether it is in use, and recent changes.',
  },
];

const OccupancyBadge = ({ occupancy }: { occupancy: BedOccupancy }) => (
  <Badge tone={OCCUPANCY_TONE[occupancy]}>{occupancy}</Badge>
);

const tagNames = (b: Bed) => b.tags.map((t) => t.name).join(', ');

const lastActivity = (b: Bed) =>
  b.updated_at && b.updated_at !== b.created_at
    ? { label: 'Bed updated', when: timeAgo(b.updated_at) }
    : { label: 'Bed added', when: timeAgo(b.created_at) };

export default function BedsPage() {
  const location = useAdmissionLocation();
  const resource = useResource<Bed>(inBranch('beds', location), 'beds');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [editing, setEditing] = useState<{ bed: Bed | null } | null>(null);
  const [viewing, setViewing] = useState<Bed | null>(null);
  const [catalog, setCatalog] = useState<'types' | 'tags' | null>(null);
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
        { header: 'Bed Name', value: (b) => b.bed_name },
        { header: 'Bed Type', value: (b) => b.bed_type },
      ],
      cell: (b) => (
        <NetworkNameCell
          name={`Bed ${b.bed_number}`}
          sub={[b.bed_name, b.bed_type ? `${b.bed_type} bed` : 'No type']
            .filter(Boolean)
            .join(' · ')}
          onOpen={() => setViewing(b)}
        />
      ),
    },
    {
      id: 'tags',
      header: 'Tags',
      group: 'bed',
      hideBelow: 'lg',
      sort: (b) => tagNames(b).toLowerCase(),
      exportValue: tagNames,
      cell: (b) =>
        b.tags.length ? (
          <span className="flex flex-wrap gap-1">
            {b.tags.map((t) => (
              <Badge key={t.id} tone="violet">
                {t.name}
              </Badge>
            ))}
          </span>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'room',
      header: 'Ward & room',
      group: 'location',
      sort: (b) => `${b.ward_name ?? ''} ${b.room_number}`.toLowerCase(),
      exportAs: [
        { header: 'Ward', value: (b) => b.ward_name },
        { header: 'Room', value: roomLabel },
        { header: 'Row', value: (b) => b.row_position },
        { header: 'Column', value: (b) => b.column_position },
      ],
      cell: (b) => (
        <TwoLineCell
          main={`Room ${roomLabel(b)}${b.room_status === 'Inactive' ? ' (inactive)' : ''}`}
          sub={[b.ward_name ?? 'No ward', `Row ${b.row_position}, col ${b.column_position}`].join(
            ' · ',
          )}
        />
      ),
    },
    {
      id: 'location',
      header: 'Hospital & branch',
      group: 'location',
      hideBelow: 'xl',
      sort: (b) => (b.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (b) => b.hospital_name },
        { header: 'Branch', value: (b) => b.branch_name },
      ],
      cell: (b) => <TwoLineCell main={filled(b.hospital_name) ?? 'Unknown'} sub={b.branch_name} />,
    },
    {
      id: 'occupancy',
      header: 'Occupancy',
      group: 'status',
      sort: (b) => BED_OCCUPANCY.indexOf(b.occupancy),
      exportValue: (b) => b.occupancy,
      cell: (b) => <OccupancyBadge occupancy={b.occupancy} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'status',
      sort: (b) => b.status,
      exportValue: (b) => b.status,
      cell: (b) => <StatusDot active={b.status === 'Active'} />,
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
          <>
            <AdmissionLocationBar />
            {resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Bed summary" items={stats} loading={!resource.syncedAt} />
            )}
          </>
        }
        title="Bed Management"
        subtitle="Beds in each room: their type, tags, position, and whether a patient is in them."
        icon={BedDouble}
        noun="bed"
        nounPlural="beds"
        resource={resource}
        searchPlaceholder="Search bed, room, ward, type, tag…"
        searchFields={(b) => [
          b.bed_number,
          b.bed_name,
          b.bed_type,
          tagNames(b),
          b.ward_name,
          b.room_number,
          b.room_name,
          b.floor,
          b.hospital_name,
          b.branch_name,
          b.occupancy,
        ]}
        // The branch is set for the whole Admission module, so no Hospital or Branch filter.
        facets={location ? FACETS.filter((f) => f.id !== 'hospital' && f.id !== 'branch') : FACETS}
        dateOf={(b) => b.created_at}
        dateLabel="Added"
        columns={location ? columns.filter((c) => c.id !== 'location') : columns}
        createLabel="Add Bed"
        onCreate={() => setEditing({ bed: null })}
        onEdit={(bed) => setEditing({ bed })}
        onDelete={(b) => deleteShown(resource, b.id, () => api.delete(`beds/${b.id}`))}
        nameOf={(b) => `bed ${b.bed_number}`}
        deleteWarning="A bed with a patient in it or with admission history cannot be deleted. Mark it Inactive instead."
        extraActions={
          <>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={() => setCatalog('types')}
              title="Bed types"
            >
              <Shapes size={13} className="text-slate-500" aria-hidden="true" />
              <span>Bed types</span>
            </button>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={() => setCatalog('tags')}
              title="Bed tags"
            >
              <Tags size={13} className="text-slate-500" aria-hidden="true" />
              <span>Bed tags</span>
            </button>
          </>
        }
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
        minTableWidth={860}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(b, h) => (
          <RecordCard
            key={b.id}
            testId={`bed-card-${b.id}`}
            icon={BedDouble}
            name={`Bed ${b.bed_number}`}
            sub={`Room ${roomLabel(b)}`}
            badge={<OccupancyBadge occupancy={b.occupancy} />}
            isActive={viewing?.id === b.id}
            onOpen={() => setViewing(b)}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            details={[
              {
                label: 'Bed type',
                value: b.bed_type ?? 'Not specified',
                sub: tagNames(b) || undefined,
              },
              { label: 'Ward', value: b.ward_name ?? 'No ward', sub: b.branch_name },
              {
                label: 'Position',
                value: `Row ${b.row_position}, column ${b.column_position}`,
              },
              {
                label: 'Status',
                value: b.status,
                sub: b.room_status === 'Inactive' ? 'Room inactive' : undefined,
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
          // The page lists every bed of the Admission branch: the form places beds against it.
          {...(location && resource.syncedAt !== null ? { branchBeds: resource.items } : {})}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            void message.success(editing.bed ? 'Bed updated' : 'Bed created');
            setEditing(null);
            // The answer is the list's row: no reload.
            showSaved(resource, saved, location);
          }}
        />
      )}

      {catalog && (
        <BedCatalogDrawer
          kind={catalog}
          onClose={() => setCatalog(null)}
          onChanged={() => {
            void resource.refresh();
          }}
        />
      )}
    </>
  );
}
