import { ArrowDownUp, History, IndianRupee, LayoutGrid, Pill } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { usePermission } from '../context/PermissionContext';
import { filled, formatDate, formatRupees, timeAgo, titleCase } from '../lib/format';
import type { MedicineStrength, StockHistoryItem, TransactionType } from '../types/inventory';
import api from '../utils/api';
import { isPercentageDiscount } from '../utils/pricing';
import { CopyableCode } from './ui/CopyableCode';
import { Badge, StatusDot } from './ui/primitives';
import { activeStatus, type ProfileRowData } from './ui/ProfileDrawer';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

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
  const name = filled(variant.medicine_name) ?? 'Medicine';
  const strength = `${variant.strength} ${variant.strength_unit}`.trim();
  const isActive = variant.status === 'ACTIVE';
  const stockLabel = isOutOfStock ? 'Out of stock' : isLowStock ? 'Low stock' : 'In stock';
  const canEdit = isInvUpdatable && Boolean(onEdit);
  const edit = () => onEdit?.(variant);
  const addStock = isInvUpdatable && onStockIn ? () => onStockIn(variant) : null;

  const attention: AttentionItem[] = [];
  if (isOutOfStock || isLowStock) {
    attention.push({
      label: isOutOfStock
        ? 'Out of stock'
        : `Low stock: ${quantity} of ${variant.reorder_level} units left`,
      action: addStock ? { label: 'Add stock', onClick: addStock } : undefined,
    });
  }
  if (cost === null) {
    attention.push({
      label: 'Purchase price not recorded',
      action: canEdit ? { label: 'Add price', onClick: edit } : undefined,
    });
  }
  if (!variant.barcode) {
    attention.push({
      label: 'Barcode not added',
      action: canEdit ? { label: 'Add barcode', onClick: edit } : undefined,
    });
  }

  return (
    <SectionDrawer
      onClose={onClose}
      label="Medicine inventory"
      name={name}
      status={activeStatus(isActive)}
      facts={[
        `${strength} · ${variant.dosage_form}`,
        variant.variant_code && <CopyableCode code={variant.variant_code} label="SKU" />,
        `${quantity} units`,
      ].filter(Boolean)}
      summary={{
        title: name,
        lines: [
          `${strength} · ${variant.dosage_form}`,
          `${stockLabel} · ${isActive ? 'Active' : 'Inactive'}`,
        ],
      }}
      attention={attention}
      actions={
        <>
          {canEdit && (
            <button type="button" className="sd-btn is-primary" onClick={edit}>
              Edit Variant
            </button>
          )}
          {stockActions.map((a) => (
            <button
              key={a.label}
              type="button"
              className="sd-btn"
              title={a.title}
              onClick={() => a.run?.(variant)}
            >
              {a.label}
            </button>
          ))}
          {isInvDeletable && onDelete && (
            <button
              type="button"
              className="sd-btn is-danger"
              onClick={() => onDelete(variant)}
              title="Delete this strength variant"
            >
              Delete
            </button>
          )}
        </>
      }
      sections={[
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Stock',
          icon: LayoutGrid,
          rows: [
            {
              label: 'Available stock',
              value: (
                <>
                  <span>{quantity} units</span>
                  <Badge tone={isOutOfStock ? 'red' : isLowStock ? 'amber' : 'green'}>
                    {stockLabel}
                  </Badge>
                </>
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
            { label: 'Stock valuation', value: formatRupees(valuation) },
          ],
        },
        {
          id: 'medicine',
          nav: 'Medicine',
          title: 'Medicine details',
          icon: Pill,
          extra: isPharmViewable && (
            <button
              type="button"
              className="sd-link"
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
          ),
          rows: [
            { label: 'Generic name', value: filled(variant.generic_name) },
            { label: 'Manufacturer', value: filled(variant.manufacturer), empty: 'Not recorded' },
            {
              label: 'Category',
              value: filled(variant.therapeutic_category),
              empty: 'General / Uncategorized',
            },
            ...(filled(variant.notes) ? [{ label: 'Notes', value: variant.notes }] : []),
          ],
        },
        {
          id: 'pricing',
          nav: 'Pricing',
          icon: IndianRupee,
          rows: [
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
          ],
        },
        {
          id: 'movement',
          nav: 'Stock movement',
          title: 'Recent stock movement',
          icon: ArrowDownUp,
          count: historyLoading ? undefined : historyTotal,
          extra: onHistory && (
            <button
              type="button"
              className="sd-link"
              onClick={() => onHistory(variant)}
              title="View full audit movement history"
            >
              Full ledger ({historyTotal}) <span aria-hidden="true">›</span>
            </button>
          ),
          rows: historyLoading ? [] : recentHistory.map(movementRow),
          children:
            historyLoading || recentHistory.length === 0 ? (
              <p className="m-0">
                {historyLoading ? 'Loading stock movement…' : 'No stock movement yet.'}
              </p>
            ) : undefined,
        },
        {
          id: 'record',
          nav: 'Record',
          title: 'Codes & changes',
          icon: History,
          rows: [
            { label: 'Status', value: <StatusDot active={isActive} /> },
            {
              label: 'SKU',
              value: variant.variant_code && (
                <CopyableCode code={variant.variant_code} label="SKU" />
              ),
              empty: 'Not added',
            },
            {
              label: 'Barcode',
              value: variant.barcode && <CopyableCode code={variant.barcode} label="barcode" />,
              empty: 'Not added',
            },
            { label: 'Variant ID', value: <CopyableCode code={variant.id} label="variant ID" /> },
            {
              label: 'Medicine ID',
              value: <CopyableCode code={variant.medicine_id} label="medicine ID" />,
            },
            { label: 'Added on', value: variant.created_at && formatDate(variant.created_at) },
            { label: 'Last activity', value: variant.updated_at && timeAgo(variant.updated_at) },
          ],
        },
      ]}
    />
  );
}

export { MedicineInventoryDrawer };
