import { describe, expect, it } from 'vitest';

import { appointmentStats } from '../pages/appointmentStats';
import type { AppointmentStatus } from '../types/appointment';

const at = (scheduledStart: string, status: AppointmentStatus) => ({ scheduledStart, status });

describe('appointmentStats', () => {
  it('counts by the clinic day, and separates upcoming from appointments nobody closed', () => {
    // 12:30 in the clinic (UTC+5:30) on 10 December.
    const now = new Date('2026-12-10T07:00:00Z');
    const stats = appointmentStats(
      [
        at('2026-12-10T04:00:00Z', 'completed'), // today, done
        at('2026-12-09T20:00:00Z', 'scheduled'), // 01:30 today in the clinic, passed and open
        at('2026-12-10T10:00:00Z', 'confirmed'), // today, ahead
        at('2026-12-10T11:00:00Z', 'cancelled'), // today, but cancelled
        at('2026-12-14T04:00:00Z', 'rescheduled'), // within 7 days
        at('2027-01-20T04:00:00Z', 'scheduled'), // later
        at('2026-11-02T04:00:00Z', 'no_show'),
      ],
      now,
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
