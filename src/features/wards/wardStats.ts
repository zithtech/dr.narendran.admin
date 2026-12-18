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
  LayoutGrid,
  LogOut,
  Percent,
  Timer,
  UserCheck,
  UserPlus,
} from 'lucide-react';

import type { StatItem } from '../../components/ui/StatStrip';
import { monthKey } from '../../lib/format';
import type { Bed, BedBooking, Room, Ward } from './types';

const DAY = 86_400_000;
/** An admission this long or longer is flagged on the Bed Booking summary. */
export const LONG_STAY_DAYS = 7;

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sum = <T>(items: T[], of: (item: T) => number) =>
  items.reduce((total, item) => total + of(item), 0);

function months(now: Date) {
  return {
    thisMonth: monthKey(now.toISOString()),
    lastMonth: monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString()),
  };
}

/** The six figures above the Ward Management list. They cover every ward, whatever is filtered. */
export function wardStats(wards: Ward[]): StatItem[] {
  const active = wards.filter((w) => w.status === 'Active');
  const beds = sum(wards, (w) => w.bed_count);
  const occupied = sum(wards, (w) => w.occupied_beds);
  const full = active.filter((w) => w.bed_count > 0 && w.available_beds === 0).length;

  return [
    {
      id: 'total',
      label: 'Total wards',
      value: wards.length,
      note: plural(new Set(wards.map((w) => w.branch_id)).size, 'branch', 'branches'),
      icon: LayoutGrid,
    },
    {
      id: 'active',
      label: 'Active wards',
      value: active.length,
      note: `${wards.length - active.length} inactive`,
      icon: CircleCheck,
    },
    {
      id: 'rooms',
      label: 'Rooms',
      value: sum(wards, (w) => w.room_count),
      note: `Capacity ${sum(wards, (w) => w.capacity)} beds`,
      icon: Hotel,
    },
    {
      id: 'beds',
      label: 'Beds',
      value: beds,
      note: `${sum(wards, (w) => w.available_beds)} available`,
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
      label: 'Full wards',
      value: full,
      note: 'Active wards with no free bed',
      icon: AlertTriangle,
      tone: 'attention',
    },
  ];
}

/** The six figures above the Room Management list. They cover every room, whatever is filtered. */
export function roomStats(rooms: Room[]): StatItem[] {
  const active = rooms.filter((r) => r.status === 'Active');
  const beds = sum(rooms, (r) => r.bed_count);
  const available = sum(rooms, (r) => r.available_beds);
  const occupied = sum(rooms, (r) => r.occupied_beds);
  const capacity = sum(rooms, (r) => r.capacity);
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
      note: `${available} available · capacity ${capacity}`,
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
  const inUse = beds.filter((b) => b.status === 'Active');
  const occupied = beds.filter((b) => b.occupancy === 'Occupied').length;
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
      value: beds.filter((b) => b.bookable).length,
      note: 'Ready for a patient',
      icon: CircleCheck,
    },
    {
      id: 'occupied',
      label: 'Occupied',
      value: occupied,
      // Inactive beds are out of service, so they do not count towards occupancy.
      note: `${percent(occupied, inUse.length)}% of active beds`,
      icon: BedSingle,
    },
    {
      id: 'inactive',
      label: 'Inactive',
      value: beds.length - inUse.length,
      note: 'Out of service',
      icon: CircleOff,
      tone: 'attention',
    },
    {
      id: 'unusable',
      label: 'Blocked by room or ward',
      value: inUse.filter((b) => b.occupancy === 'Available' && !b.bookable).length,
      note: 'Active beds in an inactive room or ward',
      icon: AlertTriangle,
      tone: 'attention',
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
 * The six figures above the Bed Booking list. They cover every admission, whatever is
 * filtered; `availableBeds` is null until the bookable beds have loaded.
 */
export function bookingStats(
  bookings: BedBooking[],
  availableBeds: number | null,
  now: Date,
): StatItem[] {
  const withStatus = (status: BedBooking['booking_status']) =>
    bookings.filter((b) => b.booking_status === status);
  const waiting = withStatus('Requested');
  const admitted = withStatus('Active');
  const leaving = withStatus('DischargeRequested');
  const inBed = [...admitted, ...leaving];
  const discharged = withStatus('Discharged').filter((b) => b.discharge_date);
  const today = now.toDateString();
  const admittedToday = inBed.filter(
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
    ? Math.round((stays.reduce((total, d) => total + d, 0) / stays.length) * 10) / 10
    : null;
  const longStays = inBed.filter(
    (b) => (now.getTime() - new Date(b.admission_date).getTime()) / DAY >= LONG_STAY_DAYS,
  ).length;

  return [
    {
      id: 'to-admit',
      label: 'To admit',
      value: waiting.length,
      note: 'Waiting for a bed',
      icon: UserPlus,
      tone: 'attention',
    },
    {
      id: 'admitted',
      label: 'Admitted',
      value: inBed.length,
      note: `${admittedToday} admitted today`,
      icon: UserCheck,
    },
    {
      id: 'to-discharge',
      label: 'To discharge',
      value: leaving.length,
      note: 'Discharge requested',
      icon: ClipboardList,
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
      note:
        longStays > 0
          ? `${plural(longStays, 'patient')} in ${LONG_STAY_DAYS}+ days`
          : averageStay === null
            ? 'No discharges yet'
            : 'Of discharged patients',
      icon: Timer,
    },
  ];
}
