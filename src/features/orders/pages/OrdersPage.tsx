import {
  Calendar,
  Eye,
  MapPin,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import React, { useState } from 'react';

import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { addedFacet } from '../../../components/ui/facets';
import { PrimaryAvatarCell } from '../../../components/ui/CommonTable';
import { cx } from '../../../components/ui/primitives';
import { useResource } from '../../../hooks/useResource';
import { titleCase } from '../../../lib/format';
import { OrderDetailsDrawer } from '../components/OrderDetailsDrawer';
import { OrderStatusBadge } from '../components/OrderStatusBadge';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { UpdateOrderStatusModal } from '../components/UpdateOrderStatusModal';
import { usePermission } from '../../../context/PermissionContext';
import type { OrderListItem } from '../types/orders';

function formatCurrency(val: number | string | null | undefined): string {
  if (val === null || val === undefined || isNaN(Number(val))) return '₹0.00';
  return `₹${Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const FACETS: Facet<OrderListItem>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (o) => o.status,
    optionLabel: (v) => titleCase(v.replace('_', ' ')),
    order: ['placed', 'processing', 'packed', 'out_for_delivery', 'dispatched', 'delivered', 'cancelled'],
  },
  {
    id: 'payment',
    label: 'Payment',
    allLabel: 'All payments',
    value: (o) => o.payment_status,
    optionLabel: (v) => titleCase(v),
    order: ['paid', 'pending', 'failed', 'refunded'],
  },
  addedFacet<OrderListItem>(),
];

export const OrdersPage: React.FC = () => {
  const { canUpdate } = usePermission();
  const isOrderUpdatable = canUpdate('ORDERS');
  const resource = useResource<OrderListItem>('orders?limit=250', 'orders');

  // Drawer & Modal State
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [statusModalOrder, setStatusModalOrder] = useState<OrderListItem | null>(null);

  const handleOpenDetails = (id: string) => {
    setSelectedOrderId(id);
    setIsDrawerOpen(true);
  };

  const columns: Column<OrderListItem>[] = [
    {
      id: 'order_number',
      header: 'Order Number',
      sort: (o) => o.order_number,
      cell: (o) => (
        <div style={{ minWidth: 0 }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenDetails(o.id);
            }}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              font: 'inherit',
              fontWeight: 650,
              fontSize: 13,
              color: '#0f172a',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              cursor: 'pointer',
              textAlign: 'left',
            }}
            className="hover:text-blue-600 hover:underline"
          >
            {o.order_number}
          </button>
          <div style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' }}>
            ID: {o.id.slice(0, 8)}…
          </div>
        </div>
      ),
    },
    {
      id: 'patient',
      header: 'Patient',
      sort: (o) => (o.patient?.name || '').toLowerCase(),
      cell: (o) => (
        <PrimaryAvatarCell
          name={o.patient?.name || 'Walk-in Patient'}
          sub={o.patient?.phone || o.patient?.email || <span className="text-slate-400">No contact info</span>}
          avatarSrc={undefined}
          onOpen={() => handleOpenDetails(o.id)}
        />
      ),
    },
    {
      id: 'date',
      header: 'Order Date',
      hideBelow: 'lg',
      sort: (o) => new Date(o.created_at).getTime(),
      cell: (o) => (
        <div>
          <div style={{ fontWeight: 500, fontSize: 12.5, color: '#0f172a', whiteSpace: 'nowrap' }}>
            {new Date(o.created_at).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            {new Date(o.created_at).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      ),
    },
    {
      id: 'items',
      header: 'Items',
      hideBelow: 'xl',
      sort: (o) => o.item_count,
      cell: (o) => (
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: '#334155',
            background: '#f1f5f9',
            border: '1px solid #e2e8f0',
            padding: '2px 8px',
            borderRadius: 6,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 28,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          }}
          title={o.medicines_preview || `${o.item_count ?? 0} items`}
        >
          {o.item_count ?? 0}
        </span>
      ),
    },
    {
      id: 'amount',
      header: 'Total Amount',
      sort: (o) => Number(o.total_amount) || 0,
      cell: (o) => (
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 650, fontSize: 13, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
            {formatCurrency(o.total_amount)}
          </div>
          {Boolean(o.delivery_charge) && (
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>
              incl. ₹{o.delivery_charge} delivery
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'payment_status',
      header: 'Payment Status',
      sort: (o) => o.payment_status,
      cell: (o) => <PaymentStatusBadge status={o.payment_status} />,
    },
    {
      id: 'status',
      header: 'Order Status',
      sort: (o) => o.status,
      cell: (o) => <OrderStatusBadge status={o.status} />,
    },
    {
      id: 'delivery',
      header: 'Delivery',
      hideBelow: 'lg',
      sort: (o) => o.delivery_address || '',
      cell: (o) => (
        <div style={{ minWidth: 0, maxWidth: 180 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 500, color: '#334155' }}>
            <Truck size={12.5} style={{ color: '#64748b', flexShrink: 0 }} />
            <span>Home Delivery</span>
          </div>
          {o.delivery_address && (
            <div
              style={{
                fontSize: 11,
                color: '#94a3b8',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: 1,
              }}
              title={o.delivery_address}
            >
              {o.delivery_address}
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <DataView
        title="Orders"
        subtitle="Manage patient prescription orders, fulfillment statuses, payment confirmations, and delivery dispatches."
        icon={ShoppingBag}
        noun="order"
        nounPlural="orders"
        moduleSlug="ORDERS"
        resource={resource}
        searchPlaceholder="Search order #, patient name, phone..."
        searchFields={(o) => [o.order_number, o.patient?.name, o.patient?.phone, o.medicines_preview, o.delivery_address]}
        facets={FACETS}
        dateOf={(o) => o.created_at}
        dateLabel="Ordered"
        columns={columns}
        nameOf={(o) => o.order_number}
        onRowClick={(o) => handleOpenDetails(o.id)}
        activeId={selectedOrderId}
        minTableWidth={860}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(o) => (
          <div
            key={o.id}
            data-testid={`order-card-${o.id}`}
            onClick={() => handleOpenDetails(o.id)}
            className={cx(
              'bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col gap-2.5 h-full min-w-0 transition-all text-xs cursor-pointer group',
              selectedOrderId === o.id ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300' : 'hover:border-slate-300',
            )}
          >
            {/* Header: Order # + Patient + Status */}
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="min-w-0 flex-1">
                <span className="font-mono text-[11px] font-semibold text-blue-600 block">
                  {o.order_number}
                </span>
                <div className="font-semibold text-slate-900 group-hover:text-blue-600 text-sm leading-snug break-words mt-0.5">
                  {o.patient?.name || 'Patient'}
                </div>
                {o.patient?.phone && (
                  <div className="text-[11px] text-slate-500 mt-0.5">{o.patient.phone}</div>
                )}
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <OrderStatusBadge status={o.status} />
                <PaymentStatusBadge status={o.payment_status} />
              </div>
            </div>

            {/* Medicines Preview & Delivery Address */}
            {(o.medicines_preview || o.delivery_address) && (
              <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-100 space-y-1.5 min-w-0">
                {o.medicines_preview && (
                  <div className="text-[11.5px] text-slate-700 font-medium break-words">
                    {o.medicines_preview}
                  </div>
                )}
                {o.delivery_address && (
                  <div className="flex items-start gap-1.5 text-[11px] text-slate-500 min-w-0">
                    <MapPin size={12} className="text-slate-400 shrink-0 mt-0.5" />
                    <span className="break-words min-w-0 flex-1">{o.delivery_address}</span>
                  </div>
                )}
              </div>
            )}

            {/* Amount & Date */}
            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-1 text-slate-500 text-[11px]">
                <Calendar size={12} className="text-slate-400 shrink-0" />
                <span>{new Date(o.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              </div>
              <span className="font-bold text-slate-900 tabular-nums text-sm">
                {formatCurrency(o.total_amount)}
              </span>
            </div>

            {/* Footer Actions */}
            <div
              className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-end gap-1.5 flex-wrap"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="ui-btn ui-btn-xs inline-flex items-center gap-1"
                onClick={() => handleOpenDetails(o.id)}
                title="View Details"
              >
                <Eye size={12} />
                <span>Details</span>
              </button>
              {o.status !== 'delivered' && o.status !== 'cancelled' && isOrderUpdatable && (
                <button
                  type="button"
                  className="ui-btn ui-btn-primary ui-btn-xs inline-flex items-center gap-1"
                  onClick={() => setStatusModalOrder(o)}
                  title="Update Status"
                >
                  <Truck size={12} />
                  <span>Status</span>
                </button>
              )}
            </div>
          </div>
        )}
        rowActions={(o) => (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}
          >
            <button
              type="button"
              className="ui-btn ui-btn-xs"
              onClick={() => handleOpenDetails(o.id)}
              title="View Details"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Eye size={12} />
              <span>Details</span>
            </button>
            {o.status !== 'delivered' && o.status !== 'cancelled' && isOrderUpdatable && (
              <button
                type="button"
                className="ui-btn ui-btn-primary ui-btn-xs"
                onClick={() => setStatusModalOrder(o)}
                title="Update Status"
              >
                Status
              </button>
            )}
          </div>
        )}
      />

      {/* Order Details Drawer */}
      <OrderDetailsDrawer
        orderId={selectedOrderId}
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setSelectedOrderId(null);
        }}
        onOrderUpdated={() => void resource.refresh()}
      />

      {/* Status Update Modal */}
      {statusModalOrder && (
        <UpdateOrderStatusModal
          isOpen={Boolean(statusModalOrder)}
          onClose={() => setStatusModalOrder(null)}
          orderId={statusModalOrder.id}
          orderNumber={statusModalOrder.order_number}
          currentStatus={statusModalOrder.status}
          onSuccess={() => {
            setStatusModalOrder(null);
            void resource.refresh();
          }}
        />
      )}
    </>
  );
};

export default OrdersPage;
