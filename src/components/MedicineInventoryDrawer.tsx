import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { usePermission } from '../context/PermissionContext';
import { filled, formatDate, formatRupees, timeAgo, titleCase } from '../lib/format';
import type { MedicineStrength, StockHistoryItem, TransactionType } from '../types/inventory';
import api from '../utils/api';
import { isPercentageDiscount } from '../utils/pricing';
import { CopyableCode } from './ui/CopyableCode';
import { Badge, StatusDot } from './ui/primitives';
import {
  activeStatus,
  ProfileDrawer,
  type ProfileRowData,
  ProfileSection,
} from './ui/ProfileDrawer';

const TRANSACTION_TONES: Partial<Record<TransactionType, 'green' | 'amber' | 'red' | 'blue'>> = {
  STOCK_IN: 'green',
  OPENING_STOCK: 'green',
  RETURN: 'green',
  STOCK_OUT: 'amber',
  DISPENSE: 'amber',
  DAMAGED: 'red',
  EXPIRED: 'red',
  ADJUSTMENT: 'blue',
};

function movementRow(item: StockHistoryItem): ProfileRowData {
  const type = titleCase(item.transaction_type.replace(/_/g, ' '));
  return {
    label: filled(item.reason) ?? filled(item.reference_number) ?? 'Stock movement',
    mark: item.quantity_change > 0 ? '+' : item.quantity_change < 0 ? '−' : '=',
    value: (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span>
          {item.quantity_change > 0 ? `+${item.quantity_change}` : item.quantity_change} units
        </span>
        <Badge tone={TRANSACTION_TONES[item.transaction_type] ?? 'neutral'}>{type}</Badge>
      </span>
    ),
    sub: `Balance ${item.quantity_before} → ${item.quantity_after} · ${timeAgo(item.created_at)}${
      item.performer_name ? ` · by ${item.performer_name}` : ''
    }`,
  };
}

interface MedicineInventoryDrawerProps {
  variant: MedicineStrength | null;
  onClose: () => void;
  onStockIn?: (variant: MedicineStrength) => void;
  onStockOut?: (variant: MedicineStrength) => void;
  onAdjust?: (variant: MedicineStrength) => void;
  onHistory?: (variant: MedicineStrength) => void;
  onEdit?: (variant: MedicineStrength) => void;
  onDelete?: (variant: MedicineStrength) => void;
}

export default function MedicineInventoryDrawer({
  variant,
  onClose,
  onStockIn,
  onStockOut,
  onAdjust,
  onHistory,
  onEdit,
  onDelete,
}: MedicineInventoryDrawerProps) {
  const navigate = useNavigate();
  const { canUpdate, canDelete, canView } = usePermission();
  const isInvUpdatable = canUpdate('INVENTORY');
  const isInvDeletable = canDelete('INVENTORY');
  const isPharmViewable = canView('PHARMACY');

  // Recent stock transactions ledger preview
  const [recentHistory, setRecentHistory] = useState<StockHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyTotal, setHistoryTotal] = useState(0);

  useEffect(() => {
    if (!variant?.id) {
      setRecentHistory([]);
      setHistoryTotal(0);
      return;
    }

    let isMounted = true;
    const fetchRecentHistory = async () => {
      setHistoryLoading(true);
      try {
        const res = await api.get<{
          items: StockHistoryItem[];
          total: number;
        }>(`inventory/${variant.id}/history`, {
          params: { page: 1, limit: 5 },
        });
        if (isMounted) {
          setRecentHistory(res.data.items || []);
          setHistoryTotal(res.data.total || 0);
        }
      } catch {
        if (isMounted) {
          setRecentHistory([]);
          setHistoryTotal(0);
        }
      } finally {
        if (isMounted) {
          setHistoryLoading(false);
        }
      }
    };

    void fetchRecentHistory();

    return () => {
      isMounted = false;
    };
  }, [variant?.id, variant?.available_quantity]);

  if (!variant) return null;

  const perStrip = variant.tablets_per_strip ?? 0;
  const quantity = variant.available_quantity;
  const isOutOfStock = quantity === 0;
  const isLowStock = !isOutOfStock && quantity <= variant.reorder_level;

  const discount =
    variant.discount_type && Number(variant.discount_value ?? 0) > 0
      ? isPercentageDiscount(variant.discount_type)
        ? `${variant.discount_value}% off`
        : `${formatRupees(variant.discount_value)} off`
      : null;

  // Valued at cost, else at what it sells for.
  const valuation =
    quantity * Number(variant.purchase_price ?? variant.final_price ?? variant.mrp ?? 0);
  const cost = variant.purchase_price === null ? null : Number(variant.purchase_price);
  const margin =
    cost === null || variant.final_price === null ? null : Number(variant.final_price) - cost;

  const stockActions = isInvUpdatable
    ? [
        { label: 'Stock In', title: 'Receive fresh batch stock', run: onStockIn },
        { label: 'Stock Out', title: 'Issue / Dispense stock', run: onStockOut },
        { label: 'Adjust', title: 'Reconcile physical stock count', run: onAdjust },
      ].filter((a) => a.run)
    : [];

  return (
    <ProfileDrawer
      open
      onClose={onClose}
      label="Medicine inventory details"
      profile={{
        name: filled(variant.medicine_name) ?? 'Medicine',
        sub: `${variant.strength} ${variant.strength_unit} · ${variant.dosage_form}`,
        status: activeStatus(variant.status === 'ACTIVE'),
      }}
      footer={
        <>
          {isInvDeletable && onDelete && (
            <button
              type="button"
              className="ui-btn ui-btn-danger"
              onClick={() => onDelete(variant)}
              title="Delete this strength variant"
            >
              Delete
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
            Close
          </button>
          {isInvUpdatable && onEdit && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => onEdit(variant)}>
              Edit Variant
            </button>
          )}
        </>
      }
    >
      <ProfileSection
        title="Stock"
        rows={[
          {
            label: 'Available stock',
            value: (
              <span className="inline-flex flex-wrap items-center gap-2">
                <span>{quantity} units</span>
                {isOutOfStock ? (
                  <Badge tone="red">Out of stock</Badge>
                ) : isLowStock ? (
                  <Badge tone="amber">Low stock</Badge>
                ) : (
                  <Badge tone="green">In stock</Badge>
                )}
              </span>
            ),
            sub:
              perStrip > 0 &&
              `${variant.strip_count ?? Math.floor(quantity / perStrip)} full strips + ${
                variant.loose_tablets ?? quantity % perStrip
              } loose`,
          },
          {
            label: 'Packaging',
            value: perStrip > 0 ? `Pack of ${perStrip} units` : 'Single unit item',
          },
          { label: 'Reorder level', value: `${variant.reorder_level} units or fewer` },
          { label: 'Stock valuation', mark: '₹', value: formatRupees(valuation) },
        ]}
      >
        {stockActions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {stockActions.map((a) => (
              <button
                key={a.label}
                type="button"
                className="ui-btn ui-btn-neutral flex-1 justify-center"
                title={a.title}
                onClick={() => a.run?.(variant)}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
      </ProfileSection>
      <ProfileSection
        title="Medicine details"
        extra={
          isPharmViewable && (
            <button
              type="button"
              className="profile-row-action"
              title="Open this medicine in Pharmacy"
              onClick={() => {
                onClose();
                void navigate(
                  `/pharmacy?search=${encodeURIComponent(variant.medicine_name ?? '')}`,
                );
              }}
            >
              Pharmacy <span aria-hidden="true">›</span>
            </button>
          )
        }
        rows={[
          { label: 'Generic name', value: filled(variant.generic_name) },
          { label: 'Manufacturer', value: filled(variant.manufacturer), empty: 'Not recorded' },
          {
            label: 'Category',
            value: filled(variant.therapeutic_category),
            empty: 'General / Uncategorized',
          },
          ...(filled(variant.notes)
            ? [
                {
                  label: 'Notes',
                  value: <span className="profile-row-note">{variant.notes}</span>,
                },
              ]
            : []),
        ]}
      />
      <ProfileSection
        title="Pricing"
        rows={[
          {
            label: 'Selling price',
            value: variant.final_price === null ? null : formatRupees(variant.final_price),
          },
          { label: 'MRP', value: variant.mrp === null ? null : formatRupees(variant.mrp) },
          { label: 'Discount', value: discount, empty: 'No discount' },
          {
            label: 'Purchase price',
            value: cost === null ? null : formatRupees(cost),
            empty: 'Not recorded',
          },
          ...(margin === null
            ? []
            : [
                {
                  label: 'Margin per unit',
                  value: formatRupees(margin),
                  sub: cost ? `${((margin / cost) * 100).toFixed(1)}% of the purchase price` : '',
                },
              ]),
        ]}
      />
      <ProfileSection
        title="Recent stock movement"
        extra={
          onHistory && (
            <button
              type="button"
              className="profile-row-action"
              onClick={() => onHistory(variant)}
              title="View full audit movement history"
            >
              Full ledger ({historyTotal}) <span aria-hidden="true">›</span>
            </button>
          )
        }
        rows={historyLoading ? [] : recentHistory.map(movementRow)}
      >
        {(historyLoading || recentHistory.length === 0) && (
          <p className="m-0 text-sm text-slate-500">
            {historyLoading ? 'Loading stock movement…' : 'No stock movement yet.'}
          </p>
        )}
      </ProfileSection>
      <ProfileSection
        title="Codes & changes"
        rows={[
          { label: 'Status', value: <StatusDot active={variant.status === 'ACTIVE'} /> },
          {
            label: 'SKU',
            value: variant.variant_code && <CopyableCode code={variant.variant_code} label="SKU" />,
            empty: 'Not added',
          },
          {
            label: 'Barcode',
            value: variant.barcode && <CopyableCode code={variant.barcode} label="barcode" />,
            empty: 'Not added',
          },
          {
            label: 'Variant ID',
            mark: 'Id',
            value: <CopyableCode code={variant.id} label="variant ID" />,
          },
          {
            label: 'Medicine ID',
            mark: 'Id',
            value: <CopyableCode code={variant.medicine_id} label="medicine ID" />,
          },
          { label: 'Added on', value: variant.created_at && formatDate(variant.created_at) },
          { label: 'Last activity', value: variant.updated_at && timeAgo(variant.updated_at) },
        ]}
      />
    </ProfileDrawer>
  );
}

export { MedicineInventoryDrawer };
