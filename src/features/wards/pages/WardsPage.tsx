import { App } from 'antd';
import { Eye, LayoutGrid } from 'lucide-react';
import { useMemo, useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { addedFacet } from '../../../components/ui/facets';
import { ActivityCell, StatusDot } from '../../../components/ui/primitives';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { filled, timeAgo } from '../../../lib/format';
import api from '../../../utils/api';
import { AdmissionLocationBar, inBranch, useAdmissionLocation } from '../admissionLocation';
import { WardDrawer } from '../components/WardDrawers';
import WardModal from '../components/WardModal';
import { CardActions, OccupancyCell, RowAction } from '../components/WardUi';
import { deleteShown, showSaved } from '../savedRows';
import type { Ward } from '../types';
import { wardStats } from '../wardStats';

const FACETS: Facet<Ward>[] = [
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    quick: true,
    value: (w) => filled(w.hospital_name) ?? 'Unknown hospital',
  },
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    quick: true,
    value: (w) => w.branch_name,
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (w) => w.status,
    order: ['Active', 'Inactive'],
  },
  addedFacet<Ward>(),
];

const COLUMN_GROUPS = [
  { id: 'ward', label: 'Ward details', description: 'Which ward it is.' },
  { id: 'location', label: 'Location', description: 'Hospital and branch.' },
  { id: 'beds', label: 'Rooms, beds & status', description: 'Size, occupancy and recent changes.' },
];

const lastActivity = (w: Ward) =>
  w.updated_at && w.updated_at !== w.created_at
    ? { label: 'Ward updated', when: timeAgo(w.updated_at) }
    : { label: 'Ward added', when: timeAgo(w.created_at) };

export default function WardsPage() {
  const location = useAdmissionLocation();
  const resource = useResource<Ward>(inBranch('wards', location), 'wards');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [editing, setEditing] = useState<{ ward: Ward | null } | null>(null);
  const [viewing, setViewing] = useState<Ward | null>(null);
  const stats = useMemo(() => wardStats(resource.items), [resource.items]);

  const columns: Column<Ward>[] = [
    {
      id: 'ward_name',
      header: 'Ward',
      group: 'ward',
      hideable: false,
      sort: (w) => w.ward_name.toLowerCase(),
      exportAs: [
        { header: 'Ward Name', value: (w) => w.ward_name },
        { header: 'Ward Code', value: (w) => w.ward_code },
      ],
      cell: (w) => (
        <NetworkNameCell
          name={w.ward_name}
          code={w.ward_code}
          codeLabel="ward code"
          onOpen={() => setViewing(w)}
        />
      ),
    },
    {
      id: 'location',
      header: 'Hospital & branch',
      group: 'location',
      sort: (w) => (w.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (w) => w.hospital_name },
        { header: 'Branch', value: (w) => w.branch_name },
      ],
      cell: (w) => <TwoLineCell main={filled(w.hospital_name) ?? 'Unknown'} sub={w.branch_name} />,
    },
    {
      id: 'rooms',
      header: 'Rooms',
      group: 'beds',
      hideBelow: 'md',
      sort: (w) => w.room_count,
      exportAs: [
        { header: 'Rooms', value: (w) => w.room_count },
        { header: 'Capacity', value: (w) => w.capacity },
      ],
      cell: (w) => (
        <TwoLineCell
          main={`${w.room_count} room${w.room_count === 1 ? '' : 's'}`}
          sub={`Capacity ${w.capacity} beds`}
        />
      ),
    },
    {
      id: 'beds',
      header: 'Beds',
      group: 'beds',
      sort: (w) => (w.bed_count ? w.occupied_beds / w.bed_count : -1),
      exportAs: [
        { header: 'Total Beds', value: (w) => w.bed_count },
        { header: 'Available Beds', value: (w) => w.available_beds },
        { header: 'Occupied Beds', value: (w) => w.occupied_beds },
      ],
      cell: (w) => (
        <OccupancyCell
          total={w.bed_count}
          occupied={w.occupied_beds}
          available={w.available_beds}
        />
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'beds',
      sort: (w) => w.status,
      exportValue: (w) => w.status,
      cell: (w) => <StatusDot active={w.status === 'Active'} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'beds',
      hideBelow: 'xl',
      sort: (w) => new Date(w.updated_at || w.created_at).getTime(),
      export: false,
      cell: (w) => <ActivityCell {...lastActivity(w)} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ROOMS"
        prefsKey="WARDS"
        layout="workspace"
        accent="teal"
        columnGroups={location ? COLUMN_GROUPS.filter((g) => g.id !== 'location') : COLUMN_GROUPS}
        summary={
          <>
            <AdmissionLocationBar />
            {resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Ward summary" items={stats} loading={!resource.syncedAt} />
            )}
          </>
        }
        title="Ward Management"
        subtitle="Wards of each branch, with their rooms and beds."
        icon={LayoutGrid}
        noun="ward"
        nounPlural="wards"
        resource={resource}
        searchPlaceholder="Search ward name, code…"
        searchFields={(w) => [w.ward_name, w.ward_code, w.hospital_name, w.branch_name]}
        // The branch is set for the whole Admission module, so no Hospital or Branch filter.
        facets={location ? FACETS.filter((f) => f.id !== 'hospital' && f.id !== 'branch') : FACETS}
        dateOf={(w) => w.created_at}
        dateLabel="Added"
        columns={location ? columns.filter((c) => c.id !== 'location') : columns}
        createLabel="Add Ward"
        onCreate={() => setEditing({ ward: null })}
        onEdit={(ward) => setEditing({ ward })}
        onDelete={(w) => deleteShown(resource, w.id, () => api.delete(`wards/${w.id}`))}
        nameOf={(w) => w.ward_name}
        deleteWarning="A ward with rooms cannot be deleted. Move or delete its rooms, or mark it Inactive."
        view="own"
        rowActions={(w) => (
          <RowAction
            label={`View ${w.ward_name}`}
            title="View"
            icon={Eye}
            onClick={() => setViewing(w)}
          />
        )}
        keepDefaultActions
        onRowClick={setViewing}
        activeId={viewing?.id ?? null}
        minTableWidth={860}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(w, h) => (
          <RecordCard
            key={w.id}
            testId={`ward-card-${w.id}`}
            icon={LayoutGrid}
            name={w.ward_name}
            code={w.ward_code}
            codeLabel="ward code"
            sub={w.branch_name}
            badge={<StatusDot active={w.status === 'Active'} />}
            isActive={viewing?.id === w.id}
            onOpen={() => setViewing(w)}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            details={[
              { label: 'Rooms', value: w.room_count, sub: `Capacity ${w.capacity}` },
              {
                label: 'Beds',
                value: `${w.available_beds} of ${w.bed_count} free`,
                sub: `${w.occupied_beds} occupied`,
              },
              { label: 'Hospital', value: w.hospital_name ?? 'Unknown', sub: w.branch_name },
            ]}
            footer={`${lastActivity(w).label} ${lastActivity(w).when}`}
            actions={
              <CardActions
                name={w.ward_name}
                onView={() => setViewing(w)}
                onEdit={h.isUpdateAllowed ? h.onEdit : undefined}
                onDelete={h.isDeleteAllowed ? h.onDelete : undefined}
              />
            }
          />
        )}
      />

      {viewing && (
        <WardDrawer
          ward={viewing}
          onClose={() => setViewing(null)}
          onEdit={
            canUpdate('ROOMS')
              ? () => {
                  setEditing({ ward: viewing });
                  setViewing(null);
                }
              : undefined
          }
        />
      )}

      {editing && (
        <WardModal
          ward={editing.ward}
          // The page lists every ward of the Admission branch: the form checks codes against it.
          {...(location && resource.syncedAt !== null ? { branchWards: resource.items } : {})}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            void message.success(editing.ward ? 'Ward updated' : 'Ward created');
            setEditing(null);
            // The answer is the list's row: no reload.
            showSaved(resource, saved, location);
          }}
        />
      )}
    </>
  );
}
