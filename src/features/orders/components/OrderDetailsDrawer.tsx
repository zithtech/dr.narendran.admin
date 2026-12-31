import {
  AlertCircle,
  Clock,
  CreditCard,
  FileText,
  Loader2,
  Pill,
  ShoppingBag,
  Truck,
  User,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { CopyableCode } from '../../../components/ui/CopyableCode';
import { emailRow, phoneRow } from '../../../components/ui/ProfileDrawer';
import {
  type AttentionItem,
  SectionDrawer,
  type SectionDrawerSection,
} from '../../../components/ui/SectionDrawer';
import { usePermission } from '../../../context/PermissionContext';
import { filled, titleCase } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import { ordersApi } from '../services/ordersApi';
import type { OrderDetails } from '../types/orders';
import { OrderDeliveryManager } from './OrderDeliveryManager';
import { OrderStatusBadge } from './OrderStatusBadge';
import { PaymentStatusBadge } from './PaymentStatusBadge';
import { UpdateOrderStatusModal } from './UpdateOrderStatusModal';

interface OrderDetailsDrawerProps {
  orderId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOrderUpdated?: () => void;
}

function formatCurrency(val: number | string | null | undefined): string {
  if (val === null || val === undefined || isNaN(Number(val))) return '₹0.00';
  return `₹${Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const dateTime = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    : undefined;

/** Sending the order out: its delivery should have a method once it is on its way. */
const SENDING = ['packed', 'shipped', 'out_for_delivery'];

export const OrderDetailsDrawer: React.FC<OrderDetailsDrawerProps> = ({
  orderId,
  isOpen,
  onClose,
  onOrderUpdated,
}) => {
  const { canUpdate } = usePermission();
  const isOrderUpdatable = canUpdate('ORDERS');
  const [order, setOrder] = useState<OrderDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen || !orderId) return undefined;
    let alive = true;
    ordersApi
      .getOrderById(orderId)
      .then((data) => {
        if (!alive) return;
        setOrder(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (alive) setError(getErrorMessage(err, 'Failed to load order details.'));
      });
    return () => {
      alive = false;
    };
  }, [isOpen, orderId, reloadKey]);

  const reload = () => {
    setError(null);
    setReloadKey((k) => k + 1);
  };

  if (!isOpen) return null;

  if (order?.id !== orderId || !order) {
    return (
      <SectionDrawer
        onClose={onClose}
        label="Order"
        name="Order details"
        sections={[
          {
            id: 'order',
            nav: 'Order',
            icon: ShoppingBag,
            children: error ? (
              <div className="flex flex-col items-start gap-2 text-rose-800" role="alert">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertCircle size={16} aria-hidden="true" /> {error}
                </span>
                {orderId && (
                  <button
                    type="button"
                    className="sd-btn is-primary"
                    onClick={() => {
                      reload();
                    }}
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : (
              <p className="m-0 inline-flex items-center gap-2">
                <Loader2 size={15} className="is-spinning" aria-hidden="true" /> Loading full order
                record…
              </p>
            ),
          },
        ]}
      />
    );
  }

  const status = (order.status || '').toLowerCase();
  const payment = (order.payment_status || '').toLowerCase();
  const isTerminalStatus = status === 'delivered' || status === 'cancelled';
  const medicines = order.medicines ?? [];
  const timeline = order.status_timeline ?? [];
  const patient = order.patient;
  const delivery = order.delivery;
  const eta = delivery?.estimated_delivery_time;
  const canChange = !isTerminalStatus && isOrderUpdatable;

  const attention: AttentionItem[] = [];
  if (status === 'cancelled')
    attention.push({ label: `Cancelled: ${order.cancellation_reason ?? 'no reason given'}` });
  if (payment === 'failed')
    attention.push({
      label: `Payment failed${order.payment?.failure_reason ? `: ${order.payment.failure_reason}` : ''}`,
    });
  if (payment === 'pending' && status !== 'cancelled')
    attention.push({ label: 'Payment is pending' });
  if (SENDING.includes(status) && !delivery?.delivery_method)
    attention.push({
      label: 'No delivery method set',
      action: { label: 'Set delivery', section: 'delivery' },
    });
  if (eta && !isTerminalStatus && new Date(eta).getTime() < now)
    attention.push({
      label: 'Delivery is past its estimated time',
      action: { label: 'Update ETA', section: 'delivery' },
    });
  if (!filled(patient?.phone)) attention.push({ label: 'No phone number for the patient' });

  const sections: SectionDrawerSection[] = [
    {
      id: 'overview',
      nav: 'Overview',
      title: 'Order',
      icon: ShoppingBag,
      rows: [
        { label: 'Order number', value: order.order_number },
        { label: 'Status', value: <OrderStatusBadge status={order.status} /> },
        { label: 'Payment', value: <PaymentStatusBadge status={order.payment_status} /> },
        { label: 'Ordered on', value: dateTime(order.created_at) },
        {
          label: 'Items',
          value: `${medicines.length} ${medicines.length === 1 ? 'item' : 'items'}`,
        },
        { label: 'Total', value: formatCurrency(order.pricing?.total_amount ?? 0) },
        ...(status === 'cancelled'
          ? [
              {
                label: 'Cancellation reason',
                value: filled(order.cancellation_reason ?? undefined),
                empty: 'No reason given',
                sub: order.updated_at ? `Cancelled ${dateTime(order.updated_at)}` : undefined,
              },
            ]
          : []),
      ],
    },
    {
      id: 'patient',
      nav: 'Patient',
      title: 'Patient',
      icon: User,
      rows: [
        { label: 'Name', value: patient?.name ?? 'Walk-in / Unregistered' },
        phoneRow(patient?.phone),
        emailRow(patient?.email),
        { label: 'Gender', value: patient?.gender && titleCase(patient.gender) },
        { label: 'Blood group', value: filled(patient?.blood_group ?? undefined) },
      ],
    },
    {
      id: 'delivery',
      nav: 'Delivery',
      title: 'Delivery & fulfilment',
      icon: Truck,
      children: (
        <OrderDeliveryManager
          key={`${order.id}-${order.updated_at ?? ''}`}
          orderId={order.id}
          orderNumber={order.order_number}
          orderStatus={order.status}
          delivery={order.delivery}
          embedded
          onUpdated={() => {
            reload();
            onOrderUpdated?.();
          }}
        />
      ),
    },
    ...(order.prescription
      ? [
          {
            id: 'prescription',
            nav: 'Prescription',
            title: 'Prescription',
            icon: FileText,
            rows: [
              {
                label: 'Prescribed by',
                value: order.prescription.doctor?.name ?? 'Doctor',
                sub: order.prescription.doctor?.specialization ?? undefined,
              },
              { label: 'Date', value: filled(order.prescription.prescription_date) },
              {
                label: 'Document',
                value: order.prescription.prescription_url ? 'Attached' : undefined,
                empty: 'Not attached',
                action: order.prescription.prescription_url
                  ? {
                      label: 'View',
                      href: order.prescription.prescription_url,
                      external: true,
                      name: 'View the prescription',
                    }
                  : undefined,
              },
            ],
          },
        ]
      : []),
    {
      id: 'items',
      nav: 'Items',
      title: `Ordered items (${medicines.length})`,
      icon: Pill,
      count: medicines.length,
      rows: [
        ...medicines.map((m) => ({
          label: [m.name, m.strength].filter(Boolean).join(' · '),
          value: formatCurrency(m.total_price),
          sub: [
            `${m.quantity} × ${formatCurrency(m.unit_price)}`,
            m.dosage_instruction || 'As directed',
            m.duration && `for ${m.duration}`,
          ]
            .filter(Boolean)
            .join(' · '),
        })),
        {
          label: 'Medicines subtotal',
          value: formatCurrency(order.pricing?.medicine_cost || order.pricing?.subtotal),
        },
        ...(order.pricing?.discounts
          ? [{ label: 'Discount', value: `- ${formatCurrency(order.pricing.discounts)}` }]
          : []),
        { label: 'Delivery charges', value: formatCurrency(order.pricing?.delivery_charge) },
        {
          label: 'Grand total',
          value: <strong>{formatCurrency(order.pricing?.total_amount)}</strong>,
        },
      ],
      children:
        medicines.length === 0 ? (
          <p className="m-0">No individual medicine lines recorded.</p>
        ) : undefined,
    },
    {
      id: 'payment',
      nav: 'Payment',
      title: 'Payment',
      icon: CreditCard,
      rows: [
        { label: 'Status', value: <PaymentStatusBadge status={order.payment_status} /> },
        {
          label: 'Method',
          value: order.payment?.payment_method ?? 'Online Payment (Cashfree Gateway)',
        },
        {
          label: 'Transaction ID',
          value: filled(order.payment?.cf_payment_id ?? order.payment?.cf_order_id ?? undefined),
        },
        { label: 'Bank reference', value: filled(order.payment?.bank_reference ?? undefined) },
        { label: 'Paid on', value: dateTime(order.payment?.payment_time) },
        ...(order.payment?.refund_status
          ? [
              {
                label: 'Refund',
                value: titleCase(order.payment.refund_status),
                sub: order.payment.refund_amount
                  ? formatCurrency(order.payment.refund_amount)
                  : undefined,
              },
            ]
          : []),
        ...(order.payment?.failure_reason
          ? [{ label: 'Failure reason', value: order.payment.failure_reason }]
          : []),
      ],
    },
    {
      id: 'history',
      nav: 'History',
      title: 'Status history',
      icon: Clock,
      count: timeline.length,
      rows: timeline.map((entry) => ({
        label: entry.status,
        value: [entry.date && new Date(entry.date).toLocaleDateString('en-IN'), entry.time]
          .filter(Boolean)
          .join(' · '),
        sub:
          [entry.notes, entry.admin_name && `By ${entry.admin_name}`].filter(Boolean).join(' · ') ||
          undefined,
      })),
      children:
        timeline.length === 0 ? <p className="m-0">No status timeline logged.</p> : undefined,
    },
  ];

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Order"
        name={order.order_number}
        status={{
          label: titleCase(order.status.replace(/_/g, ' ')),
          active: status !== 'cancelled',
        }}
        facts={[
          <CopyableCode key="id" code={order.id} label="order ID" />,
          patient?.name ?? 'Walk-in',
          dateTime(order.created_at) ?? '',
        ]}
        actions={
          canChange ? (
            <button
              type="button"
              className="sd-btn is-primary"
              onClick={() => setIsUpdateModalOpen(true)}
            >
              <Truck size={15} aria-hidden="true" />
              Update status
            </button>
          ) : undefined
        }
        summary={{
          title: order.order_number,
          lines: [
            `${formatCurrency(order.pricing?.total_amount ?? 0)} · ${titleCase(order.payment_status)}`,
            patient?.name ?? 'Walk-in / Unregistered',
          ],
        }}
        attention={attention}
        sections={sections}
      />

      <UpdateOrderStatusModal
        isOpen={isUpdateModalOpen}
        onClose={() => setIsUpdateModalOpen(false)}
        orderId={order.id}
        orderNumber={order.order_number}
        currentStatus={order.status}
        onSuccess={() => {
          reload();
          onOrderUpdated?.();
        }}
      />
    </>
  );
};
