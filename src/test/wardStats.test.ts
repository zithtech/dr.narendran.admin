import { describe, expect, it } from 'vitest';

import type { Bed, BedBooking, Room } from '../features/wards/types';
import { bedStats, bookingStats, roomStats } from '../features/wards/wardStats';

const stamps = { created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
const now = new Date('2026-12-16T12:00:00');

const room = (over: Partial<Room>): Room => ({
  id: 'r',
  hospital_id: 'h1',
  hospital_name: 'City',
  branch_id: 'b1',
  branch_name: 'North',
  room_number: '101',
  room_name: null,
  room_type: 'General',
  floor: null,
  description: null,
  status: 'Active',
  bed_count: 0,
  available_beds: 0,
  occupied_beds: 0,
  ...stamps,
  ...over,
});

const bed = (over: Partial<Bed>): Bed => ({
  id: 'd',
  branch_id: 'b1',
  branch_name: 'North',
  hospital_id: 'h1',
  hospital_name: 'City',
  room_id: 'r1',
  room_number: '101',
  room_name: null,
  room_type: 'General',
  floor: null,
  room_status: 'Active',
  bed_number: 'B1',
  bed_type: null,
  status: 'Available',
  description: null,
  ...stamps,
  ...over,
});

const booking = (over: Partial<BedBooking>): BedBooking => ({
  id: 'k',
  branch_id: 'b1',
  branch_name: 'North',
  hospital_name: 'City',
  patient_id: 'p1',
  patient_name: 'Ravi',
  patient_phone: null,
  patient_code: null,
  room_id: 'r1',
  room_number: '101',
  room_name: null,
  room_type: 'General',
  floor: null,
  bed_id: 'd1',
  bed_number: 'B1',
  bed_type: null,
  admission_date: '2026-12-16T09:00:00',
  discharge_date: null,
  booking_status: 'Active',
  remarks: null,
  ...stamps,
  ...over,
});

const byId = (items: { id: string; value: number | null; note: string }[]) =>
  Object.fromEntries(items.map((s) => [s.id, { value: s.value, note: s.note }]));

describe('ward summaries', () => {
  it('counts rooms, beds, occupancy and the rooms that need attention', () => {
    const stats = byId(
      roomStats([
        room({ id: 'r1', bed_count: 4, available_beds: 1, occupied_beds: 3 }),
        room({ id: 'r2', bed_count: 2, available_beds: 0, occupied_beds: 2 }),
        room({ id: 'r3', branch_id: 'b2', status: 'Inactive' }),
      ]),
    );
    expect(stats.total).toEqual({ value: 3, note: '2 branches' });
    expect(stats.active).toEqual({ value: 2, note: '1 inactive' });
    expect(stats.beds).toEqual({ value: 6, note: '1 available' });
    expect(stats.occupancy).toEqual({ value: 83, note: '5 of 6 beds occupied' });
    expect(stats.full?.value).toBe(1);
    expect(stats['no-beds']?.value).toBe(1);
  });

  it('shows 0% occupancy, not NaN, when there are no beds', () => {
    expect(byId(roomStats([])).occupancy?.value).toBe(0);
  });

  it('counts beds by status, leaving inactive beds out of occupancy', () => {
    const stats = byId(
      bedStats(
        [
          bed({ id: '1', status: 'Occupied' }),
          bed({ id: '2', status: 'Available', room_id: 'r2' }),
          bed({ id: '3', status: 'Maintenance' }),
          bed({ id: '4', status: 'Inactive', created_at: '2026-11-20T10:00:00Z' }),
        ],
        now,
      ),
    );
    expect(stats.total).toEqual({ value: 4, note: '2 rooms' });
    expect(stats.occupied).toEqual({ value: 1, note: '33% of beds in service' });
    expect(stats.maintenance?.value).toBe(1);
    expect(stats.inactive?.value).toBe(1);
    expect(stats.new).toEqual({ value: 3, note: '1 last month' });
  });

  it('counts admissions, discharges, the average stay and long stays', () => {
    const stats = byId(
      bookingStats(
        [
          booking({ id: '1' }),
          booking({ id: '2', admission_date: '2026-12-01T09:00:00' }),
          booking({
            id: '3',
            booking_status: 'Discharged',
            admission_date: '2026-12-02T09:00:00',
            discharge_date: '2026-12-05T09:00:00',
          }),
          booking({
            id: '4',
            booking_status: 'Discharged',
            admission_date: '2026-11-20T09:00:00',
            discharge_date: '2026-11-22T09:00:00',
          }),
          booking({ id: '5', booking_status: 'Cancelled' }),
        ],
        7,
        now,
      ),
    );
    expect(stats.total).toEqual({ value: 5, note: '1 cancelled' });
    expect(stats.active).toEqual({ value: 2, note: '1 admitted today' });
    expect(stats.discharged).toEqual({ value: 1, note: '1 last month' });
    expect(stats.available?.value).toBe(7);
    expect(stats['average-stay']?.value).toBe(2.5);
    expect(stats['long-stay']?.value).toBe(1);
  });

  it('shows no average stay before anyone is discharged, and waits for the beds', () => {
    const stats = byId(bookingStats([booking({})], null, now));
    expect(stats['average-stay']).toEqual({ value: null, note: 'No discharges yet' });
    expect(stats.available?.value).toBeNull();
  });
});
