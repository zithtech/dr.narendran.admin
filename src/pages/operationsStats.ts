import {
  Boxes,
  CircleCheck,
  ClipboardList,
  Clock,
  FlaskConical,
  IndianRupee,
  Layers,
  Package,
  PackageMinus,
  PackageX,
  Pill,
  ReceiptText,
  ShoppingBag,
  Stethoscope,
  TriangleAlert,
  Truck,
  UserRound,
} from 'lucide-react';

import type { LabService } from '../components/LabServiceModal';
import type { StatItem } from '../components/ui/StatStrip';
import { filled, formatRupees } from '../lib/format';
import type { ReduceSummaryStats } from '../types/inventory';
import type { Medicine, MedicinePackage } from '../types/pharmacy';
import { distinct, entryStats, percent, plural } from './networkStats';

/** The six figures above each Operations list. They cover every record, whatever is filtered. */

const wholeRupees = (amount: number) => formatRupees(amount, 0);

const average = (values: number[]) =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;

export function pharmacyStats(medicines: Medicine[], now: Date): StatItem[] {
  const total = medicines.length;
  const needsRx = medicines.filter((m) => m.prescription_required).length;
  const variants = medicines.reduce((sum, m) => sum + (m.variants?.length ?? 0), 0);
  return [
    ...entryStats(
      medicines.map((m) => ({ ...m, status: m.status.toUpperCase() })),
      'medicines',
      Pill,
      now,
    ),
    {
      id: 'prescription',
      label: 'Prescription only',
      value: needsRx,
      note: `${total - needsRx} over the counter`,
      icon: ReceiptText,
    },
    {
      id: 'variants',
      label: 'Strength variants',
      value: variants,
      note: plural(
        distinct(medicines.map((m) => m.therapeutic_category)),
        'category',
        'categories',
      ),
      icon: Layers,
    },
    {
      id: 'no-variants',
      label: 'Without variants',
      value: medicines.filter((m) => !m.variants?.length).length,
      note: 'No stock is kept for them',
      icon: ClipboardList,
      tone: 'attention',
    },
  ];
}

export type StockLevel = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

/** null: the figure could not be loaded. */
export interface InventoryCounts {
  /** Every variant, active or not. */
  total: number | null;
  active: number | null;
  inStock: number | null;
  lowStock: number | null;
  outOfStock: number | null;
  value: number | null;
}

/** The stock cards also filter the list: clicking the applied one again shows everything. */
export function inventoryStats(
  counts: InventoryCounts,
  level: StockLevel | '',
  onLevelChange: (level: StockLevel | '') => void,
): StatItem[] {
  const { total, active, value } = counts;
  const share = (n: number | null) =>
    n === null || active === null ? 'Not available' : `${percent(n, active)}% of variants`;
  const filter = (own: StockLevel) => ({
    selected: level === own,
    onSelect: () => onLevelChange(level === own ? '' : own),
  });
  return [
    {
      id: 'active',
      label: 'Active variants',
      value: active,
      note: 'Medicine strengths in use',
      icon: Layers,
    },
    {
      id: 'in-stock',
      label: 'In stock',
      value: counts.inStock,
      note: share(counts.inStock),
      icon: CircleCheck,
      ...filter('IN_STOCK'),
    },
    {
      id: 'low-stock',
      label: 'Low stock',
      value: counts.lowStock,
      note: 'At or below reorder level',
      icon: TriangleAlert,
      tone: 'attention',
      ...filter('LOW_STOCK'),
    },
    {
      id: 'out-of-stock',
      label: 'Out of stock',
      value: counts.outOfStock,
      note: share(counts.outOfStock),
      icon: PackageX,
      tone: 'attention',
      ...filter('OUT_OF_STOCK'),
    },
    {
      id: 'value',
      label: 'Stock value',
      value,
      note: 'Active variants, current stock',
      icon: IndianRupee,
      format: wholeRupees,
    },
    {
      id: 'inactive',
      label: 'Inactive variants',
      value: total === null || active === null ? null : total - active,
      note: 'Not in the stock figures',
      icon: Boxes,
    },
  ];
}

export function reduceStats(s: ReduceSummaryStats | null): StatItem[] {
  const records = (n: number | undefined) =>
    n === undefined ? 'Not available' : plural(n, 'record');
  return [
    {
      id: 'today',
      label: 'Units reduced today',
      value: s?.today_tablets_reduced ?? null,
      note: records(s?.today_transactions_count),
      icon: PackageMinus,
    },
    {
      id: 'total',
      label: 'Units reduced in all',
      value: s?.total_tablets_reduced ?? null,
      note: records(s?.total_transactions_count),
      icon: Pill,
    },
    {
      id: 'records',
      label: 'Dispense records',
      value: s?.total_transactions_count ?? null,
      note: s ? `${s.today_transactions_count} today` : 'Not available',
      icon: ReceiptText,
    },
    {
      id: 'average',
      label: 'Units per record',
      value: s
        ? Math.round((s.total_tablets_reduced / (s.total_transactions_count || 1)) * 10) / 10
        : null,
      note: 'On average',
      icon: Layers,
    },
    {
      id: 'in-stock',
      label: 'Variants in stock',
      value: s?.in_stock_variants ?? null,
      note: 'Can be dispensed now',
      icon: CircleCheck,
    },
    {
      id: 'low-stock',
      label: 'Low stock',
      value: s?.low_stock_variants ?? null,
      note: 'At or below reorder level',
      icon: TriangleAlert,
      tone: 'attention',
    },
  ];
}

/** The medicines of a package; an empty package may come without the list. */
export const medicinesOf = (pkg: Partial<MedicinePackage>): Medicine[] => pkg.medicines ?? [];

export const packageValue = (pkg: MedicinePackage): number =>
  medicinesOf(pkg).reduce((sum, m) => sum + (Number(m.final_price) || Number(m.mrp) || 0), 0);

export function packageStats(packages: MedicinePackage[], now: Date): StatItem[] {
  const total = packages.length;
  const medicines = packages.flatMap(medicinesOf);
  const needsRx = packages.filter((p) =>
    medicinesOf(p).some((m) => m.prescription_required),
  ).length;
  const values = packages.map(packageValue);
  return [
    // Packages have no status, so there is no "Active" figure.
    ...entryStats(
      packages.map((p) => ({ ...p, status: '' })),
      'packages',
      Package,
      now,
    ).filter((s) => s.id !== 'active'),
    {
      id: 'doctors',
      label: 'Doctors',
      value: distinct(packages.map((p) => p.doctor_name)),
      note: `${packages.filter((p) => !p.doctor_name?.trim()).length} clinic-wide packages`,
      icon: UserRound,
    },
    {
      id: 'medicines',
      label: 'Medicines used',
      value: distinct(medicines.map((m) => m.id)),
      note: `${total ? (medicines.length / total).toFixed(1) : 0} per package`,
      icon: Pill,
    },
    {
      id: 'prescription',
      label: 'With prescription drugs',
      value: needsRx,
      note: `${total - needsRx} over the counter only`,
      icon: ReceiptText,
    },
    {
      id: 'value',
      label: 'Average value',
      value: average(values),
      note: `Highest ${wholeRupees(Math.max(0, ...values))}`,
      icon: IndianRupee,
      format: wholeRupees,
    },
  ];
}

/** Response of `GET /orders/summary`, over all orders. */
export interface OrderSummary {
  totalOrders: number;
  totalRevenue: number;
  todayOrders: number;
  statusCounts: Record<
    'placed' | 'processing' | 'packed' | 'out_for_delivery' | 'delivered' | 'cancelled',
    number
  >;
  paymentCounts: Record<'paid' | 'pending' | 'failed' | 'refunded', number>;
}

export function orderStats(s: OrderSummary | null): StatItem[] {
  const status = s?.statusCounts;
  const payment = s?.paymentCounts;
  const note = (text: string) => (s ? text : 'Not available');
  return [
    {
      id: 'total',
      label: 'Total orders',
      value: s?.totalOrders ?? null,
      note: note(`${s?.todayOrders ?? 0} today`),
      icon: ShoppingBag,
    },
    {
      id: 'revenue',
      label: 'Order value',
      value: s?.totalRevenue ?? null,
      note: note('Without cancelled orders'),
      icon: IndianRupee,
      format: wholeRupees,
    },
    {
      id: 'open',
      label: 'To prepare',
      value: status ? status.placed + status.processing + status.packed : null,
      note: note(`${status?.placed ?? 0} just placed`),
      icon: Clock,
      tone: 'attention',
    },
    {
      id: 'delivery',
      label: 'Out for delivery',
      value: status?.out_for_delivery ?? null,
      note: note('On the way'),
      icon: Truck,
    },
    {
      id: 'delivered',
      label: 'Delivered',
      value: status?.delivered ?? null,
      note: note(`${status?.cancelled ?? 0} cancelled`),
      icon: CircleCheck,
    },
    {
      id: 'payment',
      label: 'Payment pending',
      value: payment?.pending ?? null,
      note: note(`${payment?.failed ?? 0} failed`),
      icon: ReceiptText,
      tone: 'attention',
    },
  ];
}

export const serviceCategory = (s: LabService) =>
  filled(s.category) ?? filled(s.service_category) ?? null;

export const servicePrice = (s: LabService) => Number(s.price ?? s.service_price ?? 0) || 0;

export function labServiceStats(services: LabService[], now: Date): StatItem[] {
  const prices = services.map(servicePrice).filter((p) => p > 0);
  return [
    ...entryStats(services, 'services', FlaskConical, now),
    {
      id: 'categories',
      label: 'Categories',
      value: distinct(services.map(serviceCategory)),
      note: plural(distinct(services.map((s) => s.sample_type)), 'sample type'),
      icon: Stethoscope,
    },
    {
      id: 'price',
      label: 'Average price',
      value: average(prices),
      note: `Highest ${wholeRupees(Math.max(0, ...prices))}`,
      icon: IndianRupee,
      format: wholeRupees,
    },
    {
      id: 'missing',
      label: 'Missing details',
      value: services.filter((s) => servicePrice(s) <= 0 || !serviceCategory(s)).length,
      note: 'No price or category',
      icon: ClipboardList,
      tone: 'attention',
    },
  ];
}
