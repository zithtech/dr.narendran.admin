import { describe, expect, it } from 'vitest';

import type { Bed, BedBooking, Room, Ward } from '../features/wards/types';
import { bedStats, bookingStats, roomStats, wardStats } from '../features/wards/wardStats';

const stamps = { created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
const now = new Date('2026-12-16T12:00:00');

const ward = (over: Partial<Ward>): Ward => ({
  id: 'w',
  hospital_id: 'h1',
  hospital_name: 'City',
  branch_id: 'b1',
  branch_name: 'North',
  ward_name: 'General Ward',
  ward_code: 'GW',
  description: null,
  status: 'Active',
  room_count: 0,
  active_rooms: 0,
  capacity: 0,
  bed_count: 0,
  available_beds: 0,
  occupied_beds: 0,
  ...stamps,
  ...over,
});

const room = (over: Partial<Room>): Room => ({
  id: 'r',
  hospital_id: 'h1',
  hospital_name: 'City',
  branch_id: 'b1',
  branch_name: 'North',
  ward_id: 'w1',
  ward_name: 'General Ward',
  ward_code: 'GW',
  ward_status: 'Active',
  room_number: '101',
  room_name: null,
  room_type: 'General',
  floor: null,
  capacity: 4,
  layout_rows: 1,
  layout_columns: 4,
  status: 'Active',
  bed_count: 0,
  active_beds: 0,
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
  ward_id: 'w1',
  ward_name: 'General Ward',
  ward_code: 'GW',
  ward_status: 'Active',
  room_id: 'r1',
  room_number: '101',
  room_name: null,
  room_type: 'General',
  floor: null,
  room_status: 'Active',
  layout_rows: 1,
  layout_columns: 4,
  bed_number: 'B1',
  bed_name: null,
  bed_type_id: null,
  bed_type: null,
  row_position: 1,
  column_position: 1,
  tags: [],
  status: 'Active',
  occupancy: 'Available',
  bookable: true,
  description: null,
  ...stamps,
  ...over,
});

const booking = (over: Partial<BedBooking>): BedBooking => ({
  id: 'k',
  admission_number: null,
  branch_id: 'b1',
  branch_name: 'North',
  hospital_id: 'h1',
  hospital_name: 'City',
  patient_id: 'p1',
  patient_name: 'Ravi',
  patient_phone: null,
  patient_gender: null,
  patient_date_of_birth: null,
  patient_code: null,
  ward_id: 'w1',
  ward_name: 'General Ward',
  ward_code: 'GW',
  room_id: 'r1',
  room_number: '101',
  room_name: null,
  room_type: 'General',
  floor: null,
  bed_id: 'd1',
  bed_number: 'B1',
  bed_name: null,
  bed_type: null,
  admission_date: '2026-12-16T09:00:00',
  admitted_at: '2026-12-16T09:00:00',
  admission_type: null,
  admission_reason: null,
  attending_doctor_id: null,
  attending_doctor_name: null,
  assigned_nurse_id: null,
  assigned_nurse_name: null,
  assigned_nurse_role: null,
  assigned_nurse_phone: null,
  department: null,
  discharge_requested_at: null,
  discharge_planned_date: null,
  discharge_reason: null,
  discharge_requested_by_name: null,
  discharge_date: null,
  discharge_notes: null,
  cancel_reason: null,
  cancelled_at: null,
  cancelled_by_name: null,
  created_by_name: null,
  booking_status: 'Active',
  remarks: null,
  ...stamps,
  ...over,
});

const byId = (items: { id: string; value: number | null; note: string }[]) =>
  Object.fromEntries(items.map((s) => [s.id, { value: s.value, note: s.note }]));

describe('ward summaries', () => {
  it('counts wards, their rooms, beds and the full ones', () => {
    const stats = byId(
      wardStats([
        ward({
          id: 'w1',
          room_count: 2,
          capacity: 6,
          bed_count: 4,
          available_beds: 0,
          occupied_beds: 4,
        }),
        ward({ id: 'w2', room_count: 1, capacity: 2, bed_count: 2, available_beds: 2 }),
        ward({ id: 'w3', branch_id: 'b2', status: 'Inactive' }),
      ]),
    );
    expect(stats.total).toEqual({ value: 3, note: '2 branches' });
    expect(stats.active).toEqual({ value: 2, note: '1 inactive' });
    expect(stats.rooms).toEqual({ value: 3, note: 'Capacity 8 beds' });
    expect(stats.beds).toEqual({ value: 6, note: '2 available' });
    expect(stats.occupancy).toEqual({ value: 67, note: '4 of 6 beds occupied' });
    expect(stats.full?.value).toBe(1);
  });

  it('counts rooms, beds, occupancy and the rooms that need attention', () => {
    const stats = byId(
      roomStats([
        room({ id: 'r1', bed_count: 4, available_beds: 1, occupied_beds: 3 }),
        room({ id: 'r2', capacity: 2, bed_count: 2, available_beds: 0, occupied_beds: 2 }),
        room({ id: 'r3', branch_id: 'b2', capacity: 1, status: 'Inactive' }),
      ]),
    );
    expect(stats.total).toEqual({ value: 3, note: '2 branches' });
    expect(stats.active).toEqual({ value: 2, note: '1 inactive' });
    expect(stats.beds).toEqual({ value: 6, note: '1 available · capacity 7' });
    expect(stats.occupancy).toEqual({ value: 83, note: '5 of 6 beds occupied' });
    expect(stats.full?.value).toBe(1);
    expect(stats['no-beds']?.value).toBe(1);
  });

  it('shows 0% occupancy, not NaN, when there are no beds', () => {
    expect(byId(roomStats([])).occupancy?.value).toBe(0);
    expect(byId(wardStats([])).occupancy?.value).toBe(0);
  });

  it('keeps bed status apart from occupancy', () => {
    const stats = byId(
      bedStats(
        [
          bed({ id: '1', occupancy: 'Occupied', bookable: false }),
          bed({ id: '2', room_id: 'r2' }),
          bed({ id: '3', room_status: 'Inactive', bookable: false }),
          bed({ id: '4', status: 'Inactive', bookable: false, created_at: '2026-11-20T10:00:00Z' }),
        ],
        now,
      ),
    );
    expect(stats.total).toEqual({ value: 4, note: '2 rooms' });
    expect(stats.available?.value).toBe(1);
    expect(stats.occupied).toEqual({ value: 1, note: '33% of active beds' });
    expect(stats.inactive?.value).toBe(1);
    expect(stats.unusable?.value).toBe(1);
    expect(stats.new).toEqual({ value: 3, note: '1 last month' });
  });

  it('counts the admission queues, discharges, the average stay and long stays', () => {
    const stats = byId(
      bookingStats(
        [
          booking({ id: '1' }),
          booking({ id: '2', admission_date: '2026-12-01T09:00:00' }),
          booking({ id: '3', booking_status: 'DischargeRequested' }),
          booking({ id: '4', booking_status: 'Requested', bed_id: null, bed_number: null }),
          booking({
            id: '5',
            booking_status: 'Discharged',
            admission_date: '2026-12-02T09:00:00',
            discharge_date: '2026-12-05T09:00:00',
          }),
          booking({
            id: '6',
            booking_status: 'Discharged',
            admission_date: '2026-11-20T09:00:00',
            discharge_date: '2026-11-22T09:00:00',
          }),
          booking({ id: '7', booking_status: 'Cancelled' }),
        ],
        7,
        now,
      ),
    );
    expect(stats['to-admit']?.value).toBe(1);
    // Patients waiting for discharge are still in their beds.
    expect(stats.admitted).toEqual({ value: 3, note: '2 admitted today' });
    expect(stats['to-discharge']?.value).toBe(1);
    expect(stats.discharged).toEqual({ value: 1, note: '1 last month' });
    expect(stats.available?.value).toBe(7);
    expect(stats['average-stay']).toEqual({ value: 2.5, note: '1 patient in 7+ days' });
  });

  it('shows no average stay before anyone is discharged, and waits for the beds', () => {
    const stats = byId(bookingStats([booking({})], null, now));
    expect(stats['average-stay']).toEqual({ value: null, note: 'No discharges yet' });
    expect(stats.available?.value).toBeNull();
  });
});
