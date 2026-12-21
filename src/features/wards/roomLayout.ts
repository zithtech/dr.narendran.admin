import type { RoomType } from './types';

/** The most rows or columns a bed layout can have. */
export const MAX_LAYOUT_SIZE = 50;

/**
 * How many beds each room type holds, as the API checks it. A private room is one bed on
 * a 1 × 1 layout. `suggested` is what a new room of the type starts with.
 */
export const ROOM_TYPE_RULES: Record<
  RoomType,
  { minCapacity: number; maxCapacity: number; suggested: number; examples: number[] }
> = {
  General: { minCapacity: 1, maxCapacity: 500, suggested: 4, examples: [4, 6, 8] },
  Private: { minCapacity: 1, maxCapacity: 1, suggested: 1, examples: [1] },
  ICU: { minCapacity: 1, maxCapacity: 20, suggested: 2, examples: [2, 3, 4] },
  Isolation: { minCapacity: 1, maxCapacity: 10, suggested: 1, examples: [1, 2] },
};

export interface Layout {
  rows: number;
  columns: number;
}

/** Every rows × columns arrangement with exactly `capacity` positions, fewest rows first. */
export function layoutsFor(capacity: number): Layout[] {
  const layouts: Layout[] = [];
  if (!Number.isInteger(capacity) || capacity < 1) return layouts;
  for (let rows = 1; rows <= Math.min(capacity, MAX_LAYOUT_SIZE); rows++) {
    const columns = capacity / rows;
    if (Number.isInteger(columns) && columns <= MAX_LAYOUT_SIZE) layouts.push({ rows, columns });
  }
  return layouts;
}

/**
 * The layout to use for a capacity: the current one when it still fits, otherwise the
 * most square one that holds every bed where it is (`maxRow` × `maxColumn`).
 */
export function pickLayout(
  capacity: number,
  current: Layout | null,
  maxRow = 0,
  maxColumn = 0,
): Layout | null {
  const fitting = layoutsFor(capacity).filter((l) => l.rows >= maxRow && l.columns >= maxColumn);
  if (current && fitting.some((l) => l.rows === current.rows && l.columns === current.columns)) {
    return current;
  }
  // Fewer rows than columns reads best on screen: 2 × 3 rather than 3 × 2.
  const wide = fitting.filter((l) => l.rows <= l.columns);
  return wide[wide.length - 1] ?? fitting[0] ?? null;
}
