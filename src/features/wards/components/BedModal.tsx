import { useState } from 'react';

import { Field } from '../../../components/ui/Modal';
import api from '../../../utils/api';
import { type Bed, BED_STATUSES, type Room, ROOM_TYPES, roomLabel } from '../types';
import { useOptions } from '../useOptions';
import { SelectField, WardFormDrawer } from './WardUi';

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

  return (
    <WardFormDrawer
      title={bed ? `Edit Bed ${bed.bed_number}` : 'Add Bed'}
      description="Beds can be added to active rooms only."
      submitLabel={bed ? 'Save Changes' : 'Create Bed'}
      loadError={rooms.error}
      validate={() => {
        if (!form.room_id) return 'Please select a room.';
        if (!form.bed_number.trim()) return 'Bed number is required.';
        return null;
      }}
      onSubmit={async () => {
        const body = { ...form, bed_type: form.bed_type || null };
        if (bed) await api.put(`beds/${bed.id}`, body);
        else await api.post('beds', body);
        onSaved();
      }}
      onClose={onClose}
    >
      <div className="ui-grid-2">
        <SelectField
          label="Room"
          required
          value={form.room_id}
          onChange={(v) => set({ room_id: v })}
          options={roomOptions}
          placeholder="Select room"
          loading={rooms.loading}
          disabled={occupied}
          emptyText="No active rooms. Add a room first."
          hint={occupied ? 'An occupied bed cannot change room.' : undefined}
        />
        <Field label="Bed Number" required>
          <input
            className="ui-input"
            value={form.bed_number}
            maxLength={50}
            placeholder="e.g. B1"
            onChange={(e) => set({ bed_number: e.target.value })}
          />
        </Field>
        <SelectField
          label="Bed Type"
          value={form.bed_type}
          onChange={(v) => set({ bed_type: v })}
          options={[
            { value: '', label: 'Not specified' },
            ...ROOM_TYPES.map((t) => ({ value: t, label: t })),
          ]}
          placeholder="Select type"
        />
        <SelectField
          label="Status"
          required
          value={form.status}
          onChange={(v) => set({ status: v as Bed['status'] })}
          // Occupied is set only by a booking.
          options={BED_STATUSES.filter((s) => occupied || s !== 'Occupied').map((s) => ({
            value: s,
            label: s,
          }))}
          placeholder="Select status"
          disabled={occupied}
          hint={
            occupied ? 'Discharge the patient or cancel the booking to free this bed.' : undefined
          }
        />
        <Field label="Description" full>
          <textarea
            className="ui-textarea"
            value={form.description}
            maxLength={1000}
            onChange={(e) => set({ description: e.target.value })}
          />
        </Field>
      </div>
    </WardFormDrawer>
  );
}
