import { Eye, MapPin, ShoppingBag, Truck } from 'lucide-react';
import React, { useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { PatientContactCell } from '../../../components/PatientListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { addedFacet } from '../../../components/ui/facets';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { useSummary } from '../../../hooks/useSummary';
import {
  filled,
  formatDate,
  formatExportDate,
  formatRupees,
  timeAgo,
  titleCase,
} from '../../../lib/format';
import { orderStats, type OrderSummary } from '../../../pages/operationsStats';
import { OrderDetailsDrawer } from '../components/OrderDetailsDrawer';
import { OrderStatusBadge } from '../components/OrderStatusBadge';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { UpdateOrderStatusModal } from '../components/UpdateOrderStatusModal';
import type { OrderListItem } from '../types/orders';

const FACETS: Facet<OrderListItem>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (o) => o.status,
    optionLabel: titleCase,
    order: [
      'placed',
      'processing',
      'packed',
      'shipped',
      'out_for_delivery',
      'dispatched',
      'delivered',
      'delivery_failed',
      'cancelled',
    ],
  },
  {
    id: 'payment',
    label: 'Payment',
    allLabel: 'All payments',
    quick: true,
    value: (o) => o.payment_status,
    optionLabel: titleCase,
    order: ['paid', 'pending', 'failed', 'refunded'],
  },
  { ...addedFacet<OrderListItem>(), label: 'Ordered' },
];

const COLUMN_GROUPS = [
  { id: 'order', label: 'Order details', description: 'Who ordered what, and the amount.' },
  { id: 'progress', label: 'Progress', description: 'Payment, status and delivery.' },
];

const patientName = (o: OrderListItem) => filled(o.patient?.name) ?? 'Walk-in Patient';

const itemCount = (o: OrderListItem) => `${o.item_count} ${o.item_count === 1 ? 'item' : 'items'}`;

const deliveryCharge = (o: OrderListItem) =>
  Number(o.delivery_charge) > 0 ? `Incl. ${formatRupees(o.delivery_charge)} delivery` : undefined;

const isOpen = (o: OrderListItem) => o.status !== 'delivered' && o.status !== 'cancelled';

const columnsFor = (openDetails: (id: string) => void): Column<OrderListItem>[] => [
  {
    id: 'order_number',
    header: 'Order',
    group: 'order',
    hideable: false,
    sort: (o) => o.order_number,
    exportAs: [
      { header: 'Order Number', value: (o) => o.order_number },
      { header: 'Patient', value: patientName },
    ],
    cell: (o) => (
      <NetworkNameCell
        name={patientName(o)}
        code={o.order_number}
        codeLabel="order number"
        onOpen={() => openDetails(o.id)}
      />
    ),
  },
  {
    id: 'contact',
    header: 'Contact',
    group: 'order',
    hideBelow: 'xl',
    sort: (o) => [o.patient?.phone, o.patient?.email].find(Boolean) ?? '',
    exportAs: [
      { header: 'Phone Number', value: (o) => o.patient?.phone },
      { header: 'Email', value: (o) => o.patient?.email },
    ],
    cell: (o) => <PatientContactCell phone={o.patient?.phone} email={o.patient?.email} />,
  },
  {
    id: 'items',
    header: 'Items',
    group: 'order',
    sort: (o) => o.item_count,
    exportAs: [
      { header: 'Items', value: (o) => o.item_count },
      { header: 'Medicines', value: (o) => o.medicines_preview },
    ],
    cell: (o) => (
      <TwoLineCell
        main={itemCount(o)}
        sub={o.medicines_preview}
        className="max-w-36 2xl:max-w-48"
      />
    ),
  },
  {
    id: 'amount',
    header: 'Total amount',
    group: 'order',
    sort: (o) => Number(o.total_amount) || 0,
    exportAs: [
      { header: 'Total Amount', value: (o) => Number(o.total_amount) || 0 },
      { header: 'Delivery Charge', value: (o) => Number(o.delivery_charge) || 0 },
    ],
    cell: (o) => <TwoLineCell main={formatRupees(o.total_amount)} sub={deliveryCharge(o)} />,
  },
  {
    id: 'payment_status',
    header: 'Payment',
    group: 'progress',
    sort: (o) => o.payment_status,
    exportValue: (o) => titleCase(o.payment_status),
    cell: (o) => <PaymentStatusBadge status={o.payment_status} />,
  },
  {
    id: 'status',
    header: 'Order status',
    group: 'progress',
    sort: (o) => o.status,
    exportValue: (o) => titleCase(o.status),
    cell: (o) => <OrderStatusBadge status={o.status} />,
  },
  {
    id: 'delivery',
    header: 'Delivery address',
    group: 'progress',
    hideBelow: '2xl',
    sort: (o) => o.delivery_address,
    exportValue: (o) => o.delivery_address,
    cell: (o) => <TwoLineCell main={o.delivery_address} empty="No address" />,
  },
  {
    id: 'date',
    header: 'Ordered on',
    group: 'progress',
    hideBelow: 'xl',
    sort: (o) => new Date(o.created_at).getTime(),
    exportValue: (o) => formatExportDate(o.created_at, true),
    cell: (o) => (
      <div title={new Date(o.created_at).toLocaleString()}>
        <TwoLineCell main={formatDate(o.created_at)} sub={timeAgo(o.created_at)} />
      </div>
    ),
  },
];

export const OrdersPage: React.FC = () => {
  const { canUpdate } = usePermission();
  const isOrderUpdatable = canUpdate('ORDERS');
  const resource = useResource<OrderListItem>('orders?limit=250', 'orders');
  const summary = useSummary<OrderSummary>('orders/summary', resource.syncedAt);

  // Drawer & Modal State
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [statusModalOrder, setStatusModalOrder] = useState<OrderListItem | null>(null);

  const handleOpenDetails = (id: string) => {
    setSelectedOrderId(id);
    setIsDrawerOpen(true);
  };

  const actions = (o: OrderListItem) => (
    <>
      <RecordAction
        icon={Eye}
        label={`View order ${o.order_number}`}
        onClick={() => handleOpenDetails(o.id)}
      />
      {isOpen(o) && isOrderUpdatable && (
        <RecordAction
          icon={Truck}
          text="Status"
          label={`Update status of order ${o.order_number}`}
          onClick={() => setStatusModalOrder(o)}
        />
      )}
    </>
  );

  return (
    <>
      <DataView
        layout="workspace"
        accent="teal"
        // Nothing to count when the list itself failed to load; the table shows the error.
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Order summary"
              items={orderStats(summary.data)}
              loading={!summary.settled}
            />
          )
        }
        columnGroups={COLUMN_GROUPS}
        title="Orders"
        subtitle="Manage patient prescription orders, fulfillment statuses, payment confirmations, and delivery dispatches."
        icon={ShoppingBag}
        noun="order"
        nounPlural="orders"
        moduleSlug="ORDERS"
        resource={resource}
        searchPlaceholder="Search order #, patient, phone…"
        searchFields={(o) => [
          o.order_number,
          o.patient?.name,
          o.patient?.phone,
          o.medicines_preview,
          o.delivery_address,
        ]}
        facets={FACETS}
        dateOf={(o) => o.created_at}
        dateLabel="Ordered"
        columns={columnsFor(handleOpenDetails)}
        nameOf={(o) => o.order_number}
        view="own"
        onRowClick={(o) => handleOpenDetails(o.id)}
        activeId={selectedOrderId}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(o) => (
          <RecordCard
            key={o.id}
            testId={`order-card-${o.id}`}
            icon={ShoppingBag}
            name={patientName(o)}
            code={o.order_number}
            codeLabel="order number"
            badge={
              <>
                <OrderStatusBadge status={o.status} />
                <PaymentStatusBadge status={o.payment_status} />
              </>
            }
            details={[
              { label: 'Items', value: itemCount(o), sub: o.medicines_preview },
              { label: 'Total', value: formatRupees(o.total_amount), sub: deliveryCharge(o) },
              { label: 'Phone', value: filled(o.patient?.phone) ?? 'Not added' },
              { label: 'Ordered on', value: formatDate(o.created_at) },
            ]}
            footer={`Ordered ${timeAgo(o.created_at)}`}
            actions={actions(o)}
            isActive={selectedOrderId === o.id}
            onOpen={() => handleOpenDetails(o.id)}
          >
            <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
              <MapPin size={11} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="line-clamp-2 min-w-0 wrap-anywhere" title={o.delivery_address}>
                {o.delivery_address || 'No address'}
              </span>
            </div>
          </RecordCard>
        )}
        rowActions={(o) => <div className="flex items-center justify-end gap-1">{actions(o)}</div>}
      />

      {/* Order Details Drawer */}
      <OrderDetailsDrawer
        orderId={selectedOrderId}
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setSelectedOrderId(null);
        }}
        onOrderUpdated={() => {
          void resource.refresh();
        }}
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
