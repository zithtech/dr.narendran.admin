import { App } from 'antd';
import { BedDouble, BedSingle, CircleCheck, Eye, Wrench } from 'lucide-react';
import { useState } from 'react';

import { type Column, DataView, type Facet, PrimaryCell } from '../../../components/ui/DataView';
import { Badge } from '../../../components/ui/primitives';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import api from '../../../utils/api';
import BedModal from '../components/BedModal';
import { BedDrawer } from '../components/WardDrawers';
import { RowAction, StatCards, WardCard } from '../components/WardUi';
import { type Bed, BED_STATUS_TONE, BED_STATUSES, type BedStatus, roomLabel } from '../types';

const FACETS: Facet<Bed>[] = [
  {
    id: 'room',
    label: 'Room',
    allLabel: 'All rooms',
    // Room numbers repeat across branches, so the branch is part of the choice.
    value: (b) => `${roomLabel(b)} (${b.branch_name})`,
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (b) => b.status,
    order: BED_STATUSES,
  },
];

const StatusBadge = ({ status }: { status: BedStatus }) => (
  <Badge tone={BED_STATUS_TONE[status]}>{status}</Badge>
);

export default function BedsPage() {
  const resource = useResource<Bed>('beds', 'beds');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [editing, setEditing] = useState<{ bed: Bed | null } | null>(null);
  const [viewing, setViewing] = useState<Bed | null>(null);
  const beds = resource.items;
  const count = (status: BedStatus) => beds.filter((b) => b.status === status).length;

  const columns: Column<Bed>[] = [
    {
      id: 'bed_number',
      header: 'Bed',
      sort: (b) => b.bed_number.toLowerCase(),
      exportValue: (b) => b.bed_number,
      cell: (b) => (
        <PrimaryCell
          name={b.bed_number}
          sub={b.bed_type ?? <span className="ui-muted">No type</span>}
          onOpen={() => setViewing(b)}
        />
      ),
    },
    {
      id: 'room_number',
      header: 'Room',
      sort: (b) => b.room_number.toLowerCase(),
      exportValue: roomLabel,
      cell: (b) => (
        <>
          {roomLabel(b)}
          {b.room_status === 'Inactive' && <span className="ui-muted"> (inactive)</span>}
        </>
      ),
    },
    {
      id: 'branch_name',
      header: 'Branch',
      hideBelow: 'md',
      sort: (b) => b.branch_name.toLowerCase(),
      exportValue: (b) => b.branch_name,
      cell: (b) => b.branch_name,
    },
    {
      id: 'status',
      header: 'Status',
      sort: (b) => BED_STATUSES.indexOf(b.status),
      exportValue: (b) => b.status,
      cell: (b) => <StatusBadge status={b.status} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="BEDS"
        title="Bed Management"
        subtitle="Beds in each room and whether they can be used."
        icon={BedDouble}
        noun="bed"
        nounPlural="beds"
        resource={resource}
        stats={
          <StatCards
            ready={resource.syncedAt !== null}
            stats={[
              { label: 'Total Beds', value: beds.length, icon: BedDouble },
              {
                label: 'Available Beds',
                value: count('Available'),
                icon: CircleCheck,
              },
              {
                label: 'Occupied Beds',
                value: count('Occupied'),
                icon: BedSingle,
              },
              {
                label: 'Maintenance Beds',
                value: count('Maintenance'),
                icon: Wrench,
              },
            ]}
          />
        }
        searchPlaceholder="Search bed or room…"
        searchFields={(b) => [b.bed_number, b.room_number, b.room_name, b.branch_name]}
        facets={FACETS}
        columns={columns}
        createLabel="Add Bed"
        onCreate={() => setEditing({ bed: null })}
        onEdit={(bed) => setEditing({ bed })}
        onDelete={(b) => api.delete(`beds/${b.id}`)}
        nameOf={(b) => `bed ${b.bed_number}`}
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
        minTableWidth={640}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(b, h) => (
          <WardCard
            key={b.id}
            name={`Bed ${b.bed_number}`}
            subtitle={`Room ${roomLabel(b)}`}
            icon={BedDouble}
            status={<StatusBadge status={b.status} />}
            details={[
              { label: 'Type', value: b.bed_type },
              { label: 'Hospital', value: b.hospital_name },
              { label: 'Branch', value: b.branch_name },
            ]}
            selected={h.isSel}
            onToggle={h.showCheckCol ? h.toggleRow : undefined}
            onView={() => setViewing(b)}
            onEdit={h.isUpdateAllowed ? h.onEdit : undefined}
            onDelete={h.isDeleteAllowed ? h.onDelete : undefined}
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
