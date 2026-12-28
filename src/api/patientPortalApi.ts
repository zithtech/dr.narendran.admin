import type { Doctor } from '../components/DoctorModal';
import type { Prescription } from '../features/prescriptions/api/prescriptionsApi';
import type { Appointment, AppointmentSlot, DateSlotSummary } from '../types/appointment';
import api from '../utils/api';

export interface PatientPortalProfile {
  userId: string;
  linkedPatientId: string | null;
  patientIds: string[];
  username: string;
  name: string;
  phone: string | null;
  email: string | null;
  patientCode: string | null;
}

export interface PatientEmergencyContact {
  name: string;
  relation: string;
  phone: string;
}

/** The signed-in patient's own record. */
export interface PatientOwnProfile {
  id: string;
  patient_code: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  marital_status: string | null;
  occupation: string | null;
  blood_group: string | null;
  height_cm: string | null;
  weight_kg: string | null;
  address: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  profile_image_url: string | null;
  status: string;
  hospital_name: string | null;
  branch_name: string | null;
  created_at: string;
  emergency_contact: PatientEmergencyContact | null;
}

/** The fields a patient may change; phone and email are changed by the hospital. */
export type PatientOwnProfileUpdate = Partial<
  Pick<
    PatientOwnProfile,
    | 'name'
    | 'date_of_birth'
    | 'gender'
    | 'marital_status'
    | 'occupation'
    | 'address_line_1'
    | 'address_line_2'
    | 'city'
    | 'state'
    | 'pincode'
    | 'emergency_contact'
  >
>;

export interface PatientDoctorLocation {
  id: string;
  location_name: string;
  address: string | null;
  map_link: string | null;
  is_primary: boolean;
}

export interface PatientAppointmentSlot extends AppointmentSlot {
  isPast?: boolean;
}

export interface PatientDateSlotSummary extends Omit<DateSlotSummary, 'slots'> {
  slots: PatientAppointmentSlot[];
}

export interface PatientDoctorSlotsResponse {
  doctor: Doctor;
  locations: PatientDoctorLocation[];
  summaries: PatientDateSlotSummary[];
  nextAvailableSlot?: string;
}

export interface PatientAppointmentDoctorInfo {
  userId?: string;
  fullName?: string;
  qualifications?: string;
  specialty?: string;
  clinicName?: string;
  clinicAddress?: string;
  contactPhone?: string;
}

export interface PatientAppointmentItem extends Appointment {
  clinicName?: string;
  branchName?: string;
  prescriptionId?: string;
  prescriptionNumber?: string;
  doctor?: PatientAppointmentDoctorInfo;
  /** The patient's review of this visit, when there is one. */
  review?: PatientAppointmentReview;
}

export interface PatientAppointmentReview {
  id: string;
  rating: number;
  status: string;
  /** Still active and within the 30 days a review may be edited. */
  canEdit: boolean;
}

export type PatientAdmissionStatus =
  'Requested' | 'Active' | 'DischargeRequested' | 'Discharged' | 'Cancelled';

export interface PatientAdmissionPlace {
  ward: string | null;
  room: string | null;
  bed: string | null;
}

/** One of the signed-in patient's admissions, as the patient sees it. */
export interface PatientAdmission {
  id: string;
  admission_number: string;
  status: PatientAdmissionStatus;
  status_label: string;
  patient_name: string;
  patient_code: string | null;
  hospital_name: string | null;
  branch_name: string;
  ward_name: string | null;
  room: string | null;
  room_type: string | null;
  floor: string | null;
  bed: string | null;
  bed_type: string | null;
  admission_date: string;
  admitted_at: string | null;
  admission_type: string | null;
  admission_reason: string | null;
  attending_doctor_name: string | null;
  /** The nurse assigned to this admission in Bed Booking. */
  assigned_nurse: { name: string; role: string | null } | null;
  department: string | null;
  discharge: {
    requested_at: string | null;
    planned_date: string | null;
    reason: string | null;
    discharged_at: string | null;
  };
  cancelled: { at: string | null; reason: string | null } | null;
  transfers: {
    id: string;
    at: string;
    reason: string | null;
    from: PatientAdmissionPlace;
    to: PatientAdmissionPlace;
  }[];
  bed_stays: {
    id: string;
    started_at: string;
    ended_at: string | null;
    end_reason: string | null;
    ward: string | null;
    room: string;
    bed: string;
  }[];
}

export interface PatientAdmissions {
  patient: { name: string; patient_code: string | null } | null;
  current: PatientAdmission | null;
  history: PatientAdmission[];
}

export const patientPortalApi = {
  /** The signed-in patient's own admissions; the server takes the patient from the login. */
  async getMyAdmissions(): Promise<PatientAdmissions> {
    const res = await api.get<{ status: string; data: PatientAdmissions }>(
      'patient-portal/admissions',
    );
    return res.data.data;
  },

  async getMe(): Promise<PatientPortalProfile> {
    const res = await api.get<{ status: string; data: PatientPortalProfile }>('patient-portal/me');
    return res.data.data;
  },

  /** Null when the login is not linked to a patient record. */
  async getProfile(): Promise<PatientOwnProfile | null> {
    const res = await api.get<{ data: PatientOwnProfile | null }>('patient-portal/profile');
    return res.data.data;
  },

  async updateProfile(changes: PatientOwnProfileUpdate): Promise<PatientOwnProfile> {
    const res = await api.put<{ data: PatientOwnProfile }>('patient-portal/profile', changes);
    return res.data.data;
  },

  async uploadPhoto(file: File): Promise<PatientOwnProfile> {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post<{ data: PatientOwnProfile }>('patient-portal/profile/photo', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async removePhoto(): Promise<PatientOwnProfile> {
    const res = await api.delete<{ data: PatientOwnProfile }>('patient-portal/profile/photo');
    return res.data.data;
  },

  async getDoctors(filters?: {
    search?: string;
    speciality?: string;
    clinic?: string;
  }): Promise<Doctor[]> {
    const res = await api.get<{ status: string; data: Doctor[] }>('patient-portal/doctors', {
      params: filters,
    });
    const list = Array.isArray(res.data?.data) ? res.data.data : [];
    // Double-check active filter on client as well
    return list.filter(
      (d) => (d.status || 'ACTIVE').toUpperCase() === 'ACTIVE' && d.is_active !== false,
    );
  },

  async getDoctorById(doctorId: string): Promise<{
    doctor: Doctor;
    locations: PatientDoctorLocation[];
  }> {
    const res = await api.get<{
      status: string;
      data: { doctor: Doctor; locations: PatientDoctorLocation[] };
    }>(`patient-portal/doctors/${encodeURIComponent(doctorId)}`);
    return res.data.data;
  },

  async getDoctorSlots(
    doctorId: string,
    params?: { startDate?: string; days?: number; locationId?: string },
  ): Promise<PatientDoctorSlotsResponse> {
    const res = await api.get<{ status: string; data: PatientDoctorSlotsResponse }>(
      `patient-portal/doctors/${encodeURIComponent(doctorId)}/slots`,
      { params },
    );
    return res.data.data;
  },

  async bookAppointment(payload: {
    doctorId: string;
    slotId: string;
    purpose: string;
    patientNote?: string | undefined;
  }): Promise<Appointment> {
    const res = await api.post<{ status: string; data: Appointment }>(
      'patient-portal/appointments',
      payload,
    );
    return res.data.data;
  },

  async getMyAppointments(
    tab: 'upcoming' | 'history' = 'upcoming',
  ): Promise<PatientAppointmentItem[]> {
    const res = await api.get<{ status: string; data: PatientAppointmentItem[] }>(
      'patient-portal/appointments',
      { params: { tab } },
    );
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async cancelAppointment(appointmentId: string, reason?: string): Promise<Appointment> {
    const res = await api.post<{ status: string; data: Appointment }>(
      `patient-portal/appointments/${encodeURIComponent(appointmentId)}/cancel`,
      reason ? { reason } : {},
    );
    return res.data.data;
  },

  async rescheduleAppointment(
    appointmentId: string,
    payload: { newSlotId: string; reason?: string },
  ): Promise<Appointment> {
    const res = await api.post<{ status: string; data: Appointment }>(
      `patient-portal/appointments/${encodeURIComponent(appointmentId)}/reschedule`,
      payload,
    );
    return res.data.data;
  },

  async getMyPrescriptions(params?: { search?: string; status?: string }): Promise<Prescription[]> {
    const res = await api.get<{ status: string; data: Prescription[] }>(
      'patient-portal/prescriptions',
      { params },
    );
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async getMyPrescriptionById(prescriptionId: string): Promise<Prescription> {
    const res = await api.get<{ status: string; data: Prescription }>(
      `patient-portal/prescriptions/${encodeURIComponent(prescriptionId)}`,
    );
    return res.data.data;
  },
};
