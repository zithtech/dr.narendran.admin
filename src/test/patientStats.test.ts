import { describe, expect, it } from 'vitest';

import { patientStats } from '../pages/patientStats';
import { figures } from './paged';

const now = new Date(2026, 0, 15);
const values = (stats: ReturnType<typeof patientStats>) =>
  Object.fromEntries(stats.map((s) => [s.id, [s.value, s.note]]));

describe('patientStats', () => {
  it('counts patients, months across a new year, emails and incomplete records', () => {
    const list = figures(
      4,
      {
        status: { ACTIVE: 3, INACTIVE: 1 },
        added: { '2026-01': 2, '2025-12': 1, '2025-01': 1 },
      },
      { hospitals: 2, incomplete: 2 },
    );
    const stats = patientStats(list, { SENT: 1, FAILED: 1, NO_EMAIL: 1, NOT_SENT: 1 }, now);
    expect(values(stats)).toMatchObject({
      total: [4, '2 hospitals'],
      active: [3, '1 inactive'],
      new: [2, '1 last month'],
      'emails-sent': [1, '1 without an email'],
      'emails-pending': [2, '1 failed'],
      incomplete: [2, expect.any(String)],
    });
  });

  it('does not report zero emails when their status could not be loaded', () => {
    const stats = values(patientStats(figures(1), {}, now));
    expect(stats['emails-sent']).toEqual([null, 'Not available']);
    expect(stats['emails-pending']).toEqual([null, 'Not available']);
  });
});
