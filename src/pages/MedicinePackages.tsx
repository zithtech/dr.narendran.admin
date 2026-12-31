import { Eye, Package, Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { medicinePackagesApi } from '../api/medicinePackagesApi';
import CreateEditPackageModal from '../components/CreateEditPackageModal';
import { ChangeCell, lastChangeOf, NetworkNameCell } from '../components/NetworkListParts';
import { PackageDrawer } from '../components/PackageDrawer';
import { RecordAction, RecordCard, TwoLineCell } from '../components/RecordCard';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet } from '../components/ui/facets';
import { Badge } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { usePagedResource } from '../hooks/usePagedResource';
import { filled, formatExportDate, formatRupees, timeAgo } from '../lib/format';
import type { MedicinePackage } from '../types/pharmacy';
import { medicinesOf, packageStats, packageValue } from './operationsStats';

const CLINIC_WIDE = 'Clinic-wide';
const DELETE_WARNING =
  'The original pharmacy medicines will not be deleted. This cannot be undone.';

/** "Dr. Name", or undefined for a package every doctor can use. */
const doctorOf = (p: MedicinePackage): string | undefined =>
  p.doctor_name?.trim() ? `Dr. ${p.doctor_name.replace(/^\s*Dr\.\s*/i, '').trim()}` : undefined;

const shortId = (p: MedicinePackage) => p.id.slice(0, 8).toUpperCase();

const needsPrescription = (p: MedicinePackage) =>
  medicinesOf(p).some((m) => m.prescription_required);

const countLabel = (p: MedicinePackage) => {
  const count = medicinesOf(p).length;
  return `${count} ${count === 1 ? 'medicine' : 'medicines'}`;
};

/** "Dolo 650 (650 mg), Zyrtec (10 mg)" */
const medicineNames = (p: MedicinePackage) =>
  medicinesOf(p)
    .map((m) => {
      const strength = [m.strength, m.strength && m.strength_unit].filter(Boolean).join(' ');
      return strength ? `${m.medicine_name} (${strength})` : m.medicine_name;
    })
    .join(', ');

const PolicyBadge = ({ pkg }: { pkg: MedicinePackage }) =>
  needsPrescription(pkg) ? <Badge tone="red">Rx</Badge> : <Badge tone="green">OTC</Badge>;

const FACETS: Facet<MedicinePackage>[] = [
  {
    id: 'doctor',
    label: 'Doctors',
    allLabel: 'All doctors',
    quick: true,
    value: (p) => doctorOf(p) ?? CLINIC_WIDE,
  },
  {
    id: 'size',
    label: 'Package size',
    allLabel: 'All sizes',
    quick: true,
    value: (p) => {
      const count = medicinesOf(p).length;
      if (count <= 2) return '1–2 medicines';
      if (count <= 5) return '3–5 medicines';
      return '6+ medicines';
    },
    order: ['1–2 medicines', '3–5 medicines', '6+ medicines'],
  },
  {
    id: 'policy',
    label: 'Policy',
    allLabel: 'Rx and OTC',
    quick: true,
    value: (p) => (needsPrescription(p) ? 'Contains Rx' : 'OTC Only'),
    order: ['Contains Rx', 'OTC Only'],
  },
  addedFacet<MedicinePackage>(),
];

const COLUMN_GROUPS = [
  { id: 'details', label: 'Package details', description: 'What is in it and who it is for.' },
  { id: 'record', label: 'Value & changes', description: 'Price, policy and recent changes.' },
];

export default function MedicinePackages() {
  const resource = usePagedResource<MedicinePackage>('medicines/packages/all', 'medicine packages');
  const stats = useMemo(
    () => packageStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { canCreate, canUpdate, canDelete } = usePermission();

  const isCreatable = canCreate('MEDICINE_PACKAGES');
  const isUpdatable = canUpdate('MEDICINE_PACKAGES');
  const isDeletable = canDelete('MEDICINE_PACKAGES');

  const [viewingId, setViewingId] = useState<string | null>(null);
  const [isCreateEditOpen, setIsCreateEditOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<MedicinePackage | null>(null);

  // Looked up from live list so drawer reflects edits.
  const viewingPackage = useOpenRecord(resource.items, viewingId);

  const openDetails = (pkg: MedicinePackage) => setViewingId(pkg.id);

  const openEditor = (pkg: MedicinePackage | null) => {
    if (pkg ? !isUpdatable : !isCreatable) return;
    setEditingPackage(pkg);
    setIsCreateEditOpen(true);
  };

  const columns: Column<MedicinePackage>[] = [
    {
      id: 'name',
      header: 'Package',
      group: 'details',
      hideable: false,
      sort: (p) => p.name.toLowerCase(),
      exportAs: [
        { header: 'Package', value: (p) => p.name },
        { header: 'Package ID', value: shortId },
      ],
      cell: (p) => (
        <NetworkNameCell
          name={p.name}
          code={shortId(p)}
          codeLabel="package ID"
          onOpen={() => openDetails(p)}
        />
      ),
    },
    {
      id: 'medicines',
      header: 'Included medicines',
      group: 'details',
      sort: (p) => medicinesOf(p).length,
      exportAs: [
        { header: 'Number of Medicines', value: (p) => medicinesOf(p).length },
        { header: 'Included Medicines', value: medicineNames },
      ],
      cell: (p) => (
        <TwoLineCell
          main={countLabel(p)}
          sub={medicineNames(p)}
          className="max-w-44 2xl:max-w-96"
        />
      ),
    },
    {
      id: 'doctor',
      header: 'Doctor',
      group: 'details',
      sort: (p) => (doctorOf(p) ?? '').toLowerCase(),
      exportValue: (p) => doctorOf(p) ?? CLINIC_WIDE,
      cell: (p) =>
        doctorOf(p) ? (
          <span className="font-medium text-slate-900">{doctorOf(p)}</span>
        ) : (
          <Badge tone="neutral">{CLINIC_WIDE}</Badge>
        ),
    },
    {
      id: 'description',
      header: 'Description',
      group: 'details',
      hideBelow: 'xl',
      sort: (p) => (p.description ?? '').toLowerCase(),
      exportValue: (p) => p.description,
      cell: (p) =>
        p.description ? (
          <div className="max-w-36 truncate text-slate-600 2xl:max-w-72" title={p.description}>
            {p.description}
          </div>
        ) : (
          <span className="ui-muted">No description</span>
        ),
    },
    {
      id: 'policy',
      header: 'Policy',
      group: 'record',
      hideBelow: 'lg',
      sort: (p) => (needsPrescription(p) ? 0 : 1),
      exportValue: (p) => (needsPrescription(p) ? 'Contains Rx' : 'OTC only'),
      cell: (p) => <PolicyBadge pkg={p} />,
    },
    {
      id: 'value',
      header: 'Est. value',
      group: 'record',
      sort: packageValue,
      exportValue: packageValue,
      cell: (p) =>
        packageValue(p) > 0 ? (
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatRupees(packageValue(p))}
          </span>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (p) => new Date(lastChangeOf(p)).getTime(),
      exportAs: [
        { header: 'Added on', value: (p) => formatExportDate(p.created_at) },
        { header: 'Last changed', value: (p) => formatExportDate(lastChangeOf(p), true) },
      ],
      cell: (p) => <ChangeCell record={p} noun="Package" />,
    },
  ];

  return (
    <>
      <DataView<MedicinePackage>
        moduleSlug="MEDICINE_PACKAGES"
        layout="workspace"
        accent="teal"
        // Nothing to count when the list itself failed to load; the table shows the error.
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Package summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        columnGroups={COLUMN_GROUPS}
        title="Medicine Packages"
        subtitle="Group pharmacy medicines into reusable packages for fast prescribing and standardized treatment sets."
        icon={Package}
        noun="medicine package"
        nounPlural="medicine packages"
        resource={resource}
        searchPlaceholder="Search package or medicine…"
        facets={FACETS}
        dateOf={(p) => p.created_at}
        columns={columns}
        createLabel="Create Package"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(p) => medicinePackagesApi.delete(p.id)}
        deleteWarning={DELETE_WARNING}
        nameOf={(p) => p.name}
        onRowClick={openDetails}
        activeId={viewingId}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(p, h) => (
          <RecordCard
            key={p.id}
            testId={`package-card-${p.id}`}
            icon={Package}
            name={p.name}
            code={shortId(p)}
            codeLabel="package ID"
            badge={<PolicyBadge pkg={p} />}
            details={[
              { label: 'Medicines', value: countLabel(p), sub: medicineNames(p) || undefined },
              {
                label: 'Est. value',
                value: packageValue(p) > 0 ? formatRupees(packageValue(p)) : 'Not priced',
              },
              { label: 'Doctor', value: doctorOf(p) ?? CLINIC_WIDE },
              { label: 'Description', value: filled(p.description) ?? 'Not added' },
            ]}
            footer={`${lastChangeOf(p) === p.created_at ? 'Added' : 'Updated'} ${timeAgo(lastChangeOf(p))}`}
            actions={
              <>
                <RecordAction icon={Eye} label={`View ${p.name}`} onClick={() => openDetails(p)} />
                {h.isUpdateAllowed && h.onEdit && (
                  <RecordAction icon={Pencil} label={`Edit ${p.name}`} onClick={h.onEdit} />
                )}
                {h.isDeleteAllowed && h.onDelete && (
                  <RecordAction icon={Trash2} label={`Delete ${p.name}`} onClick={h.onDelete} />
                )}
              </>
            }
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            isActive={viewingId === p.id}
            onOpen={() => openDetails(p)}
          />
        )}
      />

      {viewingPackage && (
        <PackageDrawer
          pkg={viewingPackage}
          doctor={doctorOf(viewingPackage)}
          onClose={() => setViewingId(null)}
          // The form opens in place of the details.
          onEdit={
            isUpdatable
              ? () => {
                  setViewingId(null);
                  openEditor(viewingPackage);
                }
              : undefined
          }
          onDelete={
            isDeletable
              ? async () => {
                  await medicinePackagesApi.delete(viewingPackage.id);
                  await resource.refresh();
                }
              : undefined
          }
          deleteWarning={DELETE_WARNING}
        />
      )}

      {/* Create & Edit Package Drawer */}
      <CreateEditPackageModal
        open={isCreateEditOpen}
        editingPackage={editingPackage}
        onClose={() => {
          setIsCreateEditOpen(false);
          setEditingPackage(null);
        }}
        onSuccess={() => {
          void resource.refresh();
        }}
      />
    </>
  );
}
