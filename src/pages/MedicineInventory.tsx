import { App } from 'antd';
import {
  Boxes,
  Download,
  Eye,
  History,
  PackageMinus,
  PackagePlus,
  Pencil,
  Scale,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import MedicineInventoryDrawer from '../components/MedicineInventoryDrawer';
import MedicineStrengthModal from '../components/MedicineStrengthModal';
import { ChangeCell, lastChangeOf, NetworkNameCell } from '../components/NetworkListParts';
import PharmacyImportModal from '../components/PharmacyImportModal';
import { RecordAction, RecordCard, TwoLineCell } from '../components/RecordCard';
import StockAdjustModal from '../components/StockAdjustModal';
import StockHistoryModal from '../components/StockHistoryModal';
import StockInModal from '../components/StockInModal';
import StockOutModal from '../components/StockOutModal';
import { CopyableCode } from '../components/ui/CopyableCode';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { headerButtonClass } from '../components/ui/PageHeader';
import { Badge, StatusDot } from '../components/ui/primitives';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { useCountedServerResource } from '../hooks/useCountedServerResource';
import { saveWithView } from '../hooks/usePagedResource';
import type { FacetCounts, ServerListQuery, ServerPage } from '../hooks/useServerResource';
import { filled, formatExportDate, formatRupees, timeAgo } from '../lib/format';
import type { InventorySummary, MedicineStrength } from '../types/inventory';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { downloadSampleTemplate } from '../utils/excelTemplate';
import { isPercentageDiscount } from '../utils/pricing';
import { type InventoryCounts, inventoryStats, type StockLevel } from './operationsStats';

const DOSAGE_FORMS = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Suspension',
  'Injection',
  'Ointment',
  'Cream',
  'Gel',
  'Drops',
  'Inhaler',
  'Spray',
  'Powder',
];

const STOCK_LEVELS: Record<StockLevel, string> = {
  IN_STOCK: 'In stock',
  LOW_STOCK: 'Low stock',
  OUT_OF_STOCK: 'Out of stock',
};

const FACETS: Facet<MedicineStrength>[] = [
  {
    id: 'dosage_form',
    label: 'Dosage form',
    allLabel: 'All dosage forms',
    quick: true,
    value: (v) => v.dosage_form,
    order: DOSAGE_FORMS,
  },
  {
    // Variants no longer in use stay out of the list until they are asked for.
    id: 'status',
    label: 'Status',
    allLabel: 'Active only',
    quick: true,
    value: (v) => v.status,
    optionLabel: (v) => (v === 'INACTIVE' ? 'Inactive only' : 'All statuses'),
    order: ['INACTIVE', 'ALL'],
  },
];

const COLUMN_GROUPS = [
  { id: 'details', label: 'Medicine details', description: 'The variant and how it is packed.' },
  { id: 'stock', label: 'Stock & price', description: 'Balance, price, status and changes.' },
];

interface VariantListResponse {
  items?: MedicineStrength[];
  total?: number;
}

/** The `GET /medicine-strengths` parameters of a page of the table. */
function variantParams(q: ServerListQuery): Record<string, string | number> {
  return {
    page: q.page,
    limit: q.perPage,
    status: q.filters.status ?? 'ACTIVE',
    ...(q.search ? { search: q.search } : {}),
    ...(q.filters.dosage_form ? { dosage_form: q.filters.dosage_form } : {}),
    ...(q.tab ? { stock_status: q.tab } : {}),
  };
}

/** One page of variants from `GET /medicine-strengths`, filtered by the API. */
async function fetchVariantPage(q: ServerListQuery): Promise<ServerPage<MedicineStrength>> {
  const { data } = await api.get<VariantListResponse>('medicine-strengths', {
    params: variantParams(q),
  });
  return { items: data.items ?? [], total: data.total ?? 0, overall: data.total ?? 0 };
}

/** The cards' figures from the summary and the number of all variants. */
function countsOf(summary: InventorySummary | undefined, all: number | undefined): InventoryCounts {
  return {
    total: all ?? null,
    active: summary?.total_active_variants ?? null,
    inStock: summary?.in_stock_count ?? null,
    lowStock: summary?.low_stock_count ?? null,
    outOfStock: summary?.out_of_stock_count ?? null,
    value: summary?.total_valuation ?? null,
  };
}

/** The figures of the stats cards; a request that fails leaves its figures unknown. */
async function fetchInventoryCounts(): Promise<InventoryCounts> {
  const summary = await api.get<{ data?: InventorySummary }>('inventory/summary').then(
    (res) => res.data.data,
    () => undefined,
  );
  // The summary counts every variant too; an older server does not, so it is asked for.
  const all =
    summary?.total_variants ??
    (await api
      .get<VariantListResponse>('medicine-strengths', { params: { status: 'ALL', limit: 1 } })
      .then(
        (res) => res.data.total,
        () => undefined,
      ));
  return countsOf(summary, all);
}

/** The API has no numbers per dosage form, so those filter options come without one. */
const facetCountsOf = ({ total, active }: InventoryCounts): FacetCounts => ({
  dosage_form: Object.fromEntries(DOSAGE_FORMS.map((form) => [form, null])),
  status: { INACTIVE: total === null || active === null ? null : total - active, ALL: total },
});

const strengthOf = (v: MedicineStrength) => `${v.strength} ${v.strength_unit}`.trim();

const nameOf = (v: MedicineStrength) => v.medicine_name ?? 'Medicine';

const packOf = (v: MedicineStrength) =>
  v.tablets_per_strip ? `${v.tablets_per_strip} per strip` : 'No strip pack';

/** "12 strips + 4 loose", or undefined for variants that are not packed in strips. */
const stripsOf = (v: MedicineStrength) =>
  v.tablets_per_strip
    ? `${v.strip_count} full strips${v.loose_tablets ? ` + ${v.loose_tablets} loose` : ''}`
    : undefined;

const levelOf = (v: MedicineStrength): StockLevel =>
  v.available_quantity === 0
    ? 'OUT_OF_STOCK'
    : v.available_quantity <= v.reorder_level
      ? 'LOW_STOCK'
      : 'IN_STOCK';

const discountOf = (v: MedicineStrength) => {
  if (!v.discount_type || !(Number(v.discount_value) > 0)) return undefined;
  return isPercentageDiscount(v.discount_type)
    ? `${v.discount_value}% off`
    : `${formatRupees(v.discount_value)} off`;
};

const priceNote = (v: MedicineStrength) => {
  const mrp = v.mrp !== null && Number(v.mrp) !== Number(v.final_price);
  return [mrp && `MRP ${formatRupees(v.mrp)}`, discountOf(v)].filter(Boolean).join(' · ');
};

const priceOf = (v: MedicineStrength) =>
  v.final_price === null ? 'Not set' : formatRupees(v.final_price);

function LevelBadge({ variant: v }: { variant: MedicineStrength }) {
  const level = levelOf(v);
  const tone = { IN_STOCK: 'green', LOW_STOCK: 'amber', OUT_OF_STOCK: 'red' } as const;
  return (
    <span title={level === 'LOW_STOCK' ? `Reorder level: ${v.reorder_level}` : undefined}>
      <Badge tone={tone[level]}>{STOCK_LEVELS[level]}</Badge>
    </span>
  );
}

const columnsFor = (openDetails: (v: MedicineStrength) => void): Column<MedicineStrength>[] => [
  // The API lists the variants by medicine name and cannot sort them otherwise.
  {
    id: 'medicine',
    header: 'Medicine',
    group: 'details',
    hideable: false,
    exportAs: [
      { header: 'Medicine', value: nameOf },
      { header: 'Strength', value: strengthOf },
      { header: 'Dosage Form', value: (v) => v.dosage_form },
    ],
    cell: (v) => (
      <NetworkNameCell
        name={nameOf(v)}
        sub={`${strengthOf(v)} · ${v.dosage_form}`}
        onOpen={() => openDetails(v)}
      />
    ),
  },
  {
    id: 'generic',
    header: 'Generic & manufacturer',
    group: 'details',
    hideBelow: '2xl',
    exportAs: [
      { header: 'Generic Name', value: (v) => v.generic_name },
      { header: 'Manufacturer', value: (v) => v.manufacturer },
    ],
    cell: (v) => (
      <TwoLineCell
        main={v.generic_name}
        empty="No generic name"
        sub={filled(v.manufacturer) ?? 'No manufacturer'}
        className="max-w-44"
      />
    ),
  },
  {
    id: 'pack',
    header: 'SKU & pack',
    group: 'details',
    hideBelow: 'xl',
    exportAs: [
      { header: 'SKU', value: (v) => v.variant_code },
      { header: 'Tablets per Strip', value: (v) => v.tablets_per_strip },
    ],
    cell: (v) => (
      <div className="max-w-44 min-w-24">
        {v.variant_code ? (
          <CopyableCode
            code={v.variant_code}
            label="SKU"
            className="flex! h-4"
            codeClassName="font-mono text-[11px] font-semibold text-[#1447e6]"
          />
        ) : (
          <span className="ui-muted">No SKU</span>
        )}
        <div className="ui-cell-sub">{packOf(v)}</div>
      </div>
    ),
  },
  {
    id: 'stock',
    header: 'Available stock',
    group: 'stock',
    exportAs: [
      { header: 'Available Units', value: (v) => v.available_quantity },
      { header: 'Stock Level', value: (v) => STOCK_LEVELS[levelOf(v)] },
      { header: 'Reorder Level', value: (v) => v.reorder_level },
    ],
    cell: (v) => (
      <div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="font-semibold text-slate-900 tabular-nums">
            {v.available_quantity} units
          </span>
          <LevelBadge variant={v} />
        </div>
        {stripsOf(v) && <div className="ui-cell-sub">{stripsOf(v)}</div>}
      </div>
    ),
  },
  {
    id: 'price',
    header: 'Price',
    group: 'stock',
    exportAs: [
      { header: 'MRP', value: (v) => v.mrp },
      {
        header: 'Discount Type',
        value: (v) =>
          v.discount_type && (isPercentageDiscount(v.discount_type) ? 'Percentage' : 'Flat'),
      },
      { header: 'Discount Value', value: (v) => v.discount_value },
      { header: 'Final Price', value: (v) => v.final_price },
    ],
    cell: (v) => <TwoLineCell main={priceOf(v)} sub={priceNote(v)} />,
  },
  {
    id: 'status',
    header: 'Status',
    group: 'stock',
    hideBelow: 'lg',
    exportValue: (v) => (v.status === 'ACTIVE' ? 'Active' : 'Inactive'),
    cell: (v) => <StatusDot active={v.status === 'ACTIVE'} />,
  },
  {
    id: 'activity',
    header: 'Last activity',
    group: 'stock',
    hideBelow: '2xl',
    exportValue: (v) => formatExportDate(lastChangeOf(v), true),
    cell: (v) => <ChangeCell record={v} noun="Variant" />,
  },
];

/** A form opened on this page; `variant` is null when adding a new one. */
interface OpenForm {
  kind: 'variant' | 'stock-in' | 'stock-out' | 'adjust' | 'history' | 'import';
  variant: MedicineStrength | null;
}

export default function MedicineInventory() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isInvCreatable = canCreate('INVENTORY');
  const isInvUpdatable = canUpdate('INVENTORY');
  const isInvDeletable = canDelete('INVENTORY');
  // The medicine drawer on the Pharmacy page links here with ?search=<medicine>.
  const linkedSearch = searchParams.get('search') ?? '';

  const { resource, counts, showCounts } = useCountedServerResource(
    fetchVariantPage,
    'medicine inventory',
    fetchInventoryCounts,
    facetCountsOf,
  );
  const [stockLevel, setStockLevel] = useState<StockLevel | ''>('');
  const [form, setForm] = useState<OpenForm | null>(null);
  const [viewing, setViewing] = useState<MedicineStrength | null>(null);
  // The open drawer follows the list, so it shows the balance after a stock change.
  const viewingVariant = viewing && (resource.items.find((v) => v.id === viewing.id) ?? viewing);


  const openForm = (kind: OpenForm['kind'], variant: MedicineStrength | null = null) =>
    setForm({ kind, variant });
  const formProps = (kind: OpenForm['kind']) => ({
    isOpen: form?.kind === kind,
    onClose: () => setForm(null),
    variant: form?.variant ?? null,
  });
  // An edit answers with the row and the cards' figures, so the table shows it without
  // loading the page and the figures again.
  const saveUpdate = async (id: string, body: object) => {
    const response = await saveWithView(
      resource,
      id,
      (view) =>
        api.put<{ list?: { row?: unknown; counts?: { summary?: InventorySummary; all?: number } } }>(
          `medicine-strengths/${id}`,
          body,
          view ? { params: { ...view, view: 'true' } } : undefined,
        ),
      variantParams,
    );
    const figures = response.data.list?.row !== undefined ? response.data.list.counts : undefined;
    if (figures) showCounts(countsOf(figures.summary, figures.all));
    return response;
  };

  const saved = (text: string) => () => {
    void message.success(text);
    void resource.refresh();
  };

  const handleDeleteVariant = (v: MedicineStrength) => {
    if (!isInvDeletable) return;
    modal.confirm({
      title: 'Delete strength variant?',
      content: `${nameOf(v)} ${strengthOf(v)} will be removed from inventory. This cannot be undone.`,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          await api.delete(`medicine-strengths/${v.id}`);
          void message.success('Strength variant deleted');
          setViewing((cur) => (cur?.id === v.id ? null : cur));
          void resource.refresh();
        } catch (err: unknown) {
          void message.error(getErrorMessage(err, 'Failed to delete strength variant'));
        }
      },
    });
  };

  const actions = (v: MedicineStrength) => {
    const name = `${nameOf(v)} ${strengthOf(v)}`;
    return (
      <>
        {isInvUpdatable && (
          <>
            <RecordAction
              icon={PackagePlus}
              text="In"
              label={`Stock in: ${name}`}
              iconClassName="text-emerald-600"
              onClick={() => openForm('stock-in', v)}
            />
            <RecordAction
              icon={PackageMinus}
              text="Out"
              label={`Stock out: ${name}`}
              iconClassName="text-rose-600"
              onClick={() => openForm('stock-out', v)}
            />
            <RecordAction
              icon={Scale}
              label={`Adjust stock count of ${name}`}
              onClick={() => openForm('adjust', v)}
            />
          </>
        )}
        <RecordAction
          icon={Eye}
          label={`View ${nameOf(v)} details`}
          onClick={() => setViewing(v)}
        />
        <RecordAction
          icon={History}
          label={`Stock history of ${name}`}
          onClick={() => openForm('history', v)}
        />
        {isInvUpdatable && (
          <RecordAction
            icon={Pencil}
            label={`Edit ${name}`}
            onClick={() => openForm('variant', v)}
          />
        )}
        {isInvDeletable && (
          <RecordAction
            icon={Trash2}
            label={`Delete ${name}`}
            iconClassName="text-rose-600"
            onClick={() => handleDeleteVariant(v)}
          />
        )}
      </>
    );
  };

  return (
    <>
      <DataView<MedicineStrength>
        // A link with another search starts the list afresh.
        key={linkedSearch}
        initialSearch={linkedSearch}
        moduleSlug="INVENTORY"
        layout="workspace"
        accent="teal"
        // Nothing to count when the list itself failed to load; the table shows the error.
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Inventory summary"
              items={inventoryStats(
                counts ?? {
                  total: null,
                  active: null,
                  inStock: null,
                  lowStock: null,
                  outOfStock: null,
                  value: null,
                },
                stockLevel,
                setStockLevel,
              )}
              loading={!counts}
            />
          )
        }
        columnGroups={COLUMN_GROUPS}
        title="Medicine Inventory"
        subtitle="Single pharmacy: manage strength variants, packaging, physical stock balances, dispensing, and movement history."
        icon={Boxes}
        noun="variant"
        nounPlural="variants"
        resource={resource}
        searchPlaceholder="Search medicine, SKU, barcode…"
        searchFields={(v) => [v.medicine_name]}
        facets={FACETS}
        // The stock level is also set by the cards above, so it lives outside the facets.
        activeTab={stockLevel}
        onTabChange={() => setStockLevel('')}
        scope={stockLevel}
        toolbarExtra={
          <div className="w-32 shrink-0 max-md:hidden 2xl:w-40">
            <SearchableSelect
              size="sm"
              variant="default"
              aria-label="Stock level"
              searchable={false}
              value={stockLevel}
              onChange={(value) => setStockLevel(value as StockLevel | '')}
              placeholder="All stock levels"
              options={[
                { value: '', label: 'All stock levels' },
                ...Object.entries(STOCK_LEVELS).map(([value, label]) => ({ value, label })),
              ]}
            />
          </div>
        }
        columns={columnsFor(setViewing)}
        nameOf={nameOf}
        createLabel="Add Strength Variant"
        onCreate={() => openForm('variant')}
        canCreate={isInvCreatable}
        view="own"
        onRowClick={setViewing}
        activeId={viewing?.id ?? null}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(v) => (
          <RecordCard
            key={v.id}
            testId={`inventory-card-${v.id}`}
            icon={Boxes}
            name={nameOf(v)}
            sub={`${strengthOf(v)} · ${v.dosage_form}`}
            badge={
              <>
                <StatusDot active={v.status === 'ACTIVE'} />
                <LevelBadge variant={v} />
              </>
            }
            details={[
              { label: 'Available', value: `${v.available_quantity} units`, sub: stripsOf(v) },
              { label: 'Price', value: priceOf(v), sub: priceNote(v) || undefined },
              { label: 'SKU', value: filled(v.variant_code) ?? 'Not added', sub: packOf(v) },
              {
                label: 'Generic name',
                value: filled(v.generic_name) ?? 'Not added',
                sub: filled(v.manufacturer),
              },
            ]}
            footer={`${lastChangeOf(v) === v.created_at ? 'Added' : 'Updated'} ${timeAgo(lastChangeOf(v))}`}
            actions={actions(v)}
            isActive={viewing?.id === v.id}
            onOpen={() => setViewing(v)}
          />
        )}
        rowActions={(v) => <div className="flex items-center justify-end gap-1">{actions(v)}</div>}
        extraActions={
          <>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={() => {
                void navigate('/reduce-medicine');
              }}
              title="Reduce Medicine & Dispense Tablets"
              aria-label="Reduce Medicine"
            >
              <PackageMinus size={13} className="text-slate-500" aria-hidden="true" />
              <span className="hidden xl:inline">Reduce Medicine</span>
            </button>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={downloadSampleTemplate}
              title="Download multi-variant Excel template"
              aria-label="Download Template"
            >
              <Download size={13} className="text-slate-500" aria-hidden="true" />
              <span className="hidden 2xl:inline">Template</span>
            </button>
            {isInvCreatable && (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => openForm('import')}
                title="Bulk import medicines and strength variants from Excel"
                aria-label="Import Excel"
              >
                <Upload size={13} className="text-slate-500" aria-hidden="true" />
                <span className="hidden 2xl:inline">Import Excel</span>
              </button>
            )}
          </>
        }
      />

      <MedicineInventoryDrawer
        variant={viewingVariant}
        onClose={() => setViewing(null)}
        onStockIn={(v) => openForm('stock-in', v)}
        onStockOut={(v) => openForm('stock-out', v)}
        onAdjust={(v) => openForm('adjust', v)}
        onHistory={(v) => openForm('history', v)}
        onEdit={(v) => {
          // Closed first, or it would show again behind the form when that closes.
          setViewing(null);
          openForm('variant', v);
        }}
        onDelete={handleDeleteVariant}
      />

      <MedicineStrengthModal
        {...formProps('variant')}
        saveUpdate={saveUpdate}
        onSave={() => {
          if (form?.variant) {
            // Already on screen (saveUpdate).
            void message.success('Strength variant updated successfully.');
          } else {
            saved('New strength variant added to catalog.')();
          }
        }}
      />
      <StockInModal
        {...formProps('stock-in')}
        onSuccess={saved('Stock-in transaction completed and audit ledger updated.')}
      />
      <StockOutModal
        {...formProps('stock-out')}
        onSuccess={saved('Stock-out operation completed and logged.')}
      />
      <StockAdjustModal
        {...formProps('adjust')}
        onSuccess={saved('Physical audit adjustment confirmed and ledger updated.')}
      />
      <StockHistoryModal {...formProps('history')} />
      <PharmacyImportModal
        isOpen={form?.kind === 'import'}
        onClose={() => setForm(null)}
        onSuccess={() => {
          void resource.refresh();
        }}
      />
    </>
  );
}
