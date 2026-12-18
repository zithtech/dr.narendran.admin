import { BedDouble, CircleCheck, FileText, Hash, Hotel, Tag } from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import api from '../../../utils/api';
import {
  type Bed,
  BED_STATUS_INFO,
  BED_STATUSES,
  type Room,
  ROOM_TYPES,
  roomLabel,
} from '../types';
import { useOptions } from '../useOptions';
import { ChoiceCards, type FieldErrors, WardFormDrawer, WardSelect } from './WardUi';

/** Create or edit a bed. Mount it only while open, so it always starts from `bed`. */
export default function BedModal({
  bed,
  onClose,
  onSaved,
}: {
  bed: Bed | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const rooms = useOptions<Room>('rooms?status=Active');
  const [form, setForm] = useState({
    room_id: bed?.room_id ?? '',
    bed_number: bed?.bed_number ?? '',
    bed_type: bed?.bed_type ?? '',
    description: bed?.description ?? '',
    status: bed?.status ?? 'Available',
  });
  const set = (change: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...change }));
  const occupied = bed?.status === 'Occupied';

  const roomOptions = rooms.items.map((r) => ({
    value: r.id,
    label: roomLabel(r),
    sublabel: `${r.branch_name} · ${r.room_type}`,
  }));
  // The bed's own room stays visible even when it is inactive.
  if (bed && !roomOptions.some((o) => o.value === bed.room_id)) {
    roomOptions.unshift({ value: bed.room_id, label: roomLabel(bed), sublabel: bed.branch_name });
  }
  const selectedRoom = rooms.items.find((r) => r.id === form.room_id);

  const validate = () => {
    const errors: FieldErrors = {};
    if (!form.room_id) errors.room = 'Please select a room.';
    if (!form.bed_number.trim()) errors.bed_number = 'Bed number is required.';
    return errors;
  };

  return (
    <WardFormDrawer
      icon={BedDouble}
      title={bed ? `Edit Bed ${bed.bed_number}` : 'Add Bed'}
      subtitle="Beds can be added to active rooms only."
      submitLabel={bed ? 'Save Changes' : 'Create Bed'}
      loadError={rooms.error}
      notice={
        occupied ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-blue-800">
            A patient is admitted to this bed, so its room and status are locked. Discharge the
            patient or cancel the booking to free it.
          </div>
        ) : undefined
      }
      validate={validate}
      onSubmit={async () => {
        const body = {
          ...form,
          bed_number: form.bed_number.trim(),
          bed_type: form.bed_type || null,
        };
        if (bed) await api.put(`beds/${bed.id}`, body);
        else await api.post('beds', body);
        onSaved();
      }}
      onClose={onClose}
    >
      {({ id, field }) => (
        <>
          <FormDrawerSection icon={<Hotel size={13} />} title="Room">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Room"
                required
                full
                hint={
                  selectedRoom
                    ? `${selectedRoom.hospital_name ?? 'Unknown hospital'} · ${selectedRoom.branch_name}${selectedRoom.floor ? ` · ${selectedRoom.floor}` : ''}`
                    : undefined
                }
                {...field('room')}
              >
                <WardSelect
                  id={id('room')}
                  label="Room"
                  value={form.room_id}
                  onChange={(v) => set({ room_id: v })}
                  options={roomOptions}
                  icon={<Hotel size={15} className="text-slate-400" />}
                  placeholder="Select room"
                  loading={rooms.loading}
                  disabled={occupied}
                  emptyText="No active rooms. Add a room first."
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Tag size={13} />} title="Bed details">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Bed number"
                required
                icon={<Hash size={15} />}
                {...field('bed_number')}
              >
                <input
                  id={id('bed_number')}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('bed_number').error)}
                  value={form.bed_number}
                  maxLength={50}
                  placeholder="e.g. B1"
                  onChange={(e) => set({ bed_number: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Bed type"
                hint={selectedRoom ? `Room type: ${selectedRoom.room_type}` : undefined}
                {...field('bed_type')}
              >
                <WardSelect
                  id={id('bed_type')}
                  label="Bed type"
                  value={form.bed_type}
                  onChange={(v) => set({ bed_type: v })}
                  options={[
                    { value: '', label: 'Not specified' },
                    ...ROOM_TYPES.map((t) => ({ value: t, label: t })),
                  ]}
                  icon={<BedDouble size={15} className="text-slate-400" />}
                  placeholder="Select type"
                />
              </FormDrawerField>
              <FormDrawerField
                label="Description"
                full
                icon={<FileText size={15} />}
                {...field('description')}
              >
                <textarea
                  id={id('description')}
                  className="ui-textarea"
                  rows={3}
                  value={form.description}
                  maxLength={1000}
                  placeholder="e.g. Window side, with a side rail"
                  onChange={(e) => set({ description: e.target.value })}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<CircleCheck size={13} />} title="Status">
            <ChoiceCards
              label="Status"
              value={form.status}
              onChange={(v) => set({ status: v })}
              disabled={occupied}
              // Occupied is set only by a booking, so it is shown only while it applies.
              options={BED_STATUSES.filter((s) => occupied || s !== 'Occupied').map((s) => ({
                value: s,
                label: s,
                ...BED_STATUS_INFO[s],
              }))}
            />
          </FormDrawerSection>
        </>
      )}
    </WardFormDrawer>
  );
}
