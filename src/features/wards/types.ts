import type { BadgeTone } from '../../components/ui/primitives';
import { formatDate } from '../../lib/format';

export const ROOM_TYPES = ['General', 'Private', 'ICU', 'Isolation'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export type ActiveStatus = 'Active' | 'Inactive';

/** Whether a bed is in use. Whether a patient is in it is its occupancy. */
export const BED_STATUSES = ['Active', 'Inactive'] as const;
export type BedStatus = (typeof BED_STATUSES)[number];
export const BED_OCCUPANCY = ['Available', 'Occupied'] as const;
export type BedOccupancy = (typeof BED_OCCUPANCY)[number];

/**
 * Requested: waiting for admission (To Admit). Active: in a bed (Admitted).
 * DischargeRequested: discharge started, still in the bed (To Discharge).
 */
export const BOOKING_STATUSES = [
  'Requested',
  'Active',
  'DischargeRequested',
  'Discharged',
  'Cancelled',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ADMISSION_TYPES = ['Emergency', 'Elective', 'Day Care', 'Referral'] as const;
export type AdmissionType = (typeof ADMISSION_TYPES)[number];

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
  status?: string;
}

export interface Ward {
  id: string;
  hospital_id: string;
  hospital_name: string | null;
  branch_id: string;
  branch_name: string;
  ward_name: string;
  ward_code: string;
  description: string | null;
  status: ActiveStatus;
  room_count: number;
  active_rooms: number;
  capacity: number;
  bed_count: number;
  available_beds: number;
  occupied_beds: number;
  created_at: string;
  updated_at: string;
}

export interface Room {
  id: string;
  hospital_id: string;
  hospital_name: string | null;
  branch_id: string;
  branch_name: string;
  /** Null for rooms made before wards existed. */
  ward_id: string | null;
  ward_name: string | null;
  ward_code: string | null;
  ward_status: ActiveStatus | null;
  room_number: string;
  room_name: string | null;
  room_type: RoomType;
  floor: string | null;
  capacity: number;
  layout_rows: number;
  layout_columns: number;
  status: ActiveStatus;
  bed_count: number;
  active_beds: number;
  available_beds: number;
  occupied_beds: number;
  created_at: string;
  updated_at: string;
}

export interface BedTagRef {
  id: string;
  name: string;
  status: ActiveStatus;
}

export interface Bed {
  id: string;
  branch_id: string;
  branch_name: string;
  hospital_id: string | null;
  hospital_name: string | null;
  ward_id: string | null;
  ward_name: string | null;
  ward_code: string | null;
  ward_status: ActiveStatus | null;
  room_id: string;
  room_number: string;
  room_name: string | null;
  room_type: RoomType;
  floor: string | null;
  room_status: ActiveStatus;
  layout_rows: number;
  layout_columns: number;
  bed_number: string;
  bed_name: string | null;
  bed_type_id: string | null;
  bed_type: string | null;
  row_position: number;
  column_position: number;
  tags: BedTagRef[];
  status: BedStatus;
  occupancy: BedOccupancy;
  /** A new patient can be put in it now. */
  bookable: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

/** A bed type or a bed tag: the short lists each hospital keeps for itself. */
export interface CatalogEntry {
  id: string;
  name: string;
  description: string | null;
  status: ActiveStatus;
  bed_count: number;
  /** Bed types only: the room types its beds can be used in. */
  room_types?: RoomType[];
  /** Bed types only: the tags its beds can carry. */
  tag_ids?: string[];
  /** Bed tags only: the bed types that can carry it. */
  bed_type_ids?: string[];
  created_at: string;
  updated_at: string;
}

export interface BedBooking {
  id: string;
  /** Given by the backend when the admission is created, e.g. ADM-2026-00001. */
  admission_number: string | null;
  branch_id: string;
  branch_name: string;
  hospital_id: string | null;
  hospital_name: string | null;
  patient_id: string;
  patient_name: string;
  patient_phone: string | null;
  patient_gender: string | null;
  patient_date_of_birth: string | null;
  patient_code: string | null;
  ward_id: string | null;
  ward_name: string | null;
  ward_code: string | null;
  /** Room and bed are null while the patient waits for admission. */
  room_id: string | null;
  room_number: string | null;
  room_name: string | null;
  room_type: RoomType | null;
  floor: string | null;
  bed_id: string | null;
  bed_number: string | null;
  bed_name: string | null;
  bed_type: string | null;
  admission_date: string;
  admitted_at: string | null;
  admission_type: AdmissionType | null;
  admission_reason: string | null;
  attending_doctor_id: string | null;
  attending_doctor_name: string | null;
  /** The nurse from Staff Management assigned to this admission. */
  assigned_nurse_id: string | null;
  assigned_nurse_name: string | null;
  assigned_nurse_role: string | null;
  assigned_nurse_phone: string | null;
  department: string | null;
  discharge_requested_at: string | null;
  discharge_planned_date: string | null;
  discharge_reason: string | null;
  discharge_requested_by_name: string | null;
  discharge_date: string | null;
  discharge_notes: string | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  cancelled_by_name: string | null;
  created_by_name: string | null;
  booking_status: BookingStatus;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingPatient {
  id: string;
  name: string;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  patient_code: string | null;
  email?: string | null;
  blood_group?: string | null;
  /** The branch the patient is registered at; null when none yet. */
  branch_id?: string | null;
  branch_name?: string | null;
  hospital_id?: string | null;
}

export interface BookingDoctor {
  id: string;
  name: string;
  specialization: string | null;
}

/** A Staff Management record with a nurse role, as offered for an admission. */
export interface BookingNurse {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  staff_code: string | null;
}

export type BookingEventType =
  | 'Requested'
  | 'Admitted'
  | 'Edited'
  | 'Transferred'
  | 'DischargeRequested'
  | 'DischargeRequestWithdrawn'
  | 'Discharged'
  | 'Cancelled';

export interface BookingEvent {
  id: string;
  event_type: BookingEventType;
  reason: string | null;
  performed_by_name: string | null;
  occurred_at: string;
  from_bed_number: string | null;
  from_room_number: string | null;
  from_ward_name: string | null;
  to_bed_number: string | null;
  to_room_number: string | null;
  to_ward_name: string | null;
  /**
   * A patient correction: whose admission it was recorded as, and whose it became. Only in
   * the staff history (bed-bookings/:id/history); the patient portal never gets these.
   */
  from_patient_id?: string | null;
  from_patient_name?: string | null;
  from_patient_code?: string | null;
  to_patient_id?: string | null;
  to_patient_name?: string | null;
  to_patient_code?: string | null;
}

export interface BedAssignment {
  id: string;
  started_at: string;
  ended_at: string | null;
  end_reason: 'Transfer' | 'Discharge' | 'Cancel' | null;
  transfer_reason: string | null;
  created_by_name: string | null;
  ended_by_name: string | null;
  bed_number: string;
  room_number: string;
  ward_name: string | null;
}

export interface BookingHistory {
  events: BookingEvent[];
  assignments: BedAssignment[];
}

export const ROOM_TYPE_TONE: Record<RoomType, BadgeTone> = {
  General: 'neutral',
  Private: 'violet',
  ICU: 'red',
  Isolation: 'amber',
};

export const OCCUPANCY_TONE: Record<BedOccupancy, BadgeTone> = {
  Available: 'green',
  Occupied: 'blue',
};

/** What people call each stage of an admission. */
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  Requested: 'To admit',
  Active: 'Admitted',
  DischargeRequested: 'To discharge',
  Discharged: 'Discharged',
  Cancelled: 'Cancelled',
};

export const BOOKING_STATUS_TONE: Record<BookingStatus, BadgeTone> = {
  Requested: 'amber',
  Active: 'blue',
  DischargeRequested: 'violet',
  Discharged: 'green',
  Cancelled: 'neutral',
};

/** A patient is in a bed while admitted or waiting for discharge. */
export const inBed = (b: Pick<BedBooking, 'booking_status'>) =>
  b.booking_status === 'Active' || b.booking_status === 'DischargeRequested';

/** What each room type means, and the colour of its dot on the form cards. */
export const ROOM_TYPE_INFO: Record<RoomType, { text: string; dot: string }> = {
  General: { text: 'Shared room, e.g. 4, 6 or 8 beds.', dot: '#64748b' },
  Private: { text: 'One patient: a single bed, 1 × 1.', dot: '#8b5cf6' },
  ICU: { text: 'Intensive care, up to 20 beds.', dot: '#ef4444' },
  Isolation: { text: 'Kept apart, 1 to 10 beds.', dot: '#f59e0b' },
};

/** "101 · Deluxe", or just the number when the room has no name. */
export const roomLabel = (r: { room_number: string | null; room_name: string | null }) =>
  r.room_name ? `${r.room_number ?? '—'} · ${r.room_name}` : (r.room_number ?? '—');

/** "B1 · Window bed", or just the number. */
export const bedLabel = (b: { bed_number: string | null; bed_name: string | null }) =>
  b.bed_name ? `${b.bed_number ?? '—'} · ${b.bed_name}` : (b.bed_number ?? '—');

/** "General Ward (GW)" */
export const wardLabel = (w: { ward_name: string | null; ward_code: string | null }) =>
  w.ward_name ? (w.ward_code ? `${w.ward_name} (${w.ward_code})` : w.ward_name) : null;

/** "Ward A · Room 101 · Bed B1", leaving out what is not known. */
export function placeLabel(b: {
  ward_name: string | null;
  room_number: string | null;
  bed_number: string | null;
}): string {
  if (!b.bed_number) return 'No bed yet';
  return [b.ward_name, b.room_number && `Room ${b.room_number}`, `Bed ${b.bed_number}`]
    .filter(Boolean)
    .join(' · ');
}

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

/** Value for a date input, in the user's own time zone. */
export const toDateInput = (date: Date): string => toDateTimeInput(date).slice(0, 10);

/**
 * Calendar days from the From date to the To date (date or datetime-local values),
 * or null when either is missing or To is before From.
 */
export function stayDays(from: string, to: string): number | null {
  if (!from || !to) return null;
  const day = (value: string) => new Date(`${value.slice(0, 10)}T00:00`).getTime();
  const days = Math.round((day(to) - day(from)) / 86_400_000);
  return Number.isNaN(days) || days < 0 ? null : days;
}

/** "Same day", "1 day", "4 days". */
export const stayText = (days: number) =>
  days === 0 ? 'Same day' : `${days} day${days === 1 ? '' : 's'}`;

/** "34 yrs", from a date of birth. */
export function ageOf(dateOfBirth: string | null, now = Date.now()): string | null {
  if (!dateOfBirth) return null;
  const born = new Date(dateOfBirth);
  if (Number.isNaN(born.getTime())) return null;
  const years = Math.floor((now - born.getTime()) / (365.25 * 86_400_000));
  return years >= 0 ? `${years} yr${years === 1 ? '' : 's'}` : null;
}
