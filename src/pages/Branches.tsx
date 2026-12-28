import { App } from 'antd';
import { GitBranch } from 'lucide-react';
import { useMemo, useState } from 'react';

import BranchModal, { type Branch } from '../components/BranchModal';
import {
  AddressCell,
  ChangeCell,
  lastChangeOf,
  NetworkCard,
  NetworkNameCell,
} from '../components/NetworkListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { activeStatus, addressRow } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { usePagedResource } from '../hooks/usePagedResource';
import { addressLines } from '../lib/address';
import { formatExportDate, tenure } from '../lib/format';
import api from '../utils/api';
import { branchStats } from './networkStats';

const FACETS: Facet<Branch>[] = [
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    quick: true,
    value: (b) => b.hospital_name ?? 'Unknown hospital',
  },
  { ...statusFacet<Branch>(), quick: true },
  {
    id: 'city',
    label: 'City',
    allLabel: 'All cities',
    value: (b) => b.city?.trim(),
  },
  addedFacet<Branch>(),
];

const COLUMN_GROUPS = [
  {
    id: 'details',
    label: 'Branch details',
    description: 'Which hospital it belongs to and how to reach it.',
  },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether it is active, and recent changes.',
  },
];

export default function Branches() {
  const resource = usePagedResource<Branch>('branches', 'branches');
  const stats = useMemo(
    () => branchStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('BRANCHES');
  const isUpdatable = canUpdate('BRANCHES');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  const openEditor = (branch: Branch | null) => {
    if (branch ? !isUpdatable : !isCreatable) return;
    setEditingBranch(branch);
    setIsModalOpen(true);
  };

  const columns: Column<Branch>[] = [
    {
      id: 'name',
      header: 'Branch',
      group: 'details',
      hideable: false,
      sort: (b) => b.name.toLowerCase(),
      exportAs: [
        { header: 'Branch Name', value: (b) => b.name },
        { header: 'Branch Code', value: (b) => b.branch_code },
      ],
      cell: (b, openView) => (
        <NetworkNameCell
          name={b.name}
          code={b.branch_code}
          codeLabel="branch code"
          onOpen={openView}
        />
      ),
    },
    {
      id: 'hospital',
      header: 'Hospital',
      group: 'details',
      sort: (b) => (b.hospital_name ?? '').toLowerCase(),
      exportValue: (b) => b.hospital_name ?? 'Unknown',
      cell: (b) => (
        <div
          className="max-w-56 truncate"
          style={{ fontWeight: 500, color: 'var(--ui-text)' }}
          title={b.hospital_name}
        >
          {b.hospital_name ?? 'Unknown'}
        </div>
      ),
    },
    {
      id: 'phone',
      header: 'Phone',
      group: 'details',
      sort: (b) => b.phone ?? '',
      exportValue: (b) => b.phone,
      cell: (b) => (b.phone?.trim() ? b.phone : <span className="ui-muted">No phone</span>),
    },
    {
      id: 'address',
      header: 'Address',
      group: 'details',
      sort: (b) => (b.city ?? '').toLowerCase(),
      exportValue: (b) => addressLines(b).full,
      cell: (b) => <AddressCell place={b} />,
      viewAs: (b) => [addressRow(b)],
    },
    {
      id: 'tenure',
      header: 'Member for',
      group: 'record',
      hideBelow: '2xl',
      sort: (b) => -new Date(b.created_at).getTime(),
      exportValue: (b) => tenure(b.created_at, 'New branch'),
      cell: (b) => tenure(b.created_at, 'New branch'),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (b) => b.status,
      exportValue: (b) => (b.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (b) => <StatusDot active={b.status === 'ACTIVE'} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (b) => new Date(lastChangeOf(b)).getTime(),
      exportValue: (b) =>
        `Branch ${lastChangeOf(b) === b.created_at ? 'added' : 'updated'} ${formatExportDate(lastChangeOf(b), true)}`,
      cell: (b) => <ChangeCell record={b} noun="Branch" />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="BRANCHES"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Branch summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Branches"
        subtitle="Hospital branches and their locations."
        icon={GitBranch}
        noun="branch"
        nounPlural="branches"
        resource={resource}
        searchPlaceholder="Search branch, code, hospital…"
        facets={FACETS}
        dateOf={(b) => b.created_at}
        columns={columns}
        createLabel="New branch"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(b) => api.delete(`branches/${b.id}`)}
        nameOf={(b) => b.name}
        viewProfile={(b) => ({
          name: b.name,
          sub: b.branch_code,
          status: activeStatus(b.status === 'ACTIVE'),
        })}
        rowOpensView
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(b, helpers) => (
          <NetworkCard
            key={b.id}
            testId={`branch-card-${b.id}`}
            record={b}
            noun="Branch"
            icon={GitBranch}
            code={b.branch_code}
            codeLabel="branch code"
            details={[
              { label: 'Hospital', value: b.hospital_name ?? 'Unknown hospital' },
              { label: 'Member for', value: tenure(b.created_at, 'New branch') },
            ]}
            phone={b.phone}
            helpers={helpers}
            onOpen={helpers.onView}
          />
        )}
      />

      <BranchModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        branch={editingBranch}
        onSave={() => {
          setIsModalOpen(false);
          void message.success(editingBranch ? 'Branch updated' : 'Branch created');
          void resource.refresh();
        }}
      />
    </>
  );
}
