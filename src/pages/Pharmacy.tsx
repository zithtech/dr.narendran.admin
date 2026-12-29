import { App } from 'antd';
import { Download, Pencil, Pill, Plus, Power, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';

import MedicineDrawer from '../components/MedicineDrawer';
import MedicineModal from '../components/MedicineModal';
import MedicineStrengthModal from '../components/MedicineStrengthModal';
import { ChangeCell, lastChangeOf, NetworkNameCell } from '../components/NetworkListParts';
import PharmacyImportModal from '../components/PharmacyImportModal';
import { RecordAction, RecordCard, TwoLineCell } from '../components/RecordCard';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { headerButtonClass } from '../components/ui/PageHeader';
import { Badge, StatusDot } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { filled, formatExportDate, formatRupees, timeAgo } from '../lib/format';
import { formatDosageStrengthSummary, type Medicine } from '../types/pharmacy';
import api from '../utils/api';
import { downloadSampleTemplate } from '../utils/excelTemplate';
import { pharmacyStats } from './operationsStats';

const FACETS: Facet<Medicine>[] = [
  {
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    quick: true,
    value: (m) => filled(m.therapeutic_category) ?? 'General / Other',
  },
  {
    id: 'prescription',
    label: 'Prescription',
    allLabel: 'Rx and OTC',
    quick: true,
    value: (m) => (m.prescription_required ? 'Rx Required' : 'Over The Counter'),
    order: ['Rx Required', 'Over The Counter'],
  },
  // Medicines store "Active" / "Inactive", not the capitals other records use.
  { ...statusFacet<Medicine>(), quick: true, order: ['Active', 'Inactive'] },
  {
    id: 'dosageForm',
    label: 'Dosage form',
    allLabel: 'All dosage forms',
    value: (m) => filled((m.variants?.[0] ?? m).dosage_form) ?? 'Unspecified',
  },
  addedFacet<Medicine>(),
];

const COLUMN_GROUPS = [
  { id: 'details', label: 'Medicine details', description: 'What the medicine is.' },
  {
    id: 'record',
    label: 'Policy & status',
    description: 'Prescription rule, status and recent changes.',
  },
];

/** "Tablet, Syrup" and "3 variants · 500 mg, 650 mg". */
function formsOf(m: Medicine) {
  const summary = formatDosageStrengthSummary(m.variants, m.dosage_form, m.strength);
  const count = m.variants?.length ?? 0;
  const strengths = summary.flatMap((s) => s.strengths).join(', ');
  const variants = count ? `${count} ${count === 1 ? 'variant' : 'variants'}` : 'No variants';
  return {
    forms: summary.map((s) => s.form).join(', '),
    strengths,
    variants,
    sub: [variants, strengths].filter(Boolean).join(' · '),
  };
}

const PolicyBadge = ({ medicine: m }: { medicine: Medicine }) =>
  m.prescription_required ? <Badge tone="red">Rx</Badge> : <Badge tone="green">OTC</Badge>;

export default function Pharmacy() {
  const resource = usePagedResource<Medicine>('medicines', 'medicines');
  const stats = useMemo(
    () => pharmacyStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();

  const isPharmCreatable = canCreate('PHARMACY');
  const isPharmUpdatable = canUpdate('PHARMACY');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);

  const [variantMedicine, setVariantMedicine] = useState<Medicine | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);

  // Looked up from the live list so changes immediately reflect in the drawer
  const viewingMedicine = useOpenRecord(resource.items, viewingId);

  const openDetails = (medicine: Medicine) => setViewingId(medicine.id);

  const openEditor = (medicine: Medicine | null) => {
    if (medicine ? !isPharmUpdatable : !isPharmCreatable) return;
    // Closed first, or it would show again behind the form when that closes.
    setViewingId(null);
    setEditingMedicine(medicine);
    setIsModalOpen(true);
  };

  // An edit answers with the row and the table's figures (cards, filter counts), so the
  // table shows it without loading the page again.
  const saveUpdate = (id: string, body: object) =>
    saveWithView(resource, id, (view) =>
      api.put<Medicine>(`medicines/${id}`, body, view ? { params: view } : undefined),
    );

  const handleToggleStatus = async (medicine: Medicine) => {
    if (!isPharmUpdatable) return;
    const nextStatus = medicine.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await saveUpdate(medicine.id, { status: nextStatus });
      void message.success(`Medicine "${medicine.medicine_name}" marked as ${nextStatus}.`);
    } catch {
      void message.error('Failed to update medicine status.');
    }
  };

  const addVariant = (m: Medicine) =>
    isPharmCreatable && (
      <RecordAction
        icon={Plus}
        text="Variant"
        label={`Add strength variant for ${m.medicine_name}`}
        onClick={() => setVariantMedicine(m)}
      />
    );
  const editAndToggle = (m: Medicine) =>
    isPharmUpdatable && (
      <>
        <RecordAction
          icon={Pencil}
          label={`Edit ${m.medicine_name}`}
          onClick={() => openEditor(m)}
        />
        <RecordAction
          icon={Power}
          label={`${m.status === 'Active' ? 'Deactivate' : 'Activate'} ${m.medicine_name}`}
          iconClassName={m.status === 'Active' ? 'text-emerald-600' : 'text-slate-400'}
          onClick={() => {
            void handleToggleStatus(m);
          }}
        />
      </>
    );

  const columns: Column<Medicine>[] = [
    {
      id: 'name',
      header: 'Medicine',
      group: 'details',
      hideable: false,
      sort: (m) => m.medicine_name.toLowerCase(),
      exportAs: [
        { header: 'Medicine Name', value: (m) => m.medicine_name },
        { header: 'Medicine Code', value: (m) => m.medicine_code },
      ],
      cell: (m) => (
        <NetworkNameCell
          name={m.medicine_name}
          {...(m.medicine_code
            ? { code: m.medicine_code, codeLabel: 'medicine code' }
            : { sub: 'No code' })}
          onOpen={() => openDetails(m)}
        />
      ),
    },
    {
      id: 'generic',
      header: 'Generic & manufacturer',
      group: 'details',
      hideBelow: 'xl',
      sort: (m) => (m.generic_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Generic Name', value: (m) => m.generic_name },
        { header: 'Manufacturer', value: (m) => m.manufacturer },
      ],
      cell: (m) => (
        <TwoLineCell
          main={m.generic_name}
          empty="No generic name"
          sub={filled(m.manufacturer) ?? 'No manufacturer'}
        />
      ),
    },
    {
      id: 'forms',
      header: 'Forms & strengths',
      group: 'details',
      sort: (m) => m.variants?.length ?? 0,
      exportAs: [
        { header: 'Dosage Forms', value: (m) => formsOf(m).forms },
        { header: 'Strengths', value: (m) => formsOf(m).strengths },
        { header: 'Variants', value: (m) => m.variants?.length ?? 0 },
      ],
      cell: (m) => <TwoLineCell main={formsOf(m).forms} sub={formsOf(m).sub} />,
    },
    {
      id: 'category',
      header: 'Category',
      group: 'details',
      sort: (m) => (m.therapeutic_category ?? '').toLowerCase(),
      exportAs: [
        { header: 'Therapeutic Category', value: (m) => m.therapeutic_category },
        { header: 'Sub Category', value: (m) => m.sub_category },
      ],
      cell: (m) => (
        <TwoLineCell main={m.therapeutic_category} empty="No category" sub={m.sub_category} />
      ),
    },
    {
      id: 'prescription',
      header: 'Policy',
      group: 'record',
      hideBelow: 'lg',
      sort: (m) => (m.prescription_required ? 0 : 1),
      exportValue: (m) => (m.prescription_required ? 'Rx' : 'OTC'),
      cell: (m) => <PolicyBadge medicine={m} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (m) => m.status,
      exportValue: (m) => m.status,
      cell: (m) => <StatusDot active={m.status === 'Active'} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (m) => new Date(lastChangeOf(m)).getTime(),
      exportAs: [
        { header: 'Added on', value: (m) => formatExportDate(m.created_at) },
        { header: 'Last changed', value: (m) => formatExportDate(lastChangeOf(m), true) },
      ],
      cell: (m) => <ChangeCell record={m} noun="Medicine" />,
    },
  ];

  return (
    <>
      <DataView<Medicine>
        moduleSlug="PHARMACY"
        layout="workspace"
        accent="teal"
        // Nothing to count when the list itself failed to load; the table shows the error.
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Pharmacy summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        columnGroups={COLUMN_GROUPS}
        title="Pharmacy Management"
        subtitle="Master medicine repository for clinical prescriptions, inventory catalogs, and patient orders."
        icon={Pill}
        noun="medicine"
        nounPlural="medicines"
        resource={resource}
        searchPlaceholder="Search name, generic, code…"
        facets={FACETS}
        dateOf={(m) => m.created_at}
        columns={columns}
        createLabel="Add Medicine"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onRowClick={openDetails}
        nameOf={(m) => m.medicine_name}
        activeId={viewingId}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(m) => (
          <RecordCard
            key={m.id}
            testId={`medicine-card-${m.id}`}
            icon={Pill}
            name={m.medicine_name}
            code={m.medicine_code}
            codeLabel="medicine code"
            badge={
              <>
                <StatusDot active={m.status === 'Active'} />
                <PolicyBadge medicine={m} />
              </>
            }
            details={[
              {
                label: 'Forms & strengths',
                value: formsOf(m).forms,
                sub: formsOf(m).strengths || 'Standard',
              },
              {
                label: 'Generic name',
                value: filled(m.generic_name) ?? 'Not added',
                sub: m.manufacturer ?? undefined,
              },
              { label: 'Category', value: filled(m.therapeutic_category) ?? 'Not added' },
              {
                label: 'Price',
                value: m.final_price === null ? 'Not set' : formatRupees(m.final_price),
                sub:
                  Number(m.mrp) > Number(m.final_price) ? `MRP ${formatRupees(m.mrp)}` : undefined,
              },
            ]}
            footer={`${lastChangeOf(m) === m.created_at ? 'Added' : 'Updated'} ${timeAgo(lastChangeOf(m))}`}
            actions={
              <>
                {addVariant(m)}
                {editAndToggle(m)}
              </>
            }
            isActive={viewingId === m.id}
            onOpen={() => openDetails(m)}
          />
        )}
        extraActions={
          <>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={downloadSampleTemplate}
              title="Download standard Excel import template"
              aria-label="Download Template"
            >
              <Download size={13} className="text-slate-500" aria-hidden="true" />
              <span className="hidden xl:inline">Template</span>
            </button>
            {isPharmCreatable && (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => setIsImportModalOpen(true)}
                title="Import medicine records from Excel"
                aria-label="Upload Excel"
              >
                <Upload size={13} className="text-slate-500" aria-hidden="true" />
                <span className="hidden xl:inline">Upload Excel</span>
              </button>
            )}
          </>
        }
        rowActions={(m) => (
          <div className="flex items-center justify-end gap-1">
            {addVariant(m)}
            {editAndToggle(m)}
          </div>
        )}
      />

      <MedicineModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        medicine={editingMedicine}
        saveUpdate={saveUpdate}
        onSave={() => {
          void message.success(
            editingMedicine
              ? 'Medicine record updated successfully.'
              : 'New medicine created successfully.',
          );
          // An edit is already on screen (saveUpdate); a new medicine changes the pages.
          if (!editingMedicine) void resource.refresh();
        }}
      />

      <MedicineDrawer
        medicine={viewingMedicine}
        onClose={() => setViewingId(null)}
        onEdit={openEditor}
        onAddVariant={(med) => setVariantMedicine(med)}
        saveUpdate={saveUpdate}
      />

      <MedicineStrengthModal
        isOpen={Boolean(variantMedicine)}
        medicine={variantMedicine}
        onClose={() => setVariantMedicine(null)}
        onSave={() => {
          void message.success('Variant created successfully.');
          setVariantMedicine(null);
          void resource.refresh();
        }}
      />

      <PharmacyImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => {
          void message.success('Medicine catalog refreshed with imported records.');
          void resource.refresh();
        }}
      />
    </>
  );
}
