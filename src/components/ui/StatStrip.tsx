import type { LucideIcon } from 'lucide-react';

import { cx } from './primitives';

export interface StatItem {
  id: string;
  label: string;
  value: number | null;
  note: string;
  icon: LucideIcon;
  /** Amber for a figure that asks for action; the page's accent colour otherwise. */
  tone?: 'accent' | 'attention';
  /** How to write the value, e.g. as an amount of money. */
  format?: (value: number) => string;
  /** Makes the card a button that filters the list; `selected` marks the applied one. */
  onSelect?: () => void;
  selected?: boolean;
}

/** One row of key figures above a list. Scrolls sideways when the screen is too narrow. */
export function StatStrip({
  items,
  label,
  loading,
}: {
  items: StatItem[];
  /** Accessible name of the row. */
  label: string;
  /** Shows "…" so a zero never appears before the data has arrived. */
  loading: boolean;
}) {
  return (
    <ul
      aria-label={label}
      className="m-0 grid shrink-0 list-none auto-cols-[minmax(8rem,1fr)] grid-flow-col gap-2 overflow-x-auto border-b border-slate-100 px-2.5 py-2"
      style={{ scrollbarWidth: 'none' }}
    >
      {items.map(
        ({
          id,
          label: name,
          value,
          note,
          icon: Icon,
          tone = 'accent',
          format,
          onSelect,
          selected,
        }) => (
          <li
            key={id}
            className={cx(
              'relative flex min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-1.5',
              selected ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 bg-white',
              onSelect && 'transition-colors hover:border-blue-300',
            )}
          >
            <span
              className={cx(
                'hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg xl:inline-flex',
                tone === 'attention' ? 'bg-amber-50 text-amber-600' : 'bg-blue-50 text-blue-600',
              )}
            >
              <Icon size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[11px] leading-4 font-medium text-slate-500">
                {name}
              </div>
              <div className="text-base leading-5 font-bold text-slate-900 tabular-nums">
                {loading ? '…' : value === null ? '—' : format ? format(value) : value}
              </div>
              <div className="truncate text-[11px] leading-4 text-slate-500" title={note}>
                {loading ? 'Loading' : note}
              </div>
            </div>
            {onSelect && (
              <button
                type="button"
                onClick={onSelect}
                aria-pressed={selected ?? false}
                aria-label={`Show ${name.toLowerCase()}`}
                className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-indigo-500"
              />
            )}
          </li>
        ),
      )}
    </ul>
  );
}
