import dayjs from 'dayjs';
import { Eye, Pill, Printer } from 'lucide-react';

import { filled, formatExportDate, timeAgo } from '../lib/format';
import type { StockHistoryItem } from '../types/inventory';
import { NetworkNameCell } from './NetworkListParts';
import { RecordAction, RecordCard, TwoLineCell } from './RecordCard';
import type { Column, Facet } from './ui/DataView';
import { addedFacet } from './ui/facets';
import { Badge } from './ui/primitives';

/** Filters, columns and card of the Reduce Medicine list (the stock reduction ledger). */

const TYPES: Record<string, string> = {
  DISPENSE: 'Patient Dispense',
  STOCK_OUT: 'Clinic Issue',
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
};
const typeOf = (m: StockHistoryItem) => TYPES[m.transaction_type] ?? m.transaction_type;

export const DISPENSE_FACETS: Facet<StockHistoryItem>[] = [
  {
    id: 'type',
    label: 'Dispense type',
    allLabel: 'All types',
    quick: true,
    value: typeOf,
    order: Object.values(TYPES),
  },
  {
    id: 'dosageForm',
    label: 'Dosage form',
    allLabel: 'All dosage forms',
    quick: true,
    value: (m) => filled(m.dosage_form) ?? 'Tablet',
  },
  {
    id: 'performer',
    label: 'Dispensed by',
    allLabel: 'All staff',
    value: (m) => performerOf(m),
  },
  { ...addedFacet<StockHistoryItem>(), label: 'Month' },
];

export const DISPENSE_COLUMN_GROUPS = [
  {
    id: 'dispense',
    label: 'Dispense details',
    description: 'What was given, to whom and how much.',
  },
  { id: 'record', label: 'Record', description: 'Reason, staff member and date.' },
];

/** The ledger has no patient field: the name is written into the reason or the notes. */
export function getPatientName(m: StockHistoryItem): string {
  const inReason = /\(([^)]+)\)/.exec(m.reason ?? '')?.[1];
  if (inReason) return inReason;
  if (m.notes?.includes('Patient:')) {
    return filled(m.notes.split('Patient:')[1]?.split('|')[0]) ?? 'Clinical / OP';
  }
  return 'Clinical / OP Recipient';
}

export const medicineName = (m: StockHistoryItem) => filled(m.medicine_name) ?? 'Prescribed Medicine';

const formulation = (m: StockHistoryItem) =>
  [[m.strength, m.strength_unit].filter(Boolean).join(' '), filled(m.dosage_form) ?? 'Tablet']
    .filter(Boolean)
    .join(' · ');

const performerOf = (m: StockHistoryItem) => filled(m.performer_name) ?? 'Staff User';

const reasonOf = (m: StockHistoryItem) => filled(m.reason) ?? 'Dispensed to Patient';

/** Reference number and notes; the note that only repeats the patient is left out. */
const referenceOf = (m: StockHistoryItem) =>
  [
    m.reference_number && `#${m.reference_number}`,
    !m.notes?.startsWith('Patient:') && filled(m.notes),
  ]
    .filter(Boolean)
    .join(' · ');

const stockShift = (m: StockHistoryItem) => `${m.quantity_before} → ${m.quantity_after}`;

const QuantityBadge = ({ item: m }: { item: StockHistoryItem }) => (
  <Badge tone={m.quantity_change < 0 ? 'red' : 'green'}>
    {m.quantity_change > 0 && '+'}
    {m.quantity_change} units
  </Badge>
);

export const dispenseColumns = (
  openSlip: (m: StockHistoryItem) => void,
): Column<StockHistoryItem>[] => [
  {
    id: 'medicine',
    header: 'Medicine',
    group: 'dispense',
    hideable: false,
    sort: (m) => medicineName(m).toLowerCase(),
    exportAs: [
      { header: 'Medicine', value: medicineName },
      { header: 'Strength', value: (m) => [m.strength, m.strength_unit].filter(Boolean).join(' ') },
      { header: 'Dosage Form', value: (m) => m.dosage_form },
      { header: 'Generic Name', value: (m) => m.generic_name },
    ],
    cell: (m) => (
      <NetworkNameCell name={medicineName(m)} sub={formulation(m)} onOpen={() => openSlip(m)} />
    ),
  },
  {
    id: 'recipient',
    header: 'Recipient',
    group: 'dispense',
    sort: (m) => getPatientName(m).toLowerCase(),
    exportAs: [
      { header: 'Recipient', value: getPatientName },
      { header: 'Dispense Type', value: typeOf },
    ],
    cell: (m) => (
      <TwoLineCell main={getPatientName(m)} sub={typeOf(m)} className="max-w-40 2xl:max-w-48" />
    ),
  },
  {
    id: 'quantity',
    header: 'Units reduced',
    group: 'dispense',
    sort: (m) => m.quantity_change,
    exportAs: [
      { header: 'Units', value: (m) => m.quantity_change },
      { header: 'Stock Before', value: (m) => m.quantity_before },
      { header: 'Stock After', value: (m) => m.quantity_after },
    ],
    cell: (m) => (
      <div>
        <QuantityBadge item={m} />
        <div className="ui-cell-sub tabular-nums">Stock {stockShift(m)}</div>
      </div>
    ),
  },
  {
    id: 'reason',
    header: 'Reason & reference',
    group: 'record',
    hideBelow: 'xl',
    sort: (m) => reasonOf(m).toLowerCase(),
    exportAs: [
      { header: 'Reason', value: (m) => m.reason },
      { header: 'Reference Number', value: (m) => m.reference_number },
      { header: 'Notes', value: (m) => m.notes },
    ],
    cell: (m) => (
      <TwoLineCell
        main={reasonOf(m)}
        sub={referenceOf(m) || 'No reference'}
        className="max-w-44 2xl:max-w-60"
      />
    ),
  },
  {
    id: 'performer',
    header: 'Dispensed by',
    group: 'record',
    hideBelow: 'xl',
    sort: (m) => performerOf(m).toLowerCase(),
    exportAs: [
      { header: 'Dispensed By', value: performerOf },
      { header: 'Staff Email', value: (m) => m.performer_email },
    ],
    cell: (m) => (
      <TwoLineCell
        main={performerOf(m)}
        sub={m.performer_email}
        className="max-w-40 2xl:max-w-48"
      />
    ),
  },
  {
    id: 'date',
    header: 'Date & time',
    group: 'record',
    sort: (m) => new Date(m.created_at).getTime(),
    exportValue: (m) => formatExportDate(m.created_at, true),
    cell: (m) => (
      <TwoLineCell
        main={dayjs(m.created_at).format('DD MMM YYYY, hh:mm A')}
        sub={timeAgo(m.created_at)}
      />
    ),
  },
];

export function SlipButton({ item, onOpen }: { item: StockHistoryItem; onOpen: () => void }) {
  return (
    <RecordAction
      icon={Printer}
      text="Slip"
      label={`View slip for ${medicineName(item)}`}
      onClick={onOpen}
    />
  );
}

export function DispenseCard({
  item: m,
  isActive,
  onOpen,
  onView,
}: {
  item: StockHistoryItem;
  isActive: boolean;
  onOpen: () => void;
  /** Opens the record's view drawer, as the View button of its row does. */
  onView?: (() => void) | undefined;
}) {
  return (
    <RecordCard
      testId={`reduce-medicine-card-${m.id}`}
      icon={Pill}
      name={medicineName(m)}
      sub={formulation(m)}
      badge={<QuantityBadge item={m} />}
      details={[
        { label: 'Recipient', value: getPatientName(m), sub: typeOf(m) },
        { label: 'Stock before → after', value: stockShift(m) },
        { label: 'Reason', value: reasonOf(m), sub: referenceOf(m) || undefined },
        { label: 'Dispensed by', value: performerOf(m) },
      ]}
      footer={dayjs(m.created_at).format('DD MMM YYYY, hh:mm A')}
      actions={
        <>
          <SlipButton item={m} onOpen={onOpen} />
          {onView && (
            <RecordAction icon={Eye} label={`View ${medicineName(m)}`} onClick={onView} />
          )}
        </>
      }
      isActive={isActive}
      onOpen={onOpen}
    />
  );
}
