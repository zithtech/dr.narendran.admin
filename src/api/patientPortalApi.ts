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
}

export const patientPortalApi = {
  async getMe(): Promise<PatientPortalProfile> {
    const res = await api.get<{ status: string; data: PatientPortalProfile }>('patient-portal/me');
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

  async getMyAppointments(tab: 'upcoming' | 'history' = 'upcoming'): Promise<PatientAppointmentItem[]> {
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

  async getMyPrescriptions(params?: {
    search?: string;
    status?: string;
  }): Promise<Prescription[]> {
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
