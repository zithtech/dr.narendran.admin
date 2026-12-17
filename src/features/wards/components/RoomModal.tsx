import {
  Building2,
  CircleCheck,
  DoorOpen,
  FileText,
  Grid3x3,
  Hash,
  Hotel,
  Layers,
  LayoutGrid,
  MapPin,
  Network,
  Tag,
} from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import api from '../../../utils/api';
import {
  type Room,
  ROOM_TYPE_INFO,
  ROOM_TYPES,
  type Ward,
  type WardBranch,
  type WardHospital,
} from '../types';
import { useOptions } from '../useOptions';
import { ChoiceCards, type FieldErrors, WardFormDrawer, WardSelect } from './WardUi';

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
    ward: room?.ward_id ?? '',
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
    capacity: String(room?.capacity ?? 4),
    layout_rows: String(room?.layout_rows ?? 1),
    layout_columns: String(room?.layout_columns ?? 4),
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

  const wards = useOptions<Ward>(branchId ? `wards?branch_id=${branchId}&status=Active` : null);
  const wardOptions = wards.items.map((w) => ({
    value: w.id,
    label: w.ward_name,
    sublabel: w.ward_code,
  }));
  // The room's own ward stays visible even when it is inactive.
  if (
    room?.ward_id &&
    room.branch_id === branchId &&
    !wardOptions.some((o) => o.value === room.ward_id)
  ) {
    wardOptions.unshift({
      value: room.ward_id,
      label: room.ward_name ?? 'Current ward',
      sublabel: room.ward_code ?? '',
    });
  }
  const wardId = chosen.ward || (wardOptions.length === 1 ? wardOptions[0]!.value : '');

  const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);
  const capacity = whole(form.capacity);
  const rows = whole(form.layout_rows);
  const columns = whole(form.layout_columns);
  const bedCount = room?.bed_count ?? 0;

  const validate = () => {
    const errors: FieldErrors = {};
    if (!hospitalId) errors.hospital = 'Please select a hospital.';
    if (!branchId) errors.branch = 'Please select a branch.';
    if (!form.room_number.trim()) errors.room_number = 'Room number is required.';
    if (!wardId) errors.ward = 'Please select a ward.';
    if (!form.room_type) errors.room_type = 'Please select a room type.';
    if (!(capacity >= 1 && capacity <= 500)) {
      errors.capacity = 'Enter a capacity from 1 to 500 beds.';
    } else if (capacity < bedCount) {
      errors.capacity = `This room has ${bedCount} beds, so the capacity cannot be less than ${bedCount}.`;
    }
    if (!(rows >= 1 && rows <= 50)) errors.layout_rows = 'Enter 1 to 50 rows.';
    if (!(columns >= 1 && columns <= 50)) errors.layout_columns = 'Enter 1 to 50 columns.';
    else if (rows >= 1 && capacity >= 1 && rows * columns < capacity) {
      errors.layout_columns = `${rows} × ${columns} gives ${rows * columns} positions; the capacity needs ${capacity}.`;
    }
    return errors;
  };

  return (
    <WardFormDrawer
      icon={Hotel}
      title={room ? `Edit Room ${room.room_number}` : 'Add Room'}
      subtitle="Room number, type and where it is in the hospital."
      submitLabel={room ? 'Save Changes' : 'Create Room'}
      loadError={hospitals.error || branches.error || wards.error}
      notice={
        hasBeds ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
            This room has {room!.bed_count} bed{room!.bed_count === 1 ? '' : 's'}, so its hospital
            and branch are locked, and its capacity cannot go below {room!.bed_count}.
            {occupied &&
              ' While a patient is admitted it cannot be made inactive, and its layout can only grow.'}
          </div>
        ) : undefined
      }
      validate={validate}
      onSubmit={async () => {
        const body = {
          ...form,
          room_number: form.room_number.trim(),
          hospital_id: hospitalId,
          branch_id: branchId,
          ward_id: wardId,
          capacity,
          layout_rows: rows,
          layout_columns: columns,
        };
        if (room) await api.put(`rooms/${room.id}`, body);
        else await api.post('rooms', body);
        onSaved();
      }}
      onClose={onClose}
    >
      {({ id, field }) => (
        <>
          <FormDrawerSection icon={<MapPin size={13} />} title="Location">
            <div className="ui-form-grid">
              <FormDrawerField label="Hospital" required {...field('hospital')}>
                <WardSelect
                  id={id('hospital')}
                  label="Hospital"
                  value={hospitalId}
                  onChange={(v) => setChosen({ hospital: v, branch: '', ward: '' })}
                  options={hospitalOptions}
                  icon={<Building2 size={15} className="text-slate-400" />}
                  placeholder="Select hospital"
                  loading={hospitals.loading}
                  disabled={hasBeds}
                  emptyText="No active hospitals."
                />
              </FormDrawerField>
              <FormDrawerField label="Branch" required {...field('branch')}>
                <WardSelect
                  id={id('branch')}
                  label="Branch"
                  value={branchId}
                  onChange={(v) => setChosen((c) => ({ ...c, branch: v, ward: '' }))}
                  options={branchOptions}
                  icon={<Network size={15} className="text-slate-400" />}
                  placeholder={hospitalId ? 'Select branch' : 'Select a hospital first'}
                  loading={branches.loading}
                  disabled={hasBeds || !hospitalId}
                  emptyText="No active branches in this hospital."
                />
              </FormDrawerField>
              <FormDrawerField label="Ward" required {...field('ward')}>
                <WardSelect
                  id={id('ward')}
                  label="Ward"
                  value={wardId}
                  onChange={(v) => setChosen((c) => ({ ...c, ward: v }))}
                  options={wardOptions}
                  icon={<LayoutGrid size={15} className="text-slate-400" />}
                  placeholder={branchId ? 'Select ward' : 'Select a branch first'}
                  loading={wards.loading}
                  disabled={!branchId}
                  emptyText="No active wards in this branch. Add a ward first."
                />
              </FormDrawerField>
              <FormDrawerField
                label="Floor"
                icon={<Layers size={15} />}
                hint="Helps staff find the room."
                {...field('floor')}
              >
                <input
                  id={id('floor')}
                  className="ui-input"
                  value={form.floor}
                  maxLength={50}
                  placeholder="e.g. 1st Floor"
                  onChange={(e) => set({ floor: e.target.value })}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Tag size={13} />} title="Room details">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Room number"
                required
                icon={<Hash size={15} />}
                {...field('room_number')}
              >
                <input
                  id={id('room_number')}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('room_number').error)}
                  value={form.room_number}
                  maxLength={50}
                  placeholder="e.g. 101"
                  onChange={(e) => set({ room_number: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Room name"
                icon={<DoorOpen size={15} />}
                {...field('room_name')}
              >
                <input
                  id={id('room_name')}
                  className="ui-input"
                  value={form.room_name}
                  maxLength={100}
                  placeholder="e.g. Recovery Ward"
                  onChange={(e) => set({ room_name: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField label="Room type" required full {...field('room_type')}>
                <ChoiceCards
                  id={id('room_type')}
                  label="Room type"
                  value={form.room_type}
                  onChange={(v) => set({ room_type: v })}
                  options={ROOM_TYPES.map((t) => ({ value: t, label: t, ...ROOM_TYPE_INFO[t] }))}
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
                  placeholder="e.g. Near the nurses' station, with oxygen supply"
                  onChange={(e) => set({ description: e.target.value })}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Grid3x3 size={13} />} title="Capacity & bed layout">
            <div className="ui-form-grid sm:grid-cols-3!">
              <FormDrawerField
                label="Capacity"
                required
                hint="Most beds the room holds."
                {...field('capacity')}
              >
                <input
                  id={id('capacity')}
                  type="number"
                  inputMode="numeric"
                  min={Math.max(1, bedCount)}
                  max={500}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('capacity').error)}
                  value={form.capacity}
                  onChange={(e) => set({ capacity: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField label="Rows" required {...field('layout_rows')}>
                <input
                  id={id('layout_rows')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('layout_rows').error)}
                  value={form.layout_rows}
                  onChange={(e) => set({ layout_rows: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField label="Columns" required {...field('layout_columns')}>
                <input
                  id={id('layout_columns')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('layout_columns').error)}
                  value={form.layout_columns}
                  onChange={(e) => set({ layout_columns: e.target.value })}
                />
              </FormDrawerField>
            </div>
            <p className="mt-2 mb-0 text-xs text-slate-500">
              Beds are placed on a grid of rows and columns, like the room's floor plan.
              {rows >= 1 && columns >= 1 && ` This layout has ${rows * columns} positions.`}
            </p>
          </FormDrawerSection>

          <FormDrawerSection icon={<CircleCheck size={13} />} title="Status">
            <ChoiceCards
              label="Status"
              value={form.status}
              onChange={(v) => set({ status: v })}
              options={[
                {
                  value: 'Active',
                  label: 'Active',
                  text: 'Its beds can be booked.',
                  dot: '#22c55e',
                },
                {
                  value: 'Inactive',
                  label: 'Inactive',
                  text: occupied
                    ? 'Not while a patient is admitted.'
                    : 'Kept in the list, but no new bookings.',
                  dot: '#94a3b8',
                  disabled: occupied,
                },
              ]}
            />
          </FormDrawerSection>
        </>
      )}
    </WardFormDrawer>
  );
}
