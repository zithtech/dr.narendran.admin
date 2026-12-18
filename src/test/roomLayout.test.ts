import { describe, expect, it } from 'vitest';

import { layoutsFor, pickLayout } from '../features/wards/roomLayout';

describe('room layouts', () => {
  it('lists every layout with exactly one position per bed', () => {
    expect(layoutsFor(6)).toEqual([
      { rows: 1, columns: 6 },
      { rows: 2, columns: 3 },
      { rows: 3, columns: 2 },
      { rows: 6, columns: 1 },
    ]);
    expect(layoutsFor(1)).toEqual([{ rows: 1, columns: 1 }]);
    // No more than 50 rows or columns.
    expect(layoutsFor(53)).toEqual([]);
    expect(layoutsFor(0)).toEqual([]);
  });

  it('suggests the most square wide layout, keeping the current one when it still fits', () => {
    expect(pickLayout(4, null)).toEqual({ rows: 2, columns: 2 });
    expect(pickLayout(8, null)).toEqual({ rows: 2, columns: 4 });
    expect(pickLayout(3, null)).toEqual({ rows: 1, columns: 3 });
    expect(pickLayout(6, { rows: 3, columns: 2 })).toEqual({ rows: 3, columns: 2 });
    // A saved layout that no longer matches the capacity is replaced.
    expect(pickLayout(4, { rows: 1, columns: 5 })).toEqual({ rows: 2, columns: 2 });
  });

  it('never leaves a placed bed outside the layout', () => {
    // A bed in column 4 needs at least 4 columns.
    expect(pickLayout(4, null, 1, 4)).toEqual({ rows: 1, columns: 4 });
    expect(pickLayout(1, null, 1, 3)).toBeNull();
  });
});
