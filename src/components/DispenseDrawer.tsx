import dayjs from 'dayjs';
import { ClipboardList, History, LayoutGrid, Package, User } from 'lucide-react';

import { filled, formatRupees, timeAgo } from '../lib/format';
import type { StockHistoryItem } from '../types/inventory';
import {
  formulation,
  getPatientName,
  medicineName,
  performerOf,
  reasonOf,
  typeOf,
} from './DispenseListParts';
import { CopyableCode } from './ui/CopyableCode';
import { Badge } from './ui/primitives';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

const when = (iso: string) => dayjs(iso).format('DD MMM YYYY, hh:mm A');

/** The view drawer of one record of the Reduce Medicine ledger. */
export default function DispenseDrawer({
  item: m,
  onClose,
  onSlip,
  onGiveAgain,
  onInventory,
}: {
  item: StockHistoryItem;
  onClose: () => void;
  onSlip: () => void;
  /** Opens Give Tablet on the same medicine; left out without the right to dispense. */
  onGiveAgain?: (() => void) | undefined;
  onInventory?: (() => void) | undefined;
}) {
  const name = medicineName(m);
  const units = Math.abs(m.quantity_change);
  const unitsText = `${units} ${units === 1 ? 'unit' : 'units'}`;
  const recipient = getPatientName(m);
  const cost = m.unit_cost === null ? null : Number(m.unit_cost);
  const notes = m.notes?.startsWith('Patient:') ? null : filled(m.notes);

  const attention: AttentionItem[] = [];
  if (m.quantity_after <= 0) {
    attention.push({
      label: 'Stock ran out with this dispense',
      action: onInventory ? { label: 'Restock', onClick: onInventory } : undefined,
    });
  }
  if (!m.reference_number) attention.push({ label: 'No reference number' });

  return (
    <SectionDrawer
      onClose={onClose}
      label="Dispense record"
      name={name}
      status={{ label: typeOf(m), active: true }}
      facts={[
        m.reference_number && <CopyableCode code={m.reference_number} label="reference number" />,
        formulation(m),
        unitsText,
        timeAgo(m.created_at),
      ].filter(Boolean)}
      summary={{ title: name, lines: [formulation(m), `${unitsText} · ${recipient}`] }}
      attention={attention}
      actions={
        <>
          <button type="button" className="sd-btn is-primary" onClick={onSlip}>
            View slip
          </button>
          {onGiveAgain && (
            <button type="button" className="sd-btn" onClick={onGiveAgain}>
              Give again
            </button>
          )}
          {onInventory && (
            <button
              type="button"
              className="sd-btn"
              title="Open this medicine in Medicine Inventory"
              onClick={onInventory}
            >
              Inventory
            </button>
          )}
        </>
      }
      sections={[
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Dispense details',
          icon: LayoutGrid,
          rows: [
            { label: 'Medicine', value: name, sub: filled(m.generic_name) },
            { label: 'Formulation', value: formulation(m) },
            {
              label: 'Units given',
              value: (
                <Badge tone={m.quantity_change < 0 ? 'red' : 'green'}>
                  {m.quantity_change > 0 && '+'}
                  {m.quantity_change} units
                </Badge>
              ),
            },
            { label: 'Dispense type', value: typeOf(m) },
            { label: 'Date & time', value: when(m.created_at), sub: timeAgo(m.created_at) },
          ],
        },
        {
          id: 'recipient',
          nav: 'Recipient',
          icon: User,
          rows: [
            { label: 'Given to', value: recipient },
            { label: 'Reason', value: reasonOf(m) },
          ],
        },
        {
          id: 'stock',
          nav: 'Stock',
          title: 'Stock change',
          icon: Package,
          rows: [
            { label: 'Stock before', value: `${m.quantity_before} units` },
            { label: 'Stock after', value: `${m.quantity_after} units` },
            {
              label: 'Unit cost',
              value: cost === null ? null : formatRupees(cost),
              empty: 'Not recorded',
            },
            {
              label: 'Value given',
              value: cost === null ? null : formatRupees(cost * units),
              empty: 'Not recorded',
            },
          ],
        },
        {
          id: 'reference',
          nav: 'Reference',
          title: 'Reference & notes',
          icon: ClipboardList,
          rows: [
            {
              label: 'Reference number',
              value: m.reference_number && (
                <CopyableCode code={m.reference_number} label="reference number" />
              ),
              empty: 'Not added',
            },
            { label: 'Notes', value: notes, empty: 'None' },
          ],
        },
        {
          id: 'record',
          nav: 'Record',
          icon: History,
          rows: [
            { label: 'Dispensed by', value: performerOf(m), sub: m.performer_email },
            { label: 'Recorded', value: when(m.created_at) },
            { label: 'Record ID', value: <CopyableCode code={m.id} label="record ID" /> },
          ],
        },
      ]}
    />
  );
}
