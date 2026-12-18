import {
  AlertTriangle,
  BedDouble,
  BedSingle,
  CalendarPlus,
  CircleCheck,
  CircleOff,
  ClipboardList,
  DoorClosed,
  DoorOpen,
  Hotel,
  LogOut,
  Percent,
  Timer,
  UserCheck,
  Wrench,
} from 'lucide-react';

import type { StatItem } from '../../components/ui/StatStrip';
import { monthKey } from '../../lib/format';
import type { Bed, BedBooking, Room } from './types';

const DAY = 86_400_000;
/** An admission this long or longer is flagged on the Bed Booking summary. */
export const LONG_STAY_DAYS = 7;

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function months(now: Date) {
  return {
    thisMonth: monthKey(now.toISOString()),
    lastMonth: monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString()),
  };
}

/** The six figures above the Room Management list. They cover every room, whatever is filtered. */
export function roomStats(rooms: Room[]): StatItem[] {
  const active = rooms.filter((r) => r.status === 'Active');
  const beds = rooms.reduce((sum, r) => sum + r.bed_count, 0);
  const available = rooms.reduce((sum, r) => sum + r.available_beds, 0);
  const occupied = rooms.reduce((sum, r) => sum + r.occupied_beds, 0);
  const full = active.filter((r) => r.bed_count > 0 && r.available_beds === 0).length;
  const empty = rooms.filter((r) => r.bed_count === 0).length;

  return [
    {
      id: 'total',
      label: 'Total rooms',
      value: rooms.length,
      note: plural(new Set(rooms.map((r) => r.branch_id)).size, 'branch', 'branches'),
      icon: Hotel,
    },
    {
      id: 'active',
      label: 'Active rooms',
      value: active.length,
      note: `${rooms.length - active.length} inactive`,
      icon: DoorOpen,
    },
    {
      id: 'beds',
      label: 'Total beds',
      value: beds,
      note: `${available} available`,
      icon: BedDouble,
    },
    {
      id: 'occupancy',
      label: 'Occupancy',
      value: percent(occupied, beds),
      format: (v) => `${v}%`,
      note: `${occupied} of ${beds} beds occupied`,
      icon: Percent,
    },
    {
      id: 'full',
      label: 'Fully occupied',
      value: full,
      note: 'Active rooms with no free bed',
      icon: DoorClosed,
      tone: 'attention',
    },
    {
      id: 'no-beds',
      label: 'Rooms without beds',
      value: empty,
      note: 'Add beds before booking',
      icon: AlertTriangle,
      tone: 'attention',
    },
  ];
}

/** The six figures above the Bed Management list. They cover every bed, whatever is filtered. */
export function bedStats(beds: Bed[], now: Date): StatItem[] {
  const count = (status: Bed['status']) => beds.filter((b) => b.status === status).length;
  const occupied = count('Occupied');
  // Inactive beds are out of service, so they do not count towards occupancy.
  const inService = beds.length - count('Inactive');
  const { thisMonth, lastMonth } = months(now);
  const addedIn = (month: string | null) =>
    beds.filter((b) => monthKey(b.created_at) === month).length;

  return [
    {
      id: 'total',
      label: 'Total beds',
      value: beds.length,
      note: plural(new Set(beds.map((b) => b.room_id)).size, 'room'),
      icon: BedDouble,
    },
    {
      id: 'available',
      label: 'Available',
      value: count('Available'),
      note: 'Ready to book',
      icon: CircleCheck,
    },
    {
      id: 'occupied',
      label: 'Occupied',
      value: occupied,
      note: `${percent(occupied, inService)}% of beds in service`,
      icon: BedSingle,
    },
    {
      id: 'maintenance',
      label: 'Maintenance',
      value: count('Maintenance'),
      note: 'Cannot be booked',
      icon: Wrench,
      tone: 'attention',
    },
    {
      id: 'inactive',
      label: 'Inactive',
      value: count('Inactive'),
      note: 'Out of service',
      icon: CircleOff,
    },
    {
      id: 'new',
      label: 'Added this month',
      value: addedIn(thisMonth),
      note: `${addedIn(lastMonth)} last month`,
      icon: CalendarPlus,
    },
  ];
}

/**
 * The six figures above the Bed Booking list. They cover every booking, whatever is filtered;
 * `availableBeds` is null until the bookable beds have loaded.
 */
export function bookingStats(
  bookings: BedBooking[],
  availableBeds: number | null,
  now: Date,
): StatItem[] {
  const active = bookings.filter((b) => b.booking_status === 'Active');
  const discharged = bookings.filter((b) => b.booking_status === 'Discharged' && b.discharge_date);
  const cancelled = bookings.filter((b) => b.booking_status === 'Cancelled').length;
  const today = now.toDateString();
  const admittedToday = active.filter(
    (b) => new Date(b.admission_date).toDateString() === today,
  ).length;
  const { thisMonth, lastMonth } = months(now);
  const dischargedIn = (month: string | null) =>
    discharged.filter((b) => monthKey(b.discharge_date) === month).length;

  const stays = discharged
    .map(
      (b) => (new Date(b.discharge_date!).getTime() - new Date(b.admission_date).getTime()) / DAY,
    )
    .filter((d) => Number.isFinite(d) && d >= 0);
  const averageStay = stays.length
    ? Math.round((stays.reduce((sum, d) => sum + d, 0) / stays.length) * 10) / 10
    : null;
  const longStays = active.filter(
    (b) => (now.getTime() - new Date(b.admission_date).getTime()) / DAY >= LONG_STAY_DAYS,
  ).length;

  return [
    {
      id: 'total',
      label: 'Total bookings',
      value: bookings.length,
      note: `${cancelled} cancelled`,
      icon: ClipboardList,
    },
    {
      id: 'active',
      label: 'Active admissions',
      value: active.length,
      note: `${admittedToday} admitted today`,
      icon: UserCheck,
    },
    {
      id: 'discharged',
      label: 'Discharged this month',
      value: dischargedIn(thisMonth),
      note: `${dischargedIn(lastMonth)} last month`,
      icon: LogOut,
    },
    {
      id: 'available',
      label: 'Available beds',
      value: availableBeds,
      note: 'Free to book now',
      icon: BedDouble,
    },
    {
      id: 'average-stay',
      label: 'Average stay',
      value: averageStay,
      format: (v) => (v === 1 ? '1 day' : `${v} days`),
      note: averageStay === null ? 'No discharges yet' : 'Of discharged patients',
      icon: Timer,
    },
    {
      id: 'long-stay',
      label: 'Long stays',
      value: longStays,
      note: `Admitted ${LONG_STAY_DAYS}+ days`,
      icon: AlertTriangle,
      tone: 'attention',
    },
  ];
}
