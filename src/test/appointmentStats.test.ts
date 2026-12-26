import { describe, expect, it } from 'vitest';

import { appointmentStats } from '../pages/appointmentStats';
import { figures } from './paged';

describe('appointmentStats', () => {
  it('shows the figures of the whole list', () => {
    const stats = appointmentStats(
      figures(
        7,
        { status: { completed: 1, cancelled: 1, no_show: 1, scheduled: 4 } },
        {
          thisMonth: 5,
          today: 3,
          todayAhead: 1,
          upcoming: 3,
          nextWeek: 2,
          completedThisMonth: 1,
          overdue: 1,
        },
      ),
    );
    expect(Object.fromEntries(stats.map((s) => [s.id, [s.value, s.note]]))).toEqual({
      total: [7, '5 this month'],
      today: [3, '1 still to come'],
      upcoming: [3, '2 in the next 7 days'],
      completed: [1, '1 this month'],
      cancelled: [1, '1 no-show'],
      overdue: [1, 'Time passed, still open'],
    });
  });
});
