import { useState } from 'react';
import { useNavigate } from 'react-router';

import { usePermission } from '../context/PermissionContext';
import { filled, formatDate, formatRupees, timeAgo } from '../lib/format';
import type { LinkedMedicineVariant, Medicine } from '../types/pharmacy';
import api from '../utils/api';
import { isPercentageDiscount } from '../utils/pricing';
import { CopyableCode } from './ui/CopyableCode';
import { Badge, StatusDot } from './ui/primitives';
import { ProfileDrawer, type ProfileRowData, ProfileSection } from './ui/ProfileDrawer';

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

  return (
    <ProfileDrawer
      open
      onClose={onClose}
      label="Medicine details"
      profile={{
        name: medicine.medicine_name,
        sub: medicine.medicine_code,
        status: { label: medicine.status, active: isActive },
      }}
      footer={
        <>
          {isPharmUpdatable && (
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={() => {
                void handleToggleStatus();
              }}
              disabled={togglingStatus}
            >
              {togglingStatus ? 'Updating…' : isActive ? 'Deactivate' : 'Activate'}
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
            Close
          </button>
          {isPharmUpdatable && (
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              onClick={() => {
                onClose();
                onEdit(medicine);
              }}
            >
              Edit Medicine
            </button>
          )}
        </>
      }
    >
      <ProfileSection
        title="Medicine details"
        rows={[
          { label: 'Generic name', value: filled(medicine.generic_name) },
          { label: 'Manufacturer', value: filled(medicine.manufacturer) },
          {
            label: 'Category',
            value: filled(medicine.therapeutic_category),
            sub: medicine.sub_category,
          },
          {
            label: 'Dosage form',
            value: filled(medicine.dosage_form),
            sub: medicine.strength && `${medicine.strength} ${medicine.strength_unit ?? ''}`.trim(),
          },
          {
            label: 'Prescription policy',
            mark: 'Rx',
            value: medicine.prescription_required ? (
              <Badge tone="red">Prescription required</Badge>
            ) : (
              <Badge tone="green">Over the counter</Badge>
            ),
          },
        ]}
      />
      <ProfileSection
        title={`Strength variants (${variants.length})`}
        extra={
          <div className="flex items-center gap-4">
            {onAddVariant && isPharmCreatable && (
              <button
                type="button"
                className="profile-row-action"
                onClick={() => onAddVariant(medicine)}
              >
                Add variant
              </button>
            )}
            {isInventoryViewable && (
              <button
                type="button"
                className="profile-row-action"
                title="Open in Medicine Inventory to manage stock and batches"
                onClick={() => {
                  onClose();
                  void navigate(`/inventory?search=${encodeURIComponent(medicine.medicine_name)}`);
                }}
              >
                Inventory <span aria-hidden="true">›</span>
              </button>
            )}
          </div>
        }
        rows={variants.map(variantRow)}
      >
        {variants.length === 0 && (
          <p className="m-0 text-sm text-slate-500">No strength variants added yet.</p>
        )}
      </ProfileSection>
      <ProfileSection
        title="Pricing & codes"
        rows={[
          { label: 'MRP', mark: '₹', value: price(medicine.mrp) },
          { label: 'Discount', value: discount, empty: 'No discount' },
          {
            label: 'Patient price',
            value: price(medicine.final_price) ?? price(medicine.mrp),
          },
          {
            label: 'Barcode',
            value: medicine.barcode && <CopyableCode code={medicine.barcode} label="barcode" />,
            empty: 'Not added',
          },
        ]}
      />
      <ProfileSection
        title="Prescription suggestions"
        rows={[
          { label: 'Frequency', value: filled(medicine.frequency) },
          { label: 'Duration', value: filled(medicine.duration) },
          {
            label: 'Instructions & notes',
            value: filled(medicine.description) && (
              <span className="profile-row-note">{medicine.description}</span>
            ),
          },
        ]}
      />
      <ProfileSection
        title="Status & changes"
        rows={[
          { label: 'Status', value: <StatusDot active={isActive} label={medicine.status} /> },
          { label: 'Added on', value: medicine.created_at && formatDate(medicine.created_at) },
          { label: 'Last activity', value: medicine.updated_at && timeAgo(medicine.updated_at) },
          {
            label: 'Medicine ID',
            mark: 'Id',
            value: <CopyableCode code={medicine.id} label="medicine ID" />,
          },
        ]}
      />
    </ProfileDrawer>
  );
}
