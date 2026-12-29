import {
  BedDouble,
  CheckCircle2,
  CircleCheck,
  FileText,
  Grid3x3,
  Hash,
  Hotel,
  Shapes,
  Tag,
  Tags,
} from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import { cx } from '../../../components/ui/primitives';
import api from '../../../utils/api';
import { inBranch, useAdmissionLocation } from '../admissionLocation';
import { type Bed, type CatalogEntry, type Room, roomLabel } from '../types';
import { useOptions } from '../useOptions';
import { BedLayout } from './BedLayout';
import { ChoiceCards, type FieldErrors, WardFormDrawer, WardSelect } from './WardUi';

/** Create or edit a bed. Mount it only while open, so it always starts from `bed`. */
export default function BedModal({
  bed,
  branchBeds,
  onClose,
  onSaved,
}: {
  bed: Bed | null;
  /** Every bed of the Admission branch, as the page already lists them: not loaded again. */
  branchBeds?: Bed[];
  onClose: () => void;
  /** With the bed as the server sent it back (the list's row), or nothing on an older backend. */
  onSaved: (saved?: Bed) => void;
}) {
  // In the Admission pages, only rooms of the branch chosen there.
  const location = useAdmissionLocation();
  const rooms = useOptions<Room>(inBranch('rooms?status=Active', location));
  const types = useOptions<CatalogEntry>('bed-types');
  const tags = useOptions<CatalogEntry>('bed-tags');
  const [form, setForm] = useState({
    room_id: bed?.room_id ?? '',
    bed_number: bed?.bed_number ?? '',
    bed_name: bed?.bed_name ?? '',
    bed_type_id: bed?.bed_type_id ?? '',
    tag_ids: bed?.tags.map((t) => t.id) ?? [],
    description: bed?.description ?? '',
    status: bed?.status ?? 'Active',
  });
  const [cell, setCell] = useState<{ row: number; column: number } | null>(
    bed ? { row: bed.row_position, column: bed.column_position } : null,
  );
  const set = (change: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...change }));
  const occupied = bed?.occupancy === 'Occupied';

  // Every room offered is in the Admission branch, so the page's beds include the room's.
  const listed = location && branchBeds ? branchBeds : null;
  const loadedBeds = useOptions<Bed>(
    form.room_id && !listed ? `beds?room_id=${form.room_id}` : null,
  );
  const roomBeds = listed
    ? { items: listed.filter((b) => b.room_id === form.room_id), loading: false, error: '' }
    : loadedBeds;
  const roomOptions = rooms.items.map((r) => ({
    value: r.id,
    label: roomLabel(r),
    sublabel: [r.ward_name, r.branch_name, `${r.bed_count} of ${r.capacity} beds`]
      .filter(Boolean)
      .join(' · '),
    disabled: r.bed_count >= r.capacity && r.id !== bed?.room_id,
  }));
  // The bed's own room stays visible even when it is inactive.
  if (bed && !roomOptions.some((o) => o.value === bed.room_id)) {
    roomOptions.unshift({
      value: bed.room_id,
      label: roomLabel(bed),
      sublabel: bed.branch_name,
      disabled: false,
    });
  }
  const listedRoom = rooms.items.find((r) => r.id === form.room_id);
  const layout = listedRoom
    ? { rows: listedRoom.layout_rows, columns: listedRoom.layout_columns }
    : bed?.room_id === form.room_id
      ? { rows: bed.layout_rows, columns: bed.layout_columns }
      : null;

  // Until a position is picked, the first free one is offered.
  const taken = new Set(
    roomBeds.items
      .filter((b) => b.id !== bed?.id)
      .map((b) => `${b.row_position}:${b.column_position}`),
  );
  const takenBy = new Map(
    roomBeds.items
      .filter((b) => b.id !== bed?.id)
      .map((b) => [`${b.row_position}:${b.column_position}`, b.bed_number]),
  );
  const freeColumnsIn = (row: number) =>
    layout
      ? Array.from({ length: layout.columns }, (_, i) => i + 1).filter(
          (column) => !taken.has(`${row}:${column}`),
        )
      : [];
  let firstFree: { row: number; column: number } | null = null;
  if (layout && !roomBeds.loading) {
    for (let row = 1; row <= layout.rows && !firstFree; row++) {
      for (let column = 1; column <= layout.columns && !firstFree; column++) {
        if (!taken.has(`${row}:${column}`)) firstFree = { row, column };
      }
    }
  }
  const position =
    cell &&
    layout &&
    cell.row <= layout.rows &&
    cell.column <= layout.columns &&
    !taken.has(`${cell.row}:${cell.column}`)
      ? cell
      : firstFree;

  // Room type → bed types used in it → tags of the chosen bed type, as set up under Bed types.
  const roomType =
    listedRoom?.room_type ?? (bed?.room_id === form.room_id ? bed.room_type : undefined);
  const fitsRoom = (type: CatalogEntry, inType = roomType) =>
    !inType || !type.room_types || type.room_types.includes(inType);
  const selectedType = types.items.find((t) => t.id === form.bed_type_id);
  const typeMisfit = selectedType && !fitsRoom(selectedType) ? selectedType : undefined;
  const typeOptions = [
    { value: '', label: 'Not specified', sublabel: undefined },
    ...types.items
      .filter((t) => (t.status === 'Active' && fitsRoom(t)) || t.id === form.bed_type_id)
      .map((t) => ({
        value: t.id,
        label: !fitsRoom(t)
          ? `${t.name} (not used in ${roomType} rooms)`
          : t.status === 'Active'
            ? t.name
            : `${t.name} (inactive)`,
        sublabel: t.description ?? undefined,
      })),
  ];
  const allowedTags = (typeId: string) =>
    types.items.find((t) => t.id === typeId)?.tag_ids ?? tags.items.map((t) => t.id);
  // Tags the bed already has stay listed, so they can be taken off.
  const tagChoices = selectedType
    ? tags.items.filter(
        (t) =>
          form.tag_ids.includes(t.id) ||
          (t.status === 'Active' && allowedTags(selectedType.id).includes(t.id)),
      )
    : tags.items.filter((t) => form.tag_ids.includes(t.id));
  const tagMisfits = selectedType
    ? tagChoices.filter(
        (t) => form.tag_ids.includes(t.id) && !allowedTags(selectedType.id).includes(t.id),
      )
    : [];
  /** A new bed type keeps only the tags it allows. */
  const changeType = (typeId: string) => {
    const allowed = typeId ? allowedTags(typeId) : [];
    set({ bed_type_id: typeId, tag_ids: form.tag_ids.filter((t) => allowed.includes(t)) });
  };
  /** A new room keeps the bed type only if it is used in the new room's type. */
  const changeRoom = (roomId: string) => {
    const newType = rooms.items.find((r) => r.id === roomId)?.room_type;
    set({ room_id: roomId });
    if (selectedType && !fitsRoom(selectedType, newType)) {
      set({ bed_type_id: '', tag_ids: [] });
    }
  };
  const toggleTag = (id: string) =>
    set({
      tag_ids: form.tag_ids.includes(id)
        ? form.tag_ids.filter((t) => t !== id)
        : [...form.tag_ids, id],
    });

  const validate = () => {
    const errors: FieldErrors = {};
    if (!form.room_id) errors.room = 'Please select a room.';
    if (!form.bed_number.trim()) errors.bed_number = 'Bed number is required.';
    if (typeMisfit) {
      errors.bed_type = `${typeMisfit.name} beds are not used in ${roomType} rooms. Please select another bed type.`;
    }
    if (tagMisfits.length > 0) {
      errors.tags = `Not used with ${selectedType?.name} beds: ${tagMisfits.map((t) => t.name).join(', ')}. Take them off.`;
    } else if (!selectedType && form.tag_ids.length > 0) {
      errors.tags = 'Please select a bed type before adding bed tags.';
    }
    if (form.room_id && layout && !position) {
      errors.position = 'This room has no free position. Enlarge its layout first.';
    }
    return errors;
  };

  return (
    <WardFormDrawer
      icon={BedDouble}
      title={bed ? `Edit Bed ${bed.bed_number}` : 'Add Bed'}
      subtitle="Beds can be added to active rooms, up to each room's capacity."
      submitLabel={bed ? 'Save Changes' : 'Create Bed'}
      loadError={rooms.error || types.error || tags.error || roomBeds.error}
      notice={
        occupied ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-blue-800">
            A patient is in this bed, so its room is locked and it stays Active. Transfer or
            discharge the patient to free it.
          </div>
        ) : undefined
      }
      validate={validate}
      onSubmit={async () => {
        const body = {
          room_id: form.room_id,
          bed_number: form.bed_number.trim(),
          bed_name: form.bed_name,
          bed_type_id: form.bed_type_id || null,
          tag_ids: form.tag_ids,
          row_position: position?.row,
          column_position: position?.column,
          description: form.description,
          status: form.status,
        };
        const res = bed
          ? await api.put<Bed>(`beds/${bed.id}`, body)
          : await api.post<Bed>('beds', body);
        onSaved(res.data);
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
                  listedRoom
                    ? [
                        listedRoom.hospital_name ?? 'Unknown hospital',
                        listedRoom.branch_name,
                        listedRoom.ward_name,
                        listedRoom.floor,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Full rooms cannot be chosen.'
                }
                {...field('room')}
              >
                <WardSelect
                  id={id('room')}
                  label="Room"
                  value={form.room_id}
                  onChange={(v) => {
                    changeRoom(v);
                    setCell(null);
                  }}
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
                hint="Unique in the room."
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
                label="Bed name"
                icon={<BedDouble size={15} />}
                {...field('bed_name')}
              >
                <input
                  id={id('bed_name')}
                  className="ui-input"
                  value={form.bed_name}
                  maxLength={100}
                  placeholder="e.g. Window bed"
                  onChange={(e) => set({ bed_name: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Bed type"
                hint={
                  roomType
                    ? `Bed types used in ${roomType} rooms. Set up under Bed types.`
                    : 'Select a room first to see the bed types used in it.'
                }
                {...field('bed_type')}
              >
                <WardSelect
                  id={id('bed_type')}
                  label="Bed type"
                  value={form.bed_type_id}
                  onChange={changeType}
                  options={typeOptions}
                  icon={<Shapes size={15} className="text-slate-400" />}
                  placeholder="Select type"
                  loading={types.loading}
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
                  rows={2}
                  value={form.description}
                  maxLength={1000}
                  placeholder="e.g. Side rails, near the nurses' station"
                  onChange={(e) => set({ description: e.target.value })}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Tags size={13} />} title="Bed tags">
            {selectedType && (
              <p className="mt-0 mb-2 text-xs text-slate-500">
                Tags used with {selectedType.name} beds. A bed can have several. Which tags a bed
                type allows is set under Bed types.
              </p>
            )}
            {field('tags').error && (
              <p id={id('tags')} role="alert" className="mt-0 mb-2 text-xs text-rose-600">
                {field('tags').error}
              </p>
            )}
            {tags.loading || types.loading ? (
              <p className="m-0 text-[13px] text-slate-500">Loading…</p>
            ) : !selectedType && tagChoices.length === 0 ? (
              <p className="m-0 text-[13px] text-slate-500">Choose a bed type to see its tags.</p>
            ) : tagChoices.length === 0 ? (
              <p className="m-0 text-[13px] text-slate-500">
                No tags are used with {selectedType?.name} beds. Add them under Bed types.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Bed tags">
                {tagChoices.map((t) => {
                  const on = form.tag_ids.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={on}
                      title={t.description ?? undefined}
                      className={cx(
                        'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium',
                        on
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                      )}
                      onClick={() => toggleTag(t.id)}
                    >
                      {on && <CheckCircle2 size={12} aria-hidden="true" />}
                      {t.name}
                      {t.status !== 'Active' && ' (inactive)'}
                    </button>
                  );
                })}
              </div>
            )}
          </FormDrawerSection>

          <FormDrawerSection icon={<Grid3x3 size={13} />} title="Position in the room">
            {!form.room_id ? (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-[13px] text-slate-500">
                <Grid3x3 size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                Select a room above to place the bed on the room&apos;s floor plan.
              </div>
            ) : !layout || roomBeds.loading ? (
              <p className="m-0 text-[13px] text-slate-500">Loading the room&apos;s floor plan…</p>
            ) : (
              <div id={id('position')} tabIndex={-1} className="space-y-4">
                {field('position').error && (
                  <p role="alert" className="m-0 text-xs font-medium text-rose-600">
                    {field('position').error}
                  </p>
                )}
                <div className="ui-form-grid">
                  <FormDrawerField label="Row" required htmlFor={id('row')}>
                    <WardSelect
                      id={id('row')}
                      label="Row"
                      value={position ? String(position.row) : ''}
                      onChange={(v) => {
                        const row = Number(v);
                        const keep = position && !taken.has(`${row}:${position.column}`);
                        const column = keep
                          ? position.column
                          : (freeColumnsIn(row)[0] ?? position?.column ?? 1);
                        setCell({ row, column });
                      }}
                      options={Array.from({ length: layout.rows }, (_, i) => {
                        const free = freeColumnsIn(i + 1).length;
                        return {
                          value: String(i + 1),
                          label: `Row ${i + 1}`,
                          sublabel: free ? `${free} free` : 'Full',
                          disabled: free === 0,
                        };
                      })}
                      placeholder="Select row"
                    />
                  </FormDrawerField>
                  <FormDrawerField label="Column" required htmlFor={id('column')}>
                    <WardSelect
                      id={id('column')}
                      label="Column"
                      value={position ? String(position.column) : ''}
                      onChange={(v) =>
                        position && setCell({ row: position.row, column: Number(v) })
                      }
                      options={Array.from({ length: layout.columns }, (_, i) => {
                        const holder = position && takenBy.get(`${position.row}:${i + 1}`);
                        return {
                          value: String(i + 1),
                          label: `Column ${i + 1}`,
                          sublabel: holder ? `Bed ${holder} is here` : 'Free',
                          disabled: Boolean(holder),
                        };
                      })}
                      placeholder="Select column"
                      disabled={!position}
                    />
                  </FormDrawerField>
                </div>
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-slate-700">Floor plan</span>
                    <span className="text-xs text-slate-500">
                      {layout.rows} × {layout.columns} · or click a free spot
                    </span>
                  </div>
                  <BedLayout
                    label="Floor plan of the room"
                    rows={layout.rows}
                    columns={layout.columns}
                    beds={roomBeds.items}
                    mode="pick-cell"
                    ownBedId={bed?.id}
                    placingLabel={form.bed_number.trim() || 'This bed'}
                    selectedCell={position}
                    onPickCell={(row, column) => setCell({ row, column })}
                  />
                </div>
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
                  text: 'In use. It is Available or Occupied depending on admissions.',
                  dot: '#22c55e',
                },
                {
                  value: 'Inactive',
                  label: 'Inactive',
                  text: occupied
                    ? 'Not while a patient is in it.'
                    : 'Out of service, e.g. for maintenance. No admissions.',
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
