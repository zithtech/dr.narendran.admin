import { Empty, Spin } from 'antd';
import { GripVertical, PackageOpen, Plus, X } from 'lucide-react';
import { type DragEvent, type MouseEvent, type ReactNode, useState } from 'react';

import type { Medicine } from '../types/pharmacy';
import { cx } from './ui/primitives';

type Box = 'available' | 'package';

interface MedicineDragDropPickerProps {
  /** Medicines matching the search and filters, including ones already added. */
  medicines: Medicine[];
  /** Medicines in the package, in the order they were added. */
  selected: Medicine[];
  loading: boolean;
  /** Shown in the left box when nothing matches. */
  emptyText: string;
  onAdd: (ids: string[]) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

const joined = (...parts: (string | number | null | undefined)[]) =>
  parts.filter((p) => p != null && p !== '').join(' · ');

function MedicineDetails({ medicine: m }: { medicine: Medicine }) {
  const strength = [m.strength, m.strength_unit].filter(Boolean).join(' ');
  const price = m.final_price ?? m.mrp;
  const makers = joined(m.generic_name && `Generic: ${m.generic_name}`, m.manufacturer);
  const kind = joined(m.therapeutic_category, m.medicine_code);
  return (
    <>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold break-words text-slate-900">{m.medicine_name}</div>
        {makers && <div className="truncate text-[11px] text-slate-500" title={makers}>{makers}</div>}
        {kind && <div className="truncate text-[11px] text-slate-500" title={kind}>{kind}</div>}
      </div>
      <div className="shrink-0 text-right text-[11px]">
        <div className="font-semibold text-blue-700">{joined(m.dosage_form, strength)}</div>
        {price != null && (
          <div className="font-semibold text-slate-900 tabular-nums">₹{Number(price).toFixed(2)}</div>
        )}
        {m.status === 'Inactive' && <div className="font-semibold text-rose-600">Inactive</div>}
      </div>
    </>
  );
}

/** The row's button disappears with it, so keyboard focus moves on to a neighbour. */
function focusNeighbour(e: MouseEvent<HTMLButtonElement>) {
  const row = e.currentTarget.closest('li');
  const next = row?.nextElementSibling ?? row?.previousElementSibling;
  next?.querySelector('button')?.focus({ preventScroll: true });
}

/**
 * Two boxes: the pharmacy's medicines on the left, the package on the right.
 * Every move also has a button, for keyboards and touch screens.
 */
export default function MedicineDragDropPicker({
  medicines,
  selected,
  loading,
  emptyText,
  onAdd,
  onRemove,
  onClear,
}: MedicineDragDropPickerProps) {
  const [dragged, setDragged] = useState<{ id: string; from: Box } | null>(null);
  const [over, setOver] = useState<Box | null>(null);

  const selectedIds = new Set(selected.map((m) => m.id));
  const available = medicines.filter((m) => !selectedIds.has(m.id));

  const endDrag = () => {
    setDragged(null);
    setOver(null);
  };

  /** Handlers for a box that takes medicines dragged from the other one. */
  const dropTarget = (box: Box) => {
    const accepts = dragged !== null && dragged.from !== box;
    return {
      onDragOver: (e: DragEvent) => {
        if (!accepts) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(box);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
      },
      onDrop: (e: DragEvent) => {
        if (!accepts) return;
        e.preventDefault();
        if (box === 'package') onAdd([dragged.id]);
        else onRemove(dragged.id);
        endDrag();
      },
    };
  };

  const row = (m: Medicine, from: Box) => (
    <li
      key={m.id}
      draggable
      data-testid={`${from}-medicine-${m.id}`}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', m.medicine_name);
        setDragged({ id: m.id, from });
      }}
      onDragEnd={endDrag}
      className={cx(
        'flex cursor-grab items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 transition-colors hover:border-blue-300 active:cursor-grabbing',
        dragged?.id === m.id && 'opacity-40',
      )}
    >
      <GripVertical size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
      <MedicineDetails medicine={m} />
      {from === 'available' ? (
        <button
          type="button"
          onClick={(e) => {
            focusNeighbour(e);
            onAdd([m.id]);
          }}
          aria-label={`Add ${m.medicine_name} to package`}
          title="Add to package"
          className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
        >
          <Plus size={14} />
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            focusNeighbour(e);
            onRemove(m.id);
          }}
          aria-label={`Remove ${m.medicine_name} from package`}
          title="Remove from package"
          className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
        >
          <X size={14} />
        </button>
      )}
    </li>
  );

  const box = (id: Box, title: string, count: number, action: ReactNode, body: ReactNode) => {
    const canDrop = dragged !== null && dragged.from !== id;
    return (
      <section
        aria-label={title}
        data-testid={`${id}-box`}
        {...dropTarget(id)}
        className={cx(
          'flex h-[400px] min-w-0 flex-col overflow-hidden rounded-lg border transition-colors',
          over === id
            ? 'border-blue-500 bg-blue-100'
            : canDrop
              ? 'border-dashed border-blue-400 bg-blue-50'
              : 'border-slate-200 bg-slate-50',
        )}
      >
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
          <h4 className="m-0 text-xs font-bold text-slate-900">
            {title} <span className="font-semibold text-slate-500">({count})</span>
          </h4>
          {action}
        </div>
        <div className="package-table-scroll min-h-0 flex-1 overflow-y-auto p-2">{body}</div>
      </section>
    );
  };

  const centred = (content: ReactNode) => (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center text-xs text-slate-500">
      {content}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-3 p-3 md:grid-cols-2">
      {box(
        'available',
        'Pharmacy medicines',
        available.length,
        available.length > 0 && (
          <button
            type="button"
            onClick={() => onAdd(available.map((m) => m.id))}
            className="cursor-pointer text-xs font-semibold text-blue-700 hover:underline"
          >
            Add all shown
          </button>
        ),
        loading ? (
          centred(<Spin />)
        ) : available.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {available.map((m) => row(m, 'available'))}
          </ul>
        ) : (
          centred(
            medicines.length > 0 ? (
              'All of these medicines are already in the package.'
            ) : (
              <Empty description={emptyText} />
            ),
          )
        ),
      )}
      {box(
        'package',
        'Medicines in this package',
        selected.length,
        selected.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="cursor-pointer text-xs font-semibold text-rose-600 hover:underline"
          >
            Remove all
          </button>
        ),
        selected.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {selected.map((m) => row(m, 'package'))}
          </ul>
        ) : (
          centred(
            <>
              <PackageOpen size={26} className="text-slate-400" aria-hidden="true" />
              <span className="font-semibold text-slate-700">Drop medicines here</span>
              <span>Drag them from the pharmacy list, or press + on a medicine.</span>
            </>,
          )
        ),
      )}
    </div>
  );
}
