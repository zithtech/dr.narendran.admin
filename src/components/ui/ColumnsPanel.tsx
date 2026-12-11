import { Eye, GripVertical, Pin } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

import type { RowDensity } from '../../hooks/useTableViewPrefs';
import { cx } from './primitives';
import { panelActionClass, panelCheckClass, ToolbarPanel } from './ToolbarPanel';

export interface ColumnChoice {
  id: string;
  label: string;
  group?: string | undefined;
  shown: boolean;
  pinned: boolean;
  /** Always shown (the column that identifies the row). */
  locked: boolean;
}

export interface ColumnGroup {
  id: string;
  label: string;
  description: string;
}

const ALL: ColumnGroup = {
  id: '__all',
  label: 'All columns',
  description: 'In table order, from left to right.',
};

const DENSITY_OPTIONS: { value: RowDensity; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'standard', label: 'Standard' },
  { value: 'roomy', label: 'Roomy' },
];

interface DropTarget {
  id: string;
  after: boolean;
}

export function ColumnsPanel({
  columns,
  groups,
  onToggle,
  onMove,
  onPin,
  onReset,
  canReset,
  density,
  onDensityChange,
}: {
  /** In table order. */
  columns: ColumnChoice[];
  groups: ColumnGroup[];
  onToggle: (ids: string[], shown: boolean) => void;
  onMove: (id: string, target: DropTarget) => void;
  onPin: (id: string, pinned: boolean) => void;
  onReset: () => void;
  canReset: boolean;
  density: RowDensity;
  onDensityChange: (density: RowDensity) => void;
}) {
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState(ALL.id);
  const [drag, setDrag] = useState<{ id: string; over: DropTarget | null } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  // Handle to focus again once a keyboard move has re-ordered the rows.
  const refocus = useRef<string | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  useEffect(() => {
    if (!refocus.current) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-handle="${CSS.escape(refocus.current)}"]`)
      ?.focus();
    refocus.current = null;
  }, [columns]);

  const q = query.trim().toLowerCase();
  const allGroups = [ALL, ...groups];
  const group = allGroups.find((g) => g.id === groupId) ?? ALL;
  const inGroup = (id: string) => columns.filter((c) => id === ALL.id || c.group === id);
  const listed = q ? columns.filter((c) => c.label.toLowerCase().includes(q)) : inGroup(group.id);
  const shownCount = (list: ColumnChoice[]) => list.filter((c) => c.shown).length;
  const toggleable = listed.filter((c) => !c.locked);
  const allShown = listed.length > 0 && shownCount(listed) === listed.length;

  // Pointer events, not HTML drag and drop, so dragging works by touch too.
  const startDrag = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus();
    let over: DropTarget | null = null;
    setDrag({ id, over });

    const onMovePointer = (ev: PointerEvent) => {
      const row = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>('[data-column-row]');
      const target = row && listRef.current?.contains(row) ? row.dataset.columnRow : undefined;
      if (!row || !target || target === id) {
        over = null;
      } else {
        const rect = row.getBoundingClientRect();
        over = { id: target, after: ev.clientY > rect.top + rect.height / 2 };
      }
      setDrag({ id, over });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMovePointer);
      window.removeEventListener('pointerup', onDrop);
      window.removeEventListener('pointercancel', cleanup);
      stopDrag.current = null;
      setDrag(null);
    };
    const onDrop = () => {
      if (over) onMove(id, over);
      cleanup();
    };
    window.addEventListener('pointermove', onMovePointer);
    window.addEventListener('pointerup', onDrop);
    window.addEventListener('pointercancel', cleanup);
    stopDrag.current = cleanup;
  };

  const moveByKey = (column: ColumnChoice, down: boolean) => {
    const neighbour = listed[listed.indexOf(column) + (down ? 1 : -1)];
    if (!neighbour) return;
    refocus.current = column.id;
    onMove(column.id, { id: neighbour.id, after: down });
    setAnnouncement(`${column.label} moved ${down ? 'after' : 'before'} ${neighbour.label}`);
  };

  return (
    <ToolbarPanel
      title="Columns"
      subtitle="Show, hide, pin and reorder columns in one place."
      action={
        <button
          type="button"
          className={panelActionClass}
          disabled={shownCount(columns) === columns.length}
          onClick={() =>
            onToggle(
              columns.filter((c) => !c.locked).map((c) => c.id),
              true,
            )
          }
        >
          <Eye size={13} aria-hidden="true" />
          Show all
        </button>
      }
      query={query}
      onQueryChange={setQuery}
      searchPlaceholder="Find a column"
      groups={allGroups.map((g) => ({
        id: g.id,
        label: g.label,
        count: `${shownCount(inGroup(g.id))}/${inGroup(g.id).length}`,
      }))}
      activeGroup={q ? null : group.id}
      onGroupChange={(id) => {
        setGroupId(id);
        setQuery('');
      }}
      resetLabel="Reset columns"
      onReset={onReset}
      canReset={canReset}
      footer={
        <>
          <div className="flex items-center gap-1" role="group" aria-label="Row height">
            <span className="mr-1">Row height</span>
            {DENSITY_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={density === o.value}
                onClick={() => onDensityChange(o.value)}
                className={cx(
                  'cursor-pointer rounded-md border px-2 py-1 font-medium transition-colors',
                  density === o.value
                    ? 'border-blue-200 bg-blue-50 font-semibold text-blue-700'
                    : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
          <span>
            <strong className="text-slate-900">{shownCount(columns)}</strong> of {columns.length}{' '}
            columns shown
          </span>
        </>
      }
    >
      <label className="flex cursor-pointer items-start gap-2 px-1.5 pb-1.5">
        <input
          type="checkbox"
          className={cx(panelCheckClass, 'mt-px')}
          aria-label={q ? 'All matching columns' : `All in ${group.label}`}
          checked={allShown}
          disabled={toggleable.length === 0}
          ref={(el) => {
            if (el) el.indeterminate = !allShown && shownCount(listed) > 0;
          }}
          onChange={() =>
            onToggle(
              toggleable.map((c) => c.id),
              !allShown,
            )
          }
        />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-slate-900">
            {q ? 'Matching columns' : group.label}
          </span>
          <span className="block text-[11px] text-slate-500">
            {q ? 'From every group.' : group.description}
          </span>
        </span>
        <span className="text-[11px] whitespace-nowrap text-slate-500 tabular-nums">
          {shownCount(listed)} of {listed.length}
        </span>
      </label>

      <div ref={listRef}>
        {listed.map((c) => {
          const over = drag?.over?.id === c.id ? drag.over : null;
          return (
            <div
              key={c.id}
              data-column-row={c.id}
              className={cx(
                'flex items-center gap-1.5 rounded-md pr-1 text-xs text-slate-800 hover:bg-slate-50',
                drag?.id === c.id && 'bg-blue-50 opacity-60',
                over &&
                  (over.after
                    ? 'shadow-[0_2px_0_var(--color-blue-600)]'
                    : 'shadow-[0_-2px_0_var(--color-blue-600)]'),
              )}
            >
              <button
                type="button"
                data-handle={c.id}
                aria-label={`Move ${c.label}. Use the up and down arrow keys.`}
                title="Drag to reorder"
                onPointerDown={(e) => startDrag(e, c.id)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                  e.preventDefault();
                  moveByKey(c, e.key === 'ArrowDown');
                }}
                className={cx(
                  'inline-flex h-8 w-5 shrink-0 touch-none items-center justify-center rounded text-slate-400 hover:text-slate-600',
                  drag ? 'cursor-grabbing' : 'cursor-grab',
                )}
              >
                <GripVertical size={13} aria-hidden="true" />
              </button>
              <label
                className={cx(
                  'flex min-w-0 flex-1 items-center gap-2 py-1.5',
                  !c.locked && 'cursor-pointer',
                )}
                title={c.locked ? 'This column is always shown' : undefined}
              >
                <input
                  type="checkbox"
                  className={panelCheckClass}
                  checked={c.shown}
                  disabled={c.locked}
                  onChange={(e) => onToggle([c.id], e.target.checked)}
                />
                <span className="truncate">{c.label}</span>
              </label>
              <button
                type="button"
                aria-pressed={c.pinned}
                aria-label={`Pin ${c.label}`}
                title={c.pinned ? 'Unpin' : 'Pin to the left'}
                disabled={!c.shown}
                onClick={() => onPin(c.id, !c.pinned)}
                className={cx(
                  'inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40',
                  c.pinned ? 'text-blue-600' : 'text-slate-400 hover:text-slate-700',
                )}
              >
                <Pin size={13} fill={c.pinned ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {listed.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">No matching columns</p>
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </ToolbarPanel>
  );
}
