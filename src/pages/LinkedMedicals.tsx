import { App } from 'antd';
import { Stethoscope } from 'lucide-react';
import { useMemo, useState } from 'react';

import LinkedMedicalModal, { type LinkedMedical } from '../components/LinkedMedicalModal';
import {
  AddressCell,
  ChangeCell,
  hoursOf,
  lastChangeOf,
  NetworkCard,
  NetworkNameCell,
} from '../components/NetworkListParts';
import { PatientContactCell } from '../components/PatientListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { activeStatus, addressRow } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { deleteWithView, saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { addressLines } from '../lib/address';
import { formatDate, formatExportDate } from '../lib/format';
import api from '../utils/api';
import { medicalStats } from './networkStats';

const FACETS: Facet<LinkedMedical>[] = [
  { ...statusFacet<LinkedMedical>(), quick: true },
  {
    id: 'city',
    label: 'City',
    allLabel: 'All cities',
    quick: true,
    value: (m) => m.city?.trim(),
  },
  addedFacet<LinkedMedical>(),
];

const COLUMN_GROUPS = [
  {
    id: 'details',
    label: 'Medical details',
    description: 'Opening hours, address and how to reach it.',
  },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether it is active, and recent changes.',
  },
];

/** `inClientPortal`: the portal keeps its own layout and colours. */
export default function LinkedMedicals({ inClientPortal = false }: { inClientPortal?: boolean }) {
  const resource = usePagedResource<LinkedMedical>('linked-medicals', 'linked medicals');
  const stats = useMemo(
    () => medicalStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('LINKED_MEDICALS');
  const isUpdatable = canUpdate('LINKED_MEDICALS');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMedical, setEditingMedical] = useState<LinkedMedical | null>(null);

  const openEditor = (m: LinkedMedical | null) => {
    if (m ? !isUpdatable : !isCreatable) return;
    setEditingMedical(m);
    setIsModalOpen(true);
  };

  // The answer brings the page as it is after the delete: no second request.
  const deleteMedical = (m: LinkedMedical) =>
    deleteWithView(resource, (view) =>
      api.delete(`linked-medicals/${m.id}`, view ? { params: view } : undefined),
    );

  const columns: Column<LinkedMedical>[] = [
    {
      id: 'name',
      header: 'Pharmacy / medical',
      group: 'details',
      hideable: false,
      sort: (m) => m.name.toLowerCase(),
      exportAs: [
        { header: 'Medical Name', value: (m) => m.name },
        { header: 'Opening Hours', value: hoursOf },
      ],
      cell: (m, openView) => (
        <NetworkNameCell
          name={m.name}
          sub={hoursOf(m) ?? 'No opening hours'}
          onOpen={openView}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'details',
      sort: (m) => [m.phone, m.email].find(Boolean) ?? '',
      exportAs: [
        { header: 'Phone Number', value: (m) => m.phone },
        { header: 'Email', value: (m) => m.email },
      ],
      cell: (m) => <PatientContactCell phone={m.phone} email={m.email} />,
    },
    {
      id: 'address',
      header: 'Address',
      group: 'details',
      sort: (m) => (m.city ?? '').toLowerCase(),
      exportValue: (m) => addressLines(m).full,
      cell: (m) => <AddressCell place={m} mapLink={m.map_link} />,
      viewAs: (m) => [addressRow(m, m.map_link)],
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (m) => m.status,
      exportValue: (m) => (m.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (m) => <StatusDot active={m.status === 'ACTIVE'} />,
    },
    {
      id: 'added',
      header: 'Added on',
      group: 'record',
      hideBelow: '2xl',
      sort: (m) => new Date(m.created_at).getTime(),
      exportValue: (m) => formatExportDate(m.created_at),
      cell: (m) => formatDate(m.created_at),
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (m) => new Date(lastChangeOf(m)).getTime(),
      exportValue: (m) =>
        `Medical ${lastChangeOf(m) === m.created_at ? 'added' : 'updated'} ${formatExportDate(lastChangeOf(m), true)}`,
      cell: (m) => <ChangeCell record={m} noun="Medical" />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="LINKED_MEDICALS"
        {...(!inClientPortal && {
          layout: 'workspace',
          accent: 'teal',
          viewProfile: (m: LinkedMedical) => ({
            name: m.name,
            sub: [m.city, m.state].filter(Boolean).join(', '),
            status: activeStatus(m.status === 'ACTIVE'),
          }),
          // Nothing to count when the list itself failed to load; the table shows the error.
          summary:
            resource.error && !resource.syncedAt ? null : (
              <StatStrip
                label="Linked medical summary"
                items={stats}
                loading={!resource.syncedAt}
              />
            ),
        })}
        columnGroups={COLUMN_GROUPS}
        title="Linked Medicals"
        subtitle="Manage pharmacies and medical shops connected to the platform."
        icon={Stethoscope}
        noun="medical"
        nounPlural="medicals"
        resource={resource}
        searchPlaceholder="Search name, city, phone…"
        facets={FACETS}
        dateOf={(m) => m.created_at}
        columns={columns}
        minTableWidth={760}
        createLabel="Add Linked Medical"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deleteMedical}
        nameOf={(m) => m.name}
        rowOpensView
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(m, helpers) => (
          <NetworkCard
            key={m.id}
            testId={`medical-card-${m.id}`}
            record={m}
            noun="Linked Medical"
            icon={Stethoscope}
            sub={[m.city, m.state].filter(Boolean).join(', ') || undefined}
            details={[
              { label: 'Opening hours', value: hoursOf(m) ?? 'Not added' },
              { label: 'Added on', value: formatDate(m.created_at) },
            ]}
            phone={m.phone}
            email={m.email}
            mapLink={m.map_link}
            helpers={helpers}
            onOpen={helpers.onView}
          />
        )}
      />

      <LinkedMedicalModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        medical={editingMedical}
        // An edit answers with its row and the list's figures: shown in place, no reload.
        saveUpdate={(id, body) =>
          saveWithView(resource, id, (view) =>
            api.put<LinkedMedical>(`linked-medicals/${id}`, body, view ? { params: view } : undefined),
          )
        }
        onSave={() => {
          setIsModalOpen(false);
          void message.success(
            editingMedical ? 'Linked medical updated' : 'Linked medical created',
          );
          // A new one has to be placed in the list's order: load the page.
          if (!editingMedical) void resource.refresh();
        }}
      />
    </>
  );
}
