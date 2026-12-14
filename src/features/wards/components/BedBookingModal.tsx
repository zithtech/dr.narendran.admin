import { useState } from 'react';

import { DetailList } from '../../../components/ui/Drawer';
import { Field } from '../../../components/ui/Modal';
import api from '../../../utils/api';
import {
  type Bed,
  type BedBooking,
  type BookingPatient,
  type Room,
  roomLabel,
  toDateTimeInput,
  type WardBranch,
} from '../types';
import { useOptions } from '../useOptions';
import { SelectField, WardFormDrawer } from './WardUi';

/**
 * Admit a patient to a bed, or correct the admission date and remarks of an active
 * booking. Mount it only while open, so it always starts from `booking`.
 */
export default function BedBookingModal({
  booking,
  onClose,
  onSaved,
}: {
  booking: BedBooking | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [chosen, setChosen] = useState({ branch: '', patient: '', room: '', bed: '' });
  const [admission, setAdmission] = useState(() =>
    toDateTimeInput(booking ? new Date(booking.admission_date) : new Date()),
  );
  const [remarks, setRemarks] = useState(booking?.remarks ?? '');
  // Raised after a failed save, to show beds that were taken in the meantime.
  const [version, setVersion] = useState(0);

  const creating = booking === null;
  const branches = useOptions<WardBranch>(creating ? 'rooms/branches' : null);
  const branchId = chosen.branch || (branches.items.length === 1 ? branches.items[0]!.id : '');
  const patients = useOptions<BookingPatient>(
    branchId ? `bed-bookings/patients?branch_id=${branchId}` : null,
  );
  const rooms = useOptions<Room>(
    branchId ? `rooms?status=Active&branch_id=${branchId}` : null,
    version,
  );
  const beds = useOptions<Bed>(
    chosen.room ? `beds?bookable=true&room_id=${chosen.room}` : null,
    version,
  );
  const bedId = beds.items.some((b) => b.id === chosen.bed) ? chosen.bed : '';

  return (
    <WardFormDrawer
      title={creating ? 'Add Booking' : 'Edit Booking'}
      description={
        creating
          ? 'Admit a patient to an available bed.'
          : 'To change the patient or bed, cancel this booking and create a new one.'
      }
      submitLabel={creating ? 'Book Bed' : 'Save Changes'}
      loadError={branches.error || patients.error || rooms.error || beds.error}
      validate={() => {
        if (creating) {
          if (!branchId) return 'Please select a branch.';
          if (!chosen.patient) return 'Please select a patient.';
          if (!chosen.room) return 'Please select a room.';
          if (!bedId) return 'Please select an available bed.';
        }
        if (Number.isNaN(new Date(admission).getTime())) return 'Admission date is required.';
        return null;
      }}
      onSubmit={async () => {
        const details = { admission_date: new Date(admission).toISOString(), remarks };
        if (booking) {
          await api.put(`bed-bookings/${booking.id}`, details);
        } else {
          try {
            await api.post('bed-bookings', {
              ...details,
              branch_id: branchId,
              patient_id: chosen.patient,
              room_id: chosen.room,
              bed_id: bedId,
            });
          } catch (err: unknown) {
            setVersion((v) => v + 1);
            throw err;
          }
        }
        onSaved();
      }}
      onClose={onClose}
    >
      {booking ? (
        <DetailList
          title="Booking"
          items={[
            { label: 'Patient', value: booking.patient_name },
            { label: 'Branch', value: booking.branch_name },
            { label: 'Room', value: roomLabel(booking) },
            { label: 'Bed', value: booking.bed_number },
          ]}
        />
      ) : null}
      <div className="ui-grid-2">
        {creating && (
          <>
            <SelectField
              label="Branch"
              required
              value={branchId}
              onChange={(v) => setChosen({ branch: v, patient: '', room: '', bed: '' })}
              options={branches.items.map((b) => ({
                value: b.id,
                label: b.name,
                sublabel: b.hospital_name ?? undefined,
              }))}
              placeholder="Select branch"
              loading={branches.loading}
            />
            <SelectField
              label="Patient"
              required
              value={chosen.patient}
              onChange={(v) => setChosen((c) => ({ ...c, patient: v }))}
              options={patients.items.map((p) => ({
                value: p.id,
                label: p.name,
                sublabel: [p.patient_code, p.phone].filter(Boolean).join(' · '),
              }))}
              placeholder="Select patient"
              loading={patients.loading}
              disabled={!branchId}
              emptyText="No active patients in this branch."
            />
            <SelectField
              label="Room"
              required
              value={chosen.room}
              onChange={(v) => setChosen((c) => ({ ...c, room: v, bed: '' }))}
              options={rooms.items.map((r) => ({
                value: r.id,
                label: roomLabel(r),
                sublabel: `${r.room_type} · ${r.available_beds} available`,
                disabled: r.available_beds === 0,
              }))}
              placeholder="Select room"
              loading={rooms.loading}
              disabled={!branchId}
              emptyText="No active rooms in this branch."
            />
            <SelectField
              label="Bed"
              required
              value={bedId}
              onChange={(v) => setChosen((c) => ({ ...c, bed: v }))}
              options={beds.items.map((b) => ({
                value: b.id,
                label: b.bed_number,
                sublabel: b.bed_type ?? undefined,
              }))}
              placeholder="Select bed"
              loading={beds.loading}
              disabled={!chosen.room}
              emptyText="No available beds in this room."
            />
          </>
        )}
        <Field label="Admission Date" required full>
          <input
            type="datetime-local"
            className="ui-input"
            value={admission}
            onChange={(e) => setAdmission(e.target.value)}
          />
        </Field>
        <Field label="Remarks" full>
          <textarea
            className="ui-textarea"
            value={remarks}
            maxLength={1000}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </Field>
      </div>
    </WardFormDrawer>
  );
}
