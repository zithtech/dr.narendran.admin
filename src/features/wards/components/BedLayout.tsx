import { BedDouble, Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from '../../../components/ui/primitives';
import type { Bed } from '../types';

type CellState = 'available' | 'occupied' | 'inactive' | 'empty';

const CELL_STYLE: Record<CellState, string> = {
  available: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  occupied: 'border-blue-200 bg-blue-50 text-blue-800',
  inactive: 'border-slate-200 bg-slate-100 text-slate-500',
  empty: 'border-dashed border-slate-300 bg-white text-slate-400',
};

const STATE_TEXT: Record<CellState, string> = {
  available: 'Available',
  occupied: 'Occupied',
  inactive: 'Inactive',
  empty: 'Empty position',
};

/** The look of the bed being placed, and of the bed picked for a patient. */
const CHOSEN = 'border-teal-600 bg-teal-600 text-white shadow-sm';
const TAKEN = 'border-slate-200 bg-slate-100 text-slate-500';

/** A bed that cannot take anyone counts as inactive, whatever the reason. */
function stateOf(bed: Bed): CellState {
  if (bed.occupancy === 'Occupied') return 'occupied';
  if (bed.status !== 'Active') return 'inactive';
  return 'available';
}

function Legend({ items }: { items: [style: string, text: string][] }) {
  return (
    <ul className="m-0 mt-3 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[11px] text-slate-500">
      {items.map(([style, text]) => (
        <li key={text} className="flex items-center gap-1.5">
          <span className={cx('h-3 w-3 rounded border', style)} aria-hidden="true" />
          {text}
        </li>
      ))}
    </ul>
  );
}

/**
 * The beds of a room on its rows × columns layout, as on the Bahmni ward layout.
 *
 * - `view`: shows where each bed is and whether it is free.
 * - `pick-bed`: free beds are buttons, for choosing a bed to admit or move a patient to.
 * - `pick-cell`: free positions are buttons, for placing a bed.
 */
export function BedLayout({
  label,
  rows,
  columns,
  beds,
  mode = 'view',
  selectedBedId,
  onPickBed,
  keepBedId,
  selectedCell,
  onPickCell,
  ownBedId,
  placingLabel = 'This bed',
  noteOf,
  matches,
}: {
  label: string;
  rows: number;
  columns: number;
  beds: Bed[];
  mode?: 'view' | 'pick-bed' | 'pick-cell';
  selectedBedId?: string | undefined;
  onPickBed?: ((bed: Bed) => void) | undefined;
  /** In `pick-bed`, the patient's own bed: it can be chosen although it is occupied. */
  keepBedId?: string | null | undefined;
  selectedCell?: { row: number; column: number } | null | undefined;
  onPickCell?: ((row: number, column: number) => void) | undefined;
  /** The bed being edited: its own position counts as free. */
  ownBedId?: string | undefined;
  /** In `pick-cell`, what to call the bed being placed, e.g. its number. */
  placingLabel?: string | undefined;
  /** Extra line under a bed, e.g. the patient in it. */
  noteOf?: ((bed: Bed) => string | undefined) | undefined;
  /** In `pick-bed`, whether a bed matches what is looked for; others are dimmed. */
  matches?: ((bed: Bed) => boolean) | undefined;
}) {
  const at = new Map(beds.map((b) => [`${b.row_position}:${b.column_position}`, b]));
  const outside = beds.filter((b) => b.row_position > rows || b.column_position > columns);
  const placing = mode === 'pick-cell';

  const cells: ReactNode[] = [];
  for (let row = 1; row <= rows; row++) {
    cells.push(
      <div
        key={`row-${row}`}
        className="flex items-center justify-end pr-1 text-[11px] font-medium text-slate-400"
        aria-hidden="true"
      >
        Row {row}
      </div>,
    );
    for (let column = 1; column <= columns; column++) {
      const found = at.get(`${row}:${column}`);
      // The bed being edited does not block its own position.
      const bed = found && found.id !== ownBedId ? found : undefined;
      const state: CellState = bed ? stateOf(bed) : 'empty';
      const position = `row ${row}, column ${column}`;
      const kept = bed !== undefined && bed.id === keepBedId;
      const selected = placing
        ? selectedCell?.row === row && selectedCell.column === column
        : bed !== undefined && bed.id === selectedBedId;
      const pickable = placing
        ? !bed
        : mode === 'pick-bed' && bed !== undefined && (bed.bookable || kept);
      const note = bed ? noteOf?.(bed) : undefined;
      const unmatched = mode === 'pick-bed' && bed !== undefined && matches?.(bed) === false;

      let body: ReactNode;
      let name: string;
      let style: string;
      if (placing && selected) {
        name = `${placingLabel}: ${position}`;
        style = CHOSEN;
        body = (
          <>
            <span className="flex items-center gap-1 font-semibold">
              <BedDouble size={14} aria-hidden="true" /> {placingLabel}
            </span>
            <span className="flex items-center gap-1 text-[11px] opacity-90">
              <Check size={12} aria-hidden="true" /> Placed here
            </span>
          </>
        );
      } else if (placing && !bed) {
        name = `Place here: ${position}`;
        style = cx(
          CELL_STYLE.empty,
          'group hover:border-teal-400 hover:bg-teal-50 hover:text-teal-700',
        );
        body = (
          <span className="flex items-center gap-1 text-[11px] font-medium">
            <Plus size={13} aria-hidden="true" /> Free
          </span>
        );
      } else if (placing && bed) {
        name = `Bed ${bed.bed_number} is here: ${position}`;
        style = TAKEN;
        body = (
          <>
            <span className="flex items-center gap-1 font-semibold">
              <BedDouble size={13} aria-hidden="true" /> {bed.bed_number}
            </span>
            <span className="text-[11px]">Taken</span>
          </>
        );
      } else if (bed) {
        name = [
          `Bed ${bed.bed_number}`,
          STATE_TEXT[state],
          bed.bed_type,
          ...bed.tags.map((t) => t.name),
          note,
          unmatched && 'not matching the filter',
          position,
        ]
          .filter(Boolean)
          .join(', ');
        style = selected ? CHOSEN : CELL_STYLE[state];
        body = (
          <>
            <span className="flex items-center gap-1 font-semibold">
              <BedDouble size={13} aria-hidden="true" /> {bed.bed_number}
              {selected && <Check size={13} className="ml-auto" aria-hidden="true" />}
            </span>
            <span className="block truncate text-[11px] opacity-80">
              {bed.bed_type ?? STATE_TEXT[state]}
            </span>
            {bed.tags.length > 0 && (
              <span className="block truncate text-[10px] opacity-70">
                {bed.tags.map((t) => t.name).join(', ')}
              </span>
            )}
            {note && <span className="block truncate text-[10px] font-medium">{note}</span>}
          </>
        );
      } else {
        name = `${STATE_TEXT.empty}: ${position}`;
        style = CELL_STYLE.empty;
        body = <span className="text-[11px]">Empty</span>;
      }

      const className = cx(
        'flex min-h-[4.25rem] flex-col items-start justify-center gap-0.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors',
        style,
        pickable &&
          'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600',
        pickable && !selected && !placing && 'hover:border-teal-400',
        mode === 'pick-bed' && !pickable && 'opacity-60',
        pickable && unmatched && !selected && 'opacity-40',
      );

      cells.push(
        pickable ? (
          <button
            key={position}
            type="button"
            className={className}
            aria-label={name}
            aria-pressed={selected}
            onClick={() => (placing ? onPickCell?.(row, column) : bed && onPickBed?.(bed))}
          >
            {body}
          </button>
        ) : (
          <div key={position} className={className} role="img" aria-label={name} title={name}>
            {body}
          </div>
        ),
      );
    }
  }

  const legend: [string, string][] = placing
    ? [
        [CHOSEN, placingLabel],
        [CELL_STYLE.empty, 'Free'],
        [TAKEN, 'Taken by another bed'],
      ]
    : mode === 'pick-bed'
      ? [
          [CHOSEN, 'Selected'],
          [CELL_STYLE.available, 'Available'],
          [CELL_STYLE.occupied, 'Occupied'],
          [CELL_STYLE.inactive, 'Inactive'],
        ]
      : (['available', 'occupied', 'inactive', 'empty'] as const).map((s) => [
          CELL_STYLE[s],
          STATE_TEXT[s],
        ]);

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div
          role="group"
          aria-label={label}
          className="grid gap-2"
          style={{ gridTemplateColumns: `auto repeat(${columns}, minmax(5rem, 1fr))` }}
        >
          <div aria-hidden="true" />
          {Array.from({ length: columns }, (_, i) => (
            <div
              key={`col-${i}`}
              className="text-center text-[11px] font-medium text-slate-400"
              aria-hidden="true"
            >
              Column {i + 1}
            </div>
          ))}
          {cells}
        </div>
      </div>
      <Legend items={legend} />
      {outside.length > 0 && (
        <p className="mt-2 mb-0 text-xs text-amber-700">
          Outside the layout: {outside.map((b) => b.bed_number).join(', ')}. Edit these beds to give
          them a position.
        </p>
      )}
    </div>
  );
}
