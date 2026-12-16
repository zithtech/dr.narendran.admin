import {
  BedDouble,
  BedSingle,
  CalendarClock,
  ClipboardList,
  Hotel,
  MessageSquareText,
  Network,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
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
import { type FieldErrors, WardFormDrawer, WardSelect } from './WardUi';

const optionIcon = (Icon: typeof Hotel) => <Icon size={15} className="text-slate-400" />;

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
  const selectedRoom = rooms.items.find((r) => r.id === chosen.room);

  // Editing: the booking's own patient, branch, room and bed, shown in the same fields as when
  // booking but locked; the server changes only the admission date and remarks of a booking.
  const fixed = booking
    ? {
        branch: {
          value: booking.branch_id,
          options: [
            {
              value: booking.branch_id,
              label: booking.branch_name,
              sublabel: booking.hospital_name ?? undefined,
            },
          ],
        },
        patient: {
          value: booking.patient_id,
          options: [
            {
              value: booking.patient_id,
              label: booking.patient_name,
              sublabel:
                [booking.patient_code, booking.patient_phone].filter(Boolean).join(' · ') ||
                undefined,
            },
          ],
        },
        room: {
          value: booking.room_id,
          options: [
            { value: booking.room_id, label: roomLabel(booking), sublabel: booking.room_type },
          ],
        },
        bed: {
          value: booking.bed_id,
          options: [
            {
              value: booking.bed_id,
              label: booking.bed_number,
              sublabel: booking.bed_type ?? undefined,
            },
          ],
        },
      }
    : null;
  const lockedHint = fixed ? 'Fixed for this booking.' : undefined;

  const validate = () => {
    const errors: FieldErrors = {};
    if (creating) {
      if (!branchId) errors.branch = 'Please select a branch.';
      if (!chosen.patient) errors.patient = 'Please select a patient.';
      if (!chosen.room) errors.room = 'Please select a room.';
      if (!bedId) errors.bed = 'Please select an available bed.';
    }
    if (Number.isNaN(new Date(admission).getTime())) {
      errors.admission = 'Admission date is required.';
    }
    return errors;
  };

  return (
    <WardFormDrawer
      icon={ClipboardList}
      title={creating ? 'Add Booking' : 'Edit Booking'}
      subtitle={
        creating
          ? 'Admit a patient to an available bed.'
          : 'Correct the admission date and remarks of this booking.'
      }
      submitLabel={creating ? 'Book Bed' : 'Save Changes'}
      loadError={branches.error || patients.error || rooms.error || beds.error}
      validate={validate}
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
      {({ id, field }) => (
        <>
          {fixed && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
              The patient, branch, room and bed of a booking cannot be changed. To move the patient
              to another bed, cancel this booking and book the new bed.
            </div>
          )}
          <FormDrawerSection icon={<UserRound size={13} />} title="Patient">
            <div className="ui-form-grid">
              <FormDrawerField label="Branch" required hint={lockedHint} {...field('branch')}>
                <WardSelect
                  id={id('branch')}
                  label="Branch"
                  value={fixed?.branch.value ?? branchId}
                  onChange={(v) => setChosen({ branch: v, patient: '', room: '', bed: '' })}
                  options={
                    fixed?.branch.options ??
                    branches.items.map((b) => ({
                      value: b.id,
                      label: b.name,
                      sublabel: b.hospital_name ?? undefined,
                    }))
                  }
                  icon={optionIcon(Network)}
                  placeholder="Select branch"
                  loading={branches.loading}
                  disabled={Boolean(fixed)}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Patient"
                required
                hint={lockedHint ?? 'Active patients of the branch.'}
                {...field('patient')}
              >
                <WardSelect
                  id={id('patient')}
                  label="Patient"
                  value={fixed?.patient.value ?? chosen.patient}
                  onChange={(v) => setChosen((c) => ({ ...c, patient: v }))}
                  options={
                    fixed?.patient.options ??
                    patients.items.map((p) => ({
                      value: p.id,
                      label: p.name,
                      sublabel: [p.patient_code, p.phone].filter(Boolean).join(' · '),
                    }))
                  }
                  icon={optionIcon(UserRound)}
                  placeholder={branchId ? 'Select patient' : 'Select a branch first'}
                  loading={patients.loading}
                  disabled={Boolean(fixed) || !branchId}
                  emptyText="No active patients in this branch."
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<BedDouble size={13} />} title="Bed allocation">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Room"
                required
                hint={
                  lockedHint ??
                  (selectedRoom
                    ? `${selectedRoom.room_type}${selectedRoom.floor ? ` · ${selectedRoom.floor}` : ''} · ${selectedRoom.available_beds} of ${selectedRoom.bed_count} free`
                    : 'Full rooms cannot be chosen.')
                }
                {...field('room')}
              >
                <WardSelect
                  id={id('room')}
                  label="Room"
                  value={fixed?.room.value ?? chosen.room}
                  onChange={(v) => setChosen((c) => ({ ...c, room: v, bed: '' }))}
                  options={
                    fixed?.room.options ??
                    rooms.items.map((r) => ({
                      value: r.id,
                      label: roomLabel(r),
                      sublabel: `${r.room_type} · ${r.available_beds} available`,
                      disabled: r.available_beds === 0,
                    }))
                  }
                  icon={optionIcon(Hotel)}
                  placeholder={branchId ? 'Select room' : 'Select a branch first'}
                  loading={rooms.loading}
                  disabled={Boolean(fixed) || !branchId}
                  emptyText="No active rooms in this branch."
                />
              </FormDrawerField>
              <FormDrawerField label="Bed" required hint={lockedHint} {...field('bed')}>
                <WardSelect
                  id={id('bed')}
                  label="Bed"
                  value={fixed?.bed.value ?? bedId}
                  onChange={(v) => setChosen((c) => ({ ...c, bed: v }))}
                  options={
                    fixed?.bed.options ??
                    beds.items.map((b) => ({
                      value: b.id,
                      label: b.bed_number,
                      sublabel: b.bed_type ?? undefined,
                    }))
                  }
                  icon={optionIcon(BedSingle)}
                  placeholder={chosen.room ? 'Select bed' : 'Select a room first'}
                  loading={beds.loading}
                  disabled={Boolean(fixed) || !chosen.room}
                  emptyText="No available beds in this room."
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<CalendarClock size={13} />} title="Admission">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Admission date"
                required
                full
                icon={<CalendarClock size={15} />}
                hint="When the patient was admitted to the bed."
                {...field('admission')}
              >
                <input
                  id={id('admission')}
                  type="datetime-local"
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('admission').error)}
                  value={admission}
                  onChange={(e) => setAdmission(e.target.value)}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Remarks"
                full
                icon={<MessageSquareText size={15} />}
                {...field('remarks')}
              >
                <textarea
                  id={id('remarks')}
                  className="ui-textarea"
                  rows={3}
                  value={remarks}
                  maxLength={1000}
                  placeholder="e.g. Post-operative observation, needs oxygen"
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>
        </>
      )}
    </WardFormDrawer>
  );
}
