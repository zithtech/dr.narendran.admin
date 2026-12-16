import { useState } from 'react';

import { Field } from '../../../components/ui/Modal';
import api from '../../../utils/api';
import { type Room, ROOM_TYPES, type WardBranch, type WardHospital } from '../types';
import { useOptions } from '../useOptions';
import { SelectField, WardFormDrawer } from './WardUi';

/** Create or edit a room. Mount it only while open, so it always starts from `room`. */
export default function RoomModal({
  room,
  onClose,
  onSaved,
}: {
  room: Room | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [chosen, setChosen] = useState({
    hospital: room?.hospital_id ?? '',
    branch: room?.branch_id ?? '',
  });
  const hospitals = useOptions<WardHospital>('rooms/hospitals');

  const hospitalOptions = hospitals.items.map((h) => ({
    value: h.id,
    label: h.name,
    sublabel: h.hospital_code ?? undefined,
  }));
  // The room's own hospital and branch stay visible even when no longer active.
  if (room && !hospitalOptions.some((o) => o.value === room.hospital_id)) {
    hospitalOptions.unshift({
      value: room.hospital_id,
      label: room.hospital_name ?? 'Unknown hospital',
      sublabel: undefined,
    });
  }
  const hospitalId =
    chosen.hospital || (hospitalOptions.length === 1 ? hospitalOptions[0]!.value : '');
  const branches = useOptions<WardBranch>(
    hospitalId ? `rooms/branches?hospital_id=${hospitalId}` : null,
  );
  const [form, setForm] = useState({
    room_number: room?.room_number ?? '',
    room_name: room?.room_name ?? '',
    room_type: room?.room_type ?? '',
    floor: room?.floor ?? '',
    description: room?.description ?? '',
    status: room?.status ?? 'Active',
  });
  const set = (change: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...change }));

  const branchOptions = branches.items.map((b) => ({
    value: b.id,
    label: b.name,
    sublabel: b.branch_code ?? undefined,
  }));
  if (room?.hospital_id === hospitalId && !branchOptions.some((o) => o.value === room.branch_id)) {
    branchOptions.unshift({ value: room.branch_id, label: room.branch_name, sublabel: undefined });
  }
  const branchId = chosen.branch || (branchOptions.length === 1 ? branchOptions[0]!.value : '');
  const hasBeds = (room?.bed_count ?? 0) > 0;
  const occupied = (room?.occupied_beds ?? 0) > 0;

  return (
    <WardFormDrawer
      title={room ? `Edit Room ${room.room_number}` : 'Add Room'}
      description="Room number, type and where it is in the hospital."
      submitLabel={room ? 'Save Changes' : 'Create Room'}
      loadError={hospitals.error || branches.error}
      validate={() => {
        if (!hospitalId) return 'Please select a hospital.';
        if (!branchId) return 'Please select a branch.';
        if (!form.room_number.trim()) return 'Room number is required.';
        if (!form.room_type) return 'Please select a room type.';
        return null;
      }}
      onSubmit={async () => {
        const body = { ...form, hospital_id: hospitalId, branch_id: branchId };
        if (room) await api.put(`rooms/${room.id}`, body);
        else await api.post('rooms', body);
        onSaved();
      }}
      onClose={onClose}
    >
      <div className="ui-grid-2">
        <SelectField
          label="Hospital"
          required
          value={hospitalId}
          onChange={(v) => setChosen({ hospital: v, branch: '' })}
          options={hospitalOptions}
          placeholder="Select hospital"
          loading={hospitals.loading}
          disabled={hasBeds}
          emptyText="No active hospitals."
        />
        <SelectField
          label="Branch"
          required
          value={branchId}
          onChange={(v) => setChosen((c) => ({ ...c, branch: v }))}
          options={branchOptions}
          placeholder="Select branch"
          loading={branches.loading}
          disabled={hasBeds || !hospitalId}
          emptyText="No active branches in this hospital."
          hint={hasBeds ? 'A room with beds cannot change branch.' : undefined}
        />
        <SelectField
          label="Room Type"
          required
          value={form.room_type}
          onChange={(v) => set({ room_type: v })}
          options={ROOM_TYPES.map((t) => ({ value: t, label: t }))}
          placeholder="Select type"
        />
        <Field label="Room Number" required>
          <input
            className="ui-input"
            value={form.room_number}
            maxLength={50}
            placeholder="e.g. 101"
            onChange={(e) => set({ room_number: e.target.value })}
          />
        </Field>
        <Field label="Room Name">
          <input
            className="ui-input"
            value={form.room_name}
            maxLength={100}
            placeholder="e.g. Recovery Ward"
            onChange={(e) => set({ room_name: e.target.value })}
          />
        </Field>
        <Field label="Floor">
          <input
            className="ui-input"
            value={form.floor}
            maxLength={50}
            placeholder="e.g. 1st Floor"
            onChange={(e) => set({ floor: e.target.value })}
          />
        </Field>
        <SelectField
          label="Status"
          required
          value={form.status}
          onChange={(v) => set({ status: v as Room['status'] })}
          options={[
            { value: 'Active', label: 'Active' },
            { value: 'Inactive', label: 'Inactive', disabled: occupied },
          ]}
          placeholder="Select status"
          hint={occupied ? 'A room with occupied beds cannot be made inactive.' : undefined}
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
