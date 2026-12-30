import { ClipboardList, History, IndianRupee, Layers, LayoutGrid } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { usePermission } from '../context/PermissionContext';
import { filled, formatDate, formatRupees, timeAgo } from '../lib/format';
import type { LinkedMedicineVariant, Medicine } from '../types/pharmacy';
import api from '../utils/api';
import { isPercentageDiscount } from '../utils/pricing';
import { CopyableCode } from './ui/CopyableCode';
import { Badge, cx, StatusDot } from './ui/primitives';
import type { ProfileRowData } from './ui/ProfileDrawer';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

const price = (value: number | null | undefined) =>
  value === null || value === undefined ? null : formatRupees(value);

/** One strength: what is in stock and what it costs. */
function variantRow(v: LinkedMedicineVariant): ProfileRowData {
  const perStrip = v.tablets_per_strip ?? 0;
  const selling = v.final_price ?? v.mrp ?? 0;
  return {
    label: v.dosage_form,
    value: (
      <span className="inline-flex flex-wrap items-center gap-2">
        {v.strength} {v.strength_unit}
        {v.status !== 'ACTIVE' && <Badge>Inactive</Badge>}
        {v.available_quantity <= 0 && <Badge tone="red">Out of stock</Badge>}
      </span>
    ),
    sub: (
      <>
        {v.available_quantity} units
        {perStrip > 1 && ` (${Math.floor(v.available_quantity / perStrip)} strips of ${perStrip})`}
        {' · '}
        {formatRupees(selling)}
        {Number(v.mrp ?? 0) > Number(selling) && (
          <>
            {' '}
            <s>{formatRupees(v.mrp)}</s>
          </>
        )}
        {v.variant_code && <div>SKU {v.variant_code}</div>}
      </>
    ),
  };
}

interface MedicineDrawerProps {
  medicine: Medicine | null;
  onClose: () => void;
  onEdit: (medicine: Medicine) => void;
  onAddVariant?: (medicine: Medicine) => void;
  onStatusChange?: () => void;
  /** Sends the status change instead of a plain PUT, e.g. so a list can show it without reloading. */
  saveUpdate?: ((id: string, body: object) => Promise<unknown>) | undefined;
}

export default function MedicineDrawer({
  medicine,
  onClose,
  onEdit,
  onAddVariant,
  onStatusChange,
  saveUpdate,
}: MedicineDrawerProps) {
  const navigate = useNavigate();
  const { canCreate, canUpdate, canView } = usePermission();
  const isPharmCreatable = canCreate('PHARMACY');
  const isPharmUpdatable = canUpdate('PHARMACY');
  const isInventoryViewable = canView('INVENTORY');
  const [togglingStatus, setTogglingStatus] = useState(false);

  if (!medicine) return null;

  const isActive = medicine.status === 'Active';

  const handleToggleStatus = async () => {
    if (!isPharmUpdatable) return;
    setTogglingStatus(true);
    try {
      const nextStatus = isActive ? 'Inactive' : 'Active';
      const body = { status: nextStatus };
      await (saveUpdate
        ? saveUpdate(medicine.id, body)
        : api.put(`medicines/${medicine.id}`, body));
      onStatusChange?.();
      onClose();
    } catch {
      // Handled globally
    } finally {
      setTogglingStatus(false);
    }
  };

  const discount =
    medicine.discount_type && medicine.discount_value
      ? isPercentageDiscount(medicine.discount_type)
        ? `${medicine.discount_value}% off`
        : `${formatRupees(medicine.discount_value)} off`
      : null;
  const variants = medicine.variants ?? [];

  const outOfStock = variants.filter((v) => v.available_quantity <= 0).length;
  const strength =
    medicine.strength && `${medicine.strength} ${medicine.strength_unit ?? ''}`.trim();
  const openInventory = () => {
    onClose();
    void navigate(`/inventory?search=${encodeURIComponent(medicine.medicine_name)}`);
  };
  const edit = () => {
    onClose();
    onEdit(medicine);
  };
  const canAddVariant = Boolean(onAddVariant) && isPharmCreatable;

  const attention: AttentionItem[] = [];
  if (variants.length === 0) {
    attention.push({
      label: 'No strength variants',
      action: canAddVariant
        ? { label: 'Add a variant', onClick: () => onAddVariant?.(medicine) }
        : undefined,
    });
  }
  if (outOfStock > 0) {
    attention.push({
      label: `${outOfStock} ${outOfStock === 1 ? 'variant' : 'variants'} out of stock`,
      action: isInventoryViewable ? { label: 'Restock', onClick: openInventory } : undefined,
    });
  }
  if (!medicine.barcode) {
    attention.push({
      label: 'Barcode not added',
      action: isPharmUpdatable ? { label: 'Add barcode', onClick: edit } : undefined,
    });
  }

  return (
    <SectionDrawer
      onClose={onClose}
      label="Medicine"
      name={medicine.medicine_name}
      status={{ label: medicine.status, active: isActive }}
      facts={[
        medicine.medicine_code && (
          <CopyableCode code={medicine.medicine_code} label="medicine code" />
        ),
        filled(medicine.therapeutic_category),
        `${variants.length} ${variants.length === 1 ? 'variant' : 'variants'}`,
      ].filter(Boolean)}
      summary={{
        title: medicine.medicine_name,
        lines: [
          [medicine.medicine_code, medicine.status].filter(Boolean).join(' · '),
          [medicine.dosage_form, strength].filter(Boolean).join(' · '),
        ].filter(Boolean),
      }}
      attention={attention}
      actions={
        <>
          {isPharmUpdatable && (
            <button type="button" className="sd-btn is-primary" onClick={edit}>
              Edit Medicine
            </button>
          )}
          {canAddVariant && (
            <button type="button" className="sd-btn" onClick={() => onAddVariant?.(medicine)}>
              Add variant
            </button>
          )}
          {isInventoryViewable && (
            <button
              type="button"
              className="sd-btn"
              title="Open in Medicine Inventory to manage stock and batches"
              onClick={openInventory}
            >
              Inventory
            </button>
          )}
          {isPharmUpdatable && (
            <button
              type="button"
              className={cx('sd-btn', isActive && 'is-danger')}
              onClick={() => {
                void handleToggleStatus();
              }}
              disabled={togglingStatus}
            >
              {togglingStatus ? 'Updating…' : isActive ? 'Deactivate' : 'Activate'}
            </button>
          )}
        </>
      }
      sections={[
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Medicine details',
          icon: LayoutGrid,
          rows: [
            { label: 'Generic name', value: filled(medicine.generic_name) },
            { label: 'Manufacturer', value: filled(medicine.manufacturer) },
            {
              label: 'Category',
              value: filled(medicine.therapeutic_category),
              sub: medicine.sub_category,
            },
            { label: 'Dosage form', value: filled(medicine.dosage_form), sub: strength },
            {
              label: 'Prescription policy',
              value: medicine.prescription_required ? (
                <Badge tone="red">Prescription required</Badge>
              ) : (
                <Badge tone="green">Over the counter</Badge>
              ),
            },
          ],
        },
        {
          id: 'variants',
          nav: 'Variants',
          title: `Strength variants (${variants.length})`,
          icon: Layers,
          count: variants.length,
          rows: variants.map(variantRow),
          children:
            variants.length === 0 ? (
              <p className="m-0">No strength variants added yet.</p>
            ) : undefined,
        },
        {
          id: 'pricing',
          nav: 'Pricing',
          title: 'Pricing & codes',
          icon: IndianRupee,
          rows: [
            { label: 'MRP', value: price(medicine.mrp) },
            { label: 'Discount', value: discount, empty: 'No discount' },
            { label: 'Patient price', value: price(medicine.final_price) ?? price(medicine.mrp) },
            {
              label: 'Barcode',
              value: medicine.barcode && <CopyableCode code={medicine.barcode} label="barcode" />,
              empty: 'Not added',
            },
          ],
        },
        {
          id: 'prescribing',
          nav: 'Prescribing',
          title: 'Prescription suggestions',
          icon: ClipboardList,
          rows: [
            { label: 'Frequency', value: filled(medicine.frequency) },
            { label: 'Duration', value: filled(medicine.duration) },
            { label: 'Instructions & notes', value: filled(medicine.description) },
          ],
        },
        {
          id: 'record',
          nav: 'Record',
          title: 'Status & changes',
          icon: History,
          rows: [
            { label: 'Status', value: <StatusDot active={isActive} label={medicine.status} /> },
            { label: 'Added on', value: medicine.created_at && formatDate(medicine.created_at) },
            {
              label: 'Last activity',
              value: medicine.updated_at && timeAgo(medicine.updated_at),
            },
            {
              label: 'Medicine ID',
              value: <CopyableCode code={medicine.id} label="medicine ID" />,
            },
          ],
        },
      ]}
    />
  );
}
