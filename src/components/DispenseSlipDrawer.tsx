import dayjs from 'dayjs';
import { Pill, Printer } from 'lucide-react';

import { filled } from '../lib/format';
import { hospitalName } from '../lib/hospitalIdentity';
import type { StockHistoryItem } from '../types/inventory';
import { formulation, getPatientName, medicineName, reasonOf } from './DispenseListParts';
import { FormDrawerTitle } from './ui/FormDrawerParts';
import { Modal } from './ui/Modal';

/** The slip of one dispense. Print gives only the voucher (`.dispense-slip` in ui.css). */
export default function DispenseSlipDrawer({
  item,
  onClose,
}: {
  item: StockHistoryItem;
  onClose: () => void;
}) {
  const units = Math.abs(item.quantity_change);
  const details = [
    { label: 'Date & time', value: dayjs(item.created_at).format('DD MMM YYYY, hh:mm A') },
    { label: 'Dispensed by', value: filled(item.performer_name) ?? 'Pharmacist' },
    { label: 'Recipient', value: getPatientName(item) },
    { label: 'Reason', value: reasonOf(item) },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer dispense-slip"
      title={
        <FormDrawerTitle
          icon={<Printer size={18} />}
          title="Dispense Receipt Voucher"
          subtitle="Check the details, then print the slip."
        />
      }
    >
      <div className="ui-modal-body">
        <div className="dispense-voucher">
          <div className="dispense-voucher-head">
            <strong>{hospitalName()}</strong>
            <span>Pharmacy &amp; Medicine Dispensing Unit</span>
            <span className="dispense-voucher-ref">
              #{item.reference_number ?? item.id.slice(0, 8)}
            </span>
          </div>

          <dl className="dispense-voucher-details">
            {details.map((d) => (
              <div key={d.label}>
                <dt>{d.label}</dt>
                <dd>{d.value}</dd>
              </div>
            ))}
          </dl>

          <div>
            <h3>Medicine issued</h3>
            <div className="dispense-voucher-item">
              <span className="dispense-voucher-icon" aria-hidden="true">
                <Pill size={16} />
              </span>
              <div className="min-w-32 flex-1">
                <strong>{medicineName(item)}</strong>
                <span>{formulation(item)}</span>
              </div>
              <div className="ml-auto shrink-0 text-right">
                <strong className="is-units">
                  −{units} {units === 1 ? 'unit' : 'units'}
                </strong>
                <span>Stock balance: {item.quantity_after}</span>
              </div>
            </div>
          </div>

          {item.notes && (
            <div className="dispense-voucher-notes">
              <strong>Instructions:</strong> {item.notes}
            </div>
          )}

          <div className="dispense-voucher-signatures">
            <span>Pharmacist signature</span>
            <span>Recipient signature</span>
          </div>
        </div>
      </div>
      <div className="ui-modal-foot">
        <span className="ui-form-foot-note">Only the voucher is printed.</span>
        <div className="ui-form-foot-actions">
          <button type="button" className="ui-btn" onClick={onClose}>
            Close
          </button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => window.print()}>
            <Printer size={14} aria-hidden="true" />
            Print Voucher
          </button>
        </div>
      </div>
    </Modal>
  );
}
