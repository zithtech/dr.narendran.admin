import type { BadgeTone } from '../../components/ui/primitives';
import { formatDate } from '../../lib/format';

export const ROOM_TYPES = ['General', 'Private', 'ICU'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export const BED_STATUSES = ['Available', 'Occupied', 'Maintenance', 'Inactive'] as const;
export type BedStatus = (typeof BED_STATUSES)[number];

export const BOOKING_STATUSES = ['Active', 'Discharged', 'Cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface WardHospital {
  id: string;
  name: string;
  hospital_code: string | null;
}

export interface WardBranch {
  id: string;
  name: string;
  branch_code: string | null;
  hospital_id: string;
  hospital_name: string | null;
}

export interface Room {
  id: string;
  hospital_id: string;
  hospital_name: string | null;
  branch_id: string;
  branch_name: string;
  room_number: string;
  room_name: string | null;
  room_type: RoomType;
  floor: string | null;
  description: string | null;
  status: 'Active' | 'Inactive';
  bed_count: number;
  available_beds: number;
  occupied_beds: number;
  created_at: string;
  updated_at: string;
}

export interface Bed {
  id: string;
  branch_id: string;
  branch_name: string;
  hospital_id: string | null;
  hospital_name: string | null;
  room_id: string;
  room_number: string;
  room_name: string | null;
  room_type: RoomType;
  floor: string | null;
  room_status: 'Active' | 'Inactive';
  bed_number: string;
  bed_type: RoomType | null;
  status: BedStatus;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface BedBooking {
  id: string;
  branch_id: string;
  branch_name: string;
  hospital_name: string | null;
  patient_id: string;
  patient_name: string;
  patient_phone: string | null;
  patient_code: string | null;
  room_id: string;
  room_number: string;
  room_name: string | null;
  room_type: RoomType;
  floor: string | null;
  bed_id: string;
  bed_number: string;
  bed_type: RoomType | null;
  admission_date: string;
  discharge_date: string | null;
  booking_status: BookingStatus;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingPatient {
  id: string;
  name: string;
  phone: string | null;
  patient_code: string | null;
}

export const ROOM_TYPE_TONE: Record<RoomType, BadgeTone> = {
  General: 'neutral',
  Private: 'violet',
  ICU: 'red',
};

export const BED_STATUS_TONE: Record<BedStatus, BadgeTone> = {
  Available: 'green',
  Occupied: 'blue',
  Maintenance: 'amber',
  Inactive: 'neutral',
};

export const BOOKING_STATUS_TONE: Record<BookingStatus, BadgeTone> = {
  Active: 'blue',
  Discharged: 'green',
  Cancelled: 'neutral',
};

/** What each room type means, and the colour of its dot on the form cards. */
export const ROOM_TYPE_INFO: Record<RoomType, { text: string; dot: string }> = {
  General: { text: 'Shared ward with several beds.', dot: '#64748b' },
  Private: { text: 'A room for one patient.', dot: '#8b5cf6' },
  ICU: { text: 'Intensive care beds.', dot: '#ef4444' },
};

/** What each bed status means, and the colour of its dot on the form cards. */
export const BED_STATUS_INFO: Record<BedStatus, { text: string; dot: string }> = {
  Available: { text: 'Free and can be booked.', dot: '#22c55e' },
  Occupied: { text: 'A patient is admitted to it.', dot: '#3b82f6' },
  Maintenance: { text: 'Being cleaned or repaired.', dot: '#f59e0b' },
  Inactive: { text: 'Out of service.', dot: '#94a3b8' },
};

/** "101 · Deluxe", or just the number when the room has no name. */
export const roomLabel = (r: { room_number: string; room_name: string | null }) =>
  r.room_name ? `${r.room_number} · ${r.room_name}` : r.room_number;

/** "11 Dec 2026, 10:30 AM" */
export function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const time = new Date(value).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${formatDate(value)}, ${time}`;
}

/** Value for a datetime-local input, in the user's own time zone. */
export function toDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
