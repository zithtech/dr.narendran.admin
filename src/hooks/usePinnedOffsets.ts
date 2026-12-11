import { type RefObject, useLayoutEffect, useState } from 'react';

/**
 * Left offsets for a table's pinned columns. Column widths depend on their content,
 * so each header cell marked `data-pin="<id>"` is measured and the next pinned
 * column starts where it ends. `pinKey` must change when the set or order does.
 */
export function usePinnedOffsets(tableRef: RefObject<HTMLTableElement | null>, pinKey: string) {
  const [offsets, setOffsets] = useState<Record<string, number>>({});

  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!pinKey || !table) return undefined;
    const cells = [...table.querySelectorAll<HTMLElement>('thead th[data-pin]')];
    const measure = () => {
      let left = 0;
      const next: Record<string, number> = {};
      for (const cell of cells) {
        next[cell.dataset.pin ?? ''] = left;
        left += cell.getBoundingClientRect().width;
      }
      setOffsets((prev) =>
        Object.keys(next).length === Object.keys(prev).length &&
        Object.entries(next).every(([id, value]) => prev[id] === value)
          ? prev
          : next,
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    cells.forEach((cell) => observer.observe(cell));
    return () => observer.disconnect();
  }, [tableRef, pinKey]);

  return offsets;
}
