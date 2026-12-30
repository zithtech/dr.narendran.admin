import { App } from 'antd';
import { History, IndianRupee, Package, Pencil, Pill, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { filled, formatDate, formatRupees, timeAgo } from '../lib/format';
import { medicinesOf } from '../pages/operationsStats';
import type { Medicine, MedicinePackage } from '../types/pharmacy';
import { getErrorMessage } from '../utils/errors';
import { CopyableCode } from './ui/CopyableCode';
import { ConfirmDialog } from './ui/Modal';
import { Badge } from './ui/primitives';
import type { ProfileRowData } from './ui/ProfileDrawer';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

const priceOf = (m: Medicine) => Number(m.final_price) || Number(m.mrp) || 0;
const isInactive = (m: Medicine) => (m.status ?? '').toLowerCase() === 'inactive';
const strengthOf = (m: Medicine) =>
  [m.strength, m.strength && m.strength_unit].filter(Boolean).join(' ');

function medicineRow(m: Medicine): ProfileRowData {
  const strength = strengthOf(m);
  const mrp = Number(m.mrp) || 0;
  const price = priceOf(m);
  return {
    label: strength ? `${m.medicine_name} · ${strength}` : m.medicine_name,
    value: price ? formatRupees(price) : undefined,
    empty: 'Not priced',
    sub:
      [
        filled(m.generic_name ?? undefined),
        filled(m.dosage_form ?? undefined),
        filled(m.manufacturer ?? undefined),
        mrp > price && price ? `MRP ${formatRupees(mrp)}` : undefined,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
    extra: (
      <>
        {m.prescription_required ? <Badge tone="red">Rx</Badge> : <Badge tone="green">OTC</Badge>}
        {isInactive(m) && <Badge tone="amber">Inactive</Badge>}
      </>
    ),
  };
}

/** One medicine package: what it is, its medicines, its value, then its record. */
export function PackageDrawer({
  pkg,
  doctor,
  onClose,
  onEdit,
  onDelete,
  deleteWarning,
}: {
  pkg: MedicinePackage;
  /** "Dr. Name", or undefined for a clinic-wide package. */
  doctor: string | undefined;
  onClose: () => void;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => Promise<unknown>) | undefined;
  deleteWarning: string;
}) {
  const { message } = App.useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const medicines = medicinesOf(pkg);
  const code = pkg.id.slice(0, 8).toUpperCase();
  const needsRx = medicines.some((m) => m.prescription_required);
  const value = medicines.reduce((sum, m) => sum + priceOf(m), 0);
  const mrp = medicines.reduce((sum, m) => sum + (Number(m.mrp) || 0), 0);
  const unpriced = medicines.filter((m) => !priceOf(m)).length;
  const inactive = medicines.filter(isInactive).length;
  const count = `${medicines.length} ${medicines.length === 1 ? 'medicine' : 'medicines'}`;
  const edit = (label: string) => (onEdit ? { label, onClick: onEdit } : undefined);

  const attention: AttentionItem[] = [];
  if (medicines.length === 0)
    attention.push({ label: 'No medicines in it', action: edit('Add medicines') });
  if (inactive)
    attention.push({
      label: `${inactive} ${inactive === 1 ? 'medicine is' : 'medicines are'} inactive`,
      action: edit('Replace'),
    });
  if (unpriced)
    attention.push({
      label: `${unpriced} ${unpriced === 1 ? 'medicine has' : 'medicines have'} no price`,
    });
  if (!filled(pkg.description ?? undefined))
    attention.push({ label: 'No description', action: edit('Add description') });

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Medicine package"
        name={pkg.name}
        status={{ label: needsRx ? 'Contains Rx' : 'OTC only', active: !needsRx }}
        facts={[
          <CopyableCode key="code" code={code} label="package ID" />,
          doctor ?? 'Clinic-wide',
          `Created ${formatDate(pkg.created_at)}`,
        ]}
        actions={
          <>
            {onEdit && (
              <button type="button" className="sd-btn is-primary" onClick={onEdit}>
                <Pencil size={15} aria-hidden="true" />
                Edit package
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="sd-btn is-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                Delete
              </button>
            )}
          </>
        }
        summary={{
          title: pkg.name,
          lines: [
            `${count} · ${value ? formatRupees(value) : 'Not priced'}`,
            doctor ?? 'Clinic-wide',
          ],
        }}
        attention={attention}
        sections={[
          {
            id: 'overview',
            nav: 'Overview',
            title: 'Package details',
            icon: Package,
            rows: [
              { label: 'Name', value: pkg.name },
              { label: 'Package ID', value: code },
              {
                label: 'Doctor',
                value: doctor ?? 'Clinic-wide',
                sub: doctor ? undefined : 'Every doctor can use it',
              },
              {
                label: 'Description',
                value: filled(pkg.description ?? undefined),
                empty: 'No description',
              },
              {
                label: 'Policy',
                value: needsRx ? (
                  <Badge tone="red">Contains Rx</Badge>
                ) : (
                  <Badge tone="green">OTC only</Badge>
                ),
                sub: needsRx ? 'Needs a prescription to dispense' : undefined,
              },
            ],
          },
          {
            id: 'medicines',
            nav: 'Medicines',
            title: `Medicines (${medicines.length})`,
            icon: Pill,
            count: medicines.length,
            rows: medicines.map(medicineRow),
            children:
              medicines.length === 0 ? (
                <p className="m-0">No medicines in this package yet.</p>
              ) : undefined,
          },
          {
            id: 'pricing',
            nav: 'Pricing',
            title: 'Pricing',
            icon: IndianRupee,
            rows: [
              {
                label: 'Package value',
                value: value ? formatRupees(value) : undefined,
                empty: 'Not priced',
              },
              {
                label: 'Total MRP',
                value: mrp ? formatRupees(mrp) : undefined,
                empty: 'Not priced',
              },
              ...(mrp > value && value
                ? [{ label: 'Saving on MRP', value: formatRupees(mrp - value) }]
                : []),
              { label: 'Medicines without a price', value: unpriced ? String(unpriced) : 'None' },
            ],
          },
          {
            id: 'record',
            nav: 'Record',
            title: 'Changes',
            icon: History,
            rows: [
              { label: 'Created on', value: formatDate(pkg.created_at) },
              {
                label: 'Last updated',
                value: pkg.updated_at && formatDate(pkg.updated_at),
                sub: pkg.updated_at && timeAgo(pkg.updated_at),
              },
            ],
          },
        ]}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete medicine package?"
        message={
          <>
            <strong>{pkg.name}</strong> will be deleted. {deleteWarning}
          </>
        }
        onConfirm={async () => {
          try {
            await onDelete?.();
            void message.success('Medicine package deleted');
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            void message.error(getErrorMessage(err, 'Failed to delete the package.'));
            setConfirmDelete(false);
          }
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
