import {
  BedDouble,
  Building2,
  CircleCheck,
  DoorOpen,
  Grid3x3,
  Hash,
  Hotel,
  Layers,
  LayoutGrid,
  Lock,
  MapPin,
  Network,
  Tag,
} from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import api from '../../../utils/api';
import { ADMISSION_LOCATION_HINT, useAdmissionLocation } from '../admissionLocation';
import { useAutoCode } from '../autoCode';
import { type Layout, layoutsFor, pickLayout, ROOM_TYPE_RULES } from '../roomLayout';
import {
  type Bed,
  type CatalogEntry,
  type Room,
  ROOM_TYPE_INFO,
  ROOM_TYPES,
  type RoomType,
  type Ward,
  type WardBranch,
  type WardHospital,
} from '../types';
import { useOptions } from '../useOptions';
import { BedLayout } from './BedLayout';
import { ChoiceCards, type FieldErrors, WardFormDrawer, WardSelect } from './WardUi';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const layoutKey = (l: Layout) => `${l.rows}x${l.columns}`;

/** Create or edit a room. Mount it only while open, so it always starts from `room`. */
export default function RoomModal({
  room,
  branchRooms: listedRooms,
  onClose,
  onSaved,
}: {
  room: Room | null;
  /** Every room of the Admission branch, as the page already lists them: not loaded again. */
  branchRooms?: Room[];
  onClose: () => void;
  /** With the room as the server sent it back (the list's row), or nothing on an older backend. */
  onSaved: (saved?: Room) => void;
}) {
  // In the Admission pages the hospital and branch are the ones chosen there, and fixed.
  const location = useAdmissionLocation();
  const locationFixed = Boolean(location);
  const [chosen, setChosen] = useState({
    hospital: room?.hospital_id ?? location?.hospitalId ?? '',
    branch: room?.branch_id ?? location?.branchId ?? '',
    ward: room?.ward_id ?? '',
  });
  // A fixed hospital and branch are shown from the Admission choice, so neither list is loaded.
  const hospitals = useOptions<WardHospital>(locationFixed ? null : 'rooms/hospitals');

  const hospitalOptions = location
    ? [{ value: location.hospitalId, label: location.hospitalName, sublabel: undefined }]
    : hospitals.items.map((h) => ({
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
    hospitalId && !locationFixed ? `rooms/branches?hospital_id=${hospitalId}` : null,
  );
  const initialType: RoomType | '' = room?.room_type ?? '';
  const [form, setForm] = useState({
    room_name: room?.room_name ?? '',
    room_type: initialType,
    floor: room?.floor ?? '',
    capacity: room ? String(room.capacity) : '',
    status: room?.status ?? 'Active',
  });
  const set = (change: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...change }));
  /** The layout picked by hand; until then the saved one, or a suggested one, is used. */
  const [layoutChoice, setLayoutChoice] = useState<Layout | null>(null);

  const branchOptions = location
    ? [
        {
          value: location.branchId,
          label: location.branchName,
          sublabel: location.branchCode ?? undefined,
        },
      ]
    : branches.items.map((b) => ({
        value: b.id,
        label: b.name,
        sublabel: b.branch_code ?? undefined,
      }));
  if (room?.hospital_id === hospitalId && !branchOptions.some((o) => o.value === room.branch_id)) {
    branchOptions.unshift({ value: room.branch_id, label: room.branch_name, sublabel: undefined });
  }
  const branchId = chosen.branch || (branchOptions.length === 1 ? branchOptions[0]!.value : '');
  const bedCount = room?.bed_count ?? 0;

  // A new room's number follows its name, skipping the numbers the branch already uses.
  const listed = listedRooms && location?.branchId === branchId ? listedRooms : null;
  const branchRooms = useOptions<Room>(branchId && !listed ? `rooms?branch_id=${branchId}` : null);
  const auto = useAutoCode(
    room?.room_number ?? null,
    form.room_name,
    (listed ?? branchRooms.items).filter((r) => r.id !== room?.id).map((r) => r.room_number),
  );
  const roomNumber = auto.code;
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

  // Where the room's beds are, so no layout leaves one of them out.
  const roomBeds = useOptions<Bed>(room && bedCount > 0 ? `beds?room_id=${room.id}` : null);
  // A room keeps only room types that its beds' bed types are used in.
  const bedTypes = useOptions<CatalogEntry>(room && bedCount > 0 ? 'bed-types' : null);
  const typesNotFor = (roomType: RoomType) => [
    ...new Set(
      roomBeds.items
        .map((b) => bedTypes.items.find((t) => t.id === b.bed_type_id))
        .filter((t) => t?.room_types && !t.room_types.includes(roomType))
        .map((t) => t!.name),
    ),
  ];
  const maxRow = Math.max(0, ...roomBeds.items.map((b) => b.row_position));
  const maxColumn = Math.max(0, ...roomBeds.items.map((b) => b.column_position));

  const roomType: RoomType | null = form.room_type === '' ? null : form.room_type;
  const rule = roomType ? ROOM_TYPE_RULES[roomType] : null;
  const fixed = rule !== null && rule.minCapacity === rule.maxCapacity;
  const capacity = /^\d+$/.test(form.capacity.trim()) ? Number(form.capacity) : NaN;
  const capacityOk = rule !== null && capacity >= rule.minCapacity && capacity <= rule.maxCapacity;
  const savedLayout = room ? { rows: room.layout_rows, columns: room.layout_columns } : null;
  const layouts = capacityOk ? layoutsFor(capacity) : [];
  const layout = capacityOk
    ? pickLayout(capacity, layoutChoice ?? savedLayout, maxRow, maxColumn)
    : null;
  // Rooms saved before layouts had to match their capacity get a matching one.
  const savedMismatch =
    room !== null &&
    layout !== null &&
    (room.layout_rows !== layout.rows || room.layout_columns !== layout.columns) &&
    layoutChoice === null;

  /** A new room type brings its own capacity: 1 bed for a private room, its usual size otherwise. */
  const changeType = (type: RoomType) => {
    const next = ROOM_TYPE_RULES[type];
    const keep =
      capacity >= next.minCapacity &&
      capacity <= next.maxCapacity &&
      form.room_type !== 'Private' &&
      type !== 'Private';
    set({
      room_type: type,
      ...(keep
        ? {}
        : {
            capacity: String(
              Math.min(next.maxCapacity, Math.max(next.suggested, bedCount, next.minCapacity)),
            ),
          }),
    });
    if (!keep) setLayoutChoice(null);
  };

  const validate = () => {
    const errors: FieldErrors = {};
    if (!hospitalId) errors.hospital = 'Please select a hospital.';
    if (!branchId) errors.branch = 'Please select a branch.';
    if (!roomNumber.trim()) errors.room_number = 'Room number is required.';
    else if (auto.taken) errors.room_number = 'Another room in this branch has this number.';
    if (!wardId) errors.ward = 'Please select a ward.';
    if (!form.floor.trim()) errors.floor = 'Floor is required.';
    if (!rule) {
      errors.room_type = 'Please select a room type.';
    } else if (!capacityOk) {
      errors.capacity = `Enter a capacity from ${rule.minCapacity} to ${rule.maxCapacity} beds.`;
    } else if (capacity < bedCount) {
      errors.capacity = `This room has ${bedCount} beds, so the capacity cannot be less than ${bedCount}.`;
    } else if (!layout) {
      errors.layout = layouts.length
        ? `No layout for ${capacity} beds keeps every bed where it is. Move the beds first.`
        : `${capacity} beds cannot be set out in rows of up to 50. Choose another capacity.`;
    }
    return errors;
  };

  const layoutOptions = layouts.map((l) => {
    const leavesBedOut = l.rows < maxRow || l.columns < maxColumn;
    return {
      value: layoutKey(l),
      label: `${l.rows} × ${l.columns}`,
      text: leavesBedOut
        ? 'A bed would be outside it.'
        : `${plural(l.rows, 'row')} of ${plural(l.columns, 'bed')}`,
      dot: '#0d9488',
      disabled: leavesBedOut,
    };
  });

  return (
    <WardFormDrawer
      icon={Hotel}
      title={room ? `Edit Room ${room.room_number}` : 'Add Room'}
      subtitle="Room number, type and where it is in the hospital."
      submitLabel={room ? 'Save Changes' : 'Create Room'}
      loadError={
        hospitals.error || branches.error || wards.error || roomBeds.error || bedTypes.error
      }
      notice={
        bedCount > 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
            This room has {plural(bedCount, 'bed')}, so its hospital and branch are locked, its
            capacity cannot go below {bedCount}, and its layout must keep every bed where it is.
            {occupied && ' While a patient is admitted it cannot be made inactive.'}
          </div>
        ) : undefined
      }
      validate={validate}
      onSubmit={async () => {
        const body = {
          ...form,
          room_number: roomNumber.trim(),
          floor: form.floor.trim(),
          hospital_id: hospitalId,
          branch_id: branchId,
          ward_id: wardId,
          capacity,
          layout_rows: layout?.rows,
          layout_columns: layout?.columns,
        };
        const res = room
          ? await api.put<Room>(`rooms/${room.id}`, body)
          : await api.post<Room>('rooms', body);
        onSaved(res.data);
      }}
      onClose={onClose}
    >
      {({ id, field }) => (
        <>
          <FormDrawerSection icon={<MapPin size={13} />} title="Location">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Hospital"
                required
                hint={locationFixed ? ADMISSION_LOCATION_HINT : undefined}
                {...field('hospital')}
              >
                <WardSelect
                  id={id('hospital')}
                  label="Hospital"
                  value={hospitalId}
                  onChange={(v) => setChosen({ hospital: v, branch: '', ward: '' })}
                  options={hospitalOptions}
                  icon={<Building2 size={15} className="text-slate-400" />}
                  placeholder="Select hospital"
                  loading={hospitals.loading}
                  disabled={bedCount > 0 || locationFixed}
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
                  disabled={bedCount > 0 || locationFixed || !hospitalId}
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
                required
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
                hint={
                  auto.own
                    ? 'Unique in the branch.'
                    : 'Filled in from the room name. Type to use your own.'
                }
                {...field('room_number')}
              >
                <input
                  id={id('room_number')}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('room_number').error)}
                  value={roomNumber}
                  maxLength={50}
                  placeholder="e.g. 101"
                  onChange={(e) => auto.type(e.target.value)}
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
              <FormDrawerField
                label="Room type"
                required
                full
                hint="The type sets how many beds the room can hold."
                {...field('room_type')}
              >
                <ChoiceCards
                  id={id('room_type')}
                  label="Room type"
                  value={form.room_type}
                  onChange={changeType}
                  options={ROOM_TYPES.map((t) => {
                    const max = ROOM_TYPE_RULES[t].maxCapacity;
                    const misfits = t === room?.room_type ? [] : typesNotFor(t);
                    const why =
                      bedCount > max
                        ? `Not with ${bedCount} beds: it holds at most ${max}.`
                        : misfits.length > 0
                          ? `Not with its ${misfits.join(', ')} beds. See Bed types.`
                          : null;
                    return why
                      ? {
                          value: t,
                          label: t,
                          dot: ROOM_TYPE_INFO[t].dot,
                          text: why,
                          disabled: true,
                        }
                      : { value: t, label: t, ...ROOM_TYPE_INFO[t] };
                  })}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Grid3x3 size={13} />} title="Capacity & bed layout">
            {!rule ? (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-[13px] text-slate-500">
                <Grid3x3 size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                Select a room type above to set the capacity and bed layout.
              </div>
            ) : (
              <div className="space-y-4">
                {fixed ? (
                  <div className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-[13px] text-teal-900">
                    <Lock size={16} className="shrink-0 text-teal-600" aria-hidden="true" />
                    <div>
                      <div className="font-semibold">1 bed · 1 row × 1 column</div>
                      <div className="text-xs text-teal-700">
                        A {roomType} room always holds a single bed, so no more beds can be added.
                      </div>
                    </div>
                  </div>
                ) : (
                  <FormDrawerField
                    label="Capacity"
                    required
                    icon={<BedDouble size={15} />}
                    hint={`${rule.minCapacity}–${rule.maxCapacity} beds for a ${roomType} room, e.g. ${rule.examples.join(', ')}.`}
                    {...field('capacity')}
                  >
                    <input
                      id={id('capacity')}
                      type="number"
                      inputMode="numeric"
                      min={Math.max(rule.minCapacity, bedCount)}
                      max={rule.maxCapacity}
                      className="ui-input"
                      aria-required="true"
                      aria-invalid={Boolean(field('capacity').error)}
                      value={form.capacity}
                      onChange={(e) => {
                        set({ capacity: e.target.value });
                        setLayoutChoice(null);
                      }}
                    />
                  </FormDrawerField>
                )}

                {!fixed && capacityOk && layoutOptions.length > 0 && (
                  <FormDrawerField
                    label="Bed layout (rows × columns)"
                    required
                    full
                    hint={`Each layout has exactly ${plural(capacity, 'position')}, one per bed.`}
                    {...field('layout')}
                  >
                    {layoutOptions.length <= 6 ? (
                      <ChoiceCards
                        id={id('layout')}
                        label="Bed layout"
                        value={layout ? layoutKey(layout) : ''}
                        onChange={(v) => {
                          const [rows, columns] = v.split('x').map(Number);
                          setLayoutChoice({ rows: rows!, columns: columns! });
                        }}
                        options={layoutOptions}
                      />
                    ) : (
                      <WardSelect
                        id={id('layout')}
                        label="Bed layout"
                        value={layout ? layoutKey(layout) : ''}
                        onChange={(v) => {
                          const [rows, columns] = v.split('x').map(Number);
                          setLayoutChoice({ rows: rows!, columns: columns! });
                        }}
                        options={layoutOptions.map((o) => ({
                          value: o.value,
                          label: o.label,
                          sublabel: o.text,
                          disabled: o.disabled,
                        }))}
                        icon={<Grid3x3 size={15} className="text-slate-400" />}
                        placeholder="Select layout"
                      />
                    )}
                  </FormDrawerField>
                )}
                {field('layout').error && (fixed || layoutOptions.length === 0) && (
                  <p role="alert" className="m-0 text-xs font-medium text-rose-600">
                    {field('layout').error}
                  </p>
                )}

                {savedMismatch && room && layout && (
                  <p className="m-0 text-xs text-amber-700">
                    The saved layout ({room.layout_rows} × {room.layout_columns}) did not match the
                    capacity of {room.capacity}; it is set to {layout.rows} × {layout.columns} when
                    you save.
                  </p>
                )}

                {layout && layout.rows * layout.columns <= 60 && (
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-slate-700">
                        Floor plan preview
                      </span>
                      <span className="text-xs text-slate-500">
                        {plural(layout.rows, 'row')} × {plural(layout.columns, 'column')}
                        {bedCount > 0 && ` · ${plural(bedCount, 'bed')} placed`}
                      </span>
                    </div>
                    <BedLayout
                      label="Floor plan preview"
                      rows={layout.rows}
                      columns={layout.columns}
                      beds={roomBeds.items}
                    />
                  </div>
                )}
              </div>
            )}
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
