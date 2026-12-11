import { describe, expect, it } from 'vitest';

import { patientStats } from '../pages/patientStats';

const now = new Date(2026, 0, 15);
const patient = (id: string, over: Partial<Parameters<typeof patientStats>[0][number]> = {}) => ({
  id,
  status: 'ACTIVE' as const,
  created_at: new Date(2026, 0, 3).toISOString(),
  hospital_id: 'h1',
  phone: '1',
  email: 'a@example.com',
  date_of_birth: '1990-01-01',
  gender: 'Female',
  blood_group: 'O+',
  ...over,
});
const values = (stats: ReturnType<typeof patientStats>) =>
  Object.fromEntries(stats.map((s) => [s.id, [s.value, s.note]]));

describe('patientStats', () => {
  it('counts patients, months across a new year, emails and incomplete records', () => {
    const status = { a: 'SENT', b: 'FAILED', c: 'NO_EMAIL', d: 'NOT_SENT' } as const;
    const stats = patientStats(
      [
        patient('a'),
        patient('b', { status: 'INACTIVE', hospital_id: 'h2' }),
        patient('c', { email: '', created_at: new Date(2025, 11, 20).toISOString() }),
        patient('d', { blood_group: null, created_at: new Date(2025, 0, 10).toISOString() }),
      ],
      (id) => status[id as keyof typeof status],
      now,
    );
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
    const stats = values(patientStats([patient('a')], () => undefined, now));
    expect(stats['emails-sent']).toEqual([null, 'Not available']);
    expect(stats['emails-pending']).toEqual([null, 'Not available']);
  });
});
