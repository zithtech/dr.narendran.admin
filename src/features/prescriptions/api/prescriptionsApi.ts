import api from '../../../utils/api';
import type { PatientReferral } from '../../patient_referrals/api/patientReferralsApi';

export interface PrescriptionMedicineItem {
  id?: string | undefined;
  prescription_id?: string | undefined;
  medicine_id?: string | undefined;
  medicine_name: string;
  strength?: string | undefined;
  dosage?: string | undefined;
  frequency?: string | undefined;
  duration?: string | undefined;
  food_instruction?: string | undefined;
  instructions?: string | undefined;
  prescribed_quantity?: number | undefined;
  generic_name?: string | undefined;
  dosage_form?: string | undefined;
  manufacturer?: string | undefined;
  therapeutic_category?: string | undefined;
  mrp?: number | null | undefined;
  final_price?: number | null | undefined;
  available_quantity?: number | null | undefined;
}

export interface PrescribedLabTestItem {
  id?: string | undefined;
  prescription_id?: string | undefined;
  lab_test_id?: string | undefined;
  test_name: string;
  instructions?: string | undefined;
  lab_id?: string | undefined;
  lab_name?: string | undefined;
  lab_city?: string | undefined;
  lab_address?: string | undefined;
  lab_phone?: string | undefined;
  lab_email?: string | undefined;
  lab_timings?: string | undefined;
}

export interface Prescription {
  id: string;
  prescription_number?: string | undefined;
  patient_id?: string | undefined;
  patient_code?: string | undefined;
  patient_name?: string | undefined;
  patient_phone?: string | undefined;
  patient_gender?: string | undefined;
  patient_dob?: string | undefined;
  appointment_id?: string | null | undefined;
  prescription_date: string;
  status: 'active' | 'completed' | 'expired' | 'cancelled';
  additional_notes?: string | undefined;
  diagnosis?: string | undefined;
  doctor: {
    id: string;
    name: string;
    specialization?: string | undefined;
    specialty?: string | undefined;
  };
  medicines_count: number;
  medicines: PrescriptionMedicineItem[];
  lab_tests_count?: number | undefined;
  lab_tests?: PrescribedLabTestItem[] | undefined;
  /** Referrals printed on this prescription (cancelled ones left out). */
  referrals?: PatientReferral[] | undefined;
  created_at: string;
  prescription_type?: string | undefined;
  image_url?: string | undefined;
  prescription_image_url?: string | undefined;
  prescription_url?: string | undefined;
  follow_up_days?: number | null | undefined;
  follow_up_date?: string | null | undefined;
  follow_up_status?: string | null | undefined;
  patient_blood_pressure?: string | null | undefined;
  patient_blood_sugar?: string | null | undefined;
  patient_body_temperature?: string | null | undefined;
  patient_height_cm?: number | null | undefined;
  patient_weight_kg?: number | null | undefined;
  patient_blood_group?: string | null | undefined;
  patient_custom_vitals?: any;
  vitals?: {
    blood_pressure?: string | null | undefined;
    blood_sugar?: string | null | undefined;
    body_temperature?: string | null | undefined;
    height_cm?: number | null | undefined;
    weight_kg?: number | null | undefined;
    blood_group?: string | null | undefined;
    bmi?: string | null | undefined;
    custom_vitals?: any;
  } | undefined;
}

export interface CreatePrescriptionPayload {
  patientId: string;
  doctorId?: string | undefined;
  appointmentId?: string | undefined;
  markAppointmentCompleted?: boolean | undefined;
  diagnosis?: string | undefined;
  generalInstructions?: string | undefined;
  prescriptionType?: 'system' | 'upload' | undefined;
  imageUrl?: string | undefined;
  followUpDays?: number | string | undefined;
  followUpDate?: string | undefined;
  vitals?: {
    blood_pressure?: string | null | undefined;
    blood_sugar?: string | null | undefined;
    body_temperature?: string | null | undefined;
    height_cm?: number | string | null | undefined;
    weight_kg?: number | string | null | undefined;
    blood_group?: string | null | undefined;
    custom_vitals?: any;
  } | undefined;
  medicines?: {
    medicineId?: string | undefined;
    name: string;
    strength?: string | undefined;
    dosage: string;
    frequency: string;
    duration: string;
    mealTiming?: string | undefined;
    instructions?: string | undefined;
    prescribedQuantity?: number | undefined;
  }[] | undefined;
  labTests?: {
    labTestId?: string | undefined;
    testName: string;
    instructions?: string | undefined;
    labId?: string | undefined;
  }[] | undefined;
}

export interface UpdatePrescriptionPayload {
  diagnosis?: string | undefined;
  generalInstructions?: string | undefined;
  status?: ('active' | 'completed' | 'expired' | 'cancelled') | undefined;
  followUpDays?: number | string | undefined;
  followUpDate?: string | undefined;
  medicines?: {
    medicineId?: string | undefined;
    name: string;
    strength?: string | undefined;
    dosage: string;
    frequency: string;
    duration: string;
    mealTiming?: string | undefined;
    instructions?: string | undefined;
    prescribedQuantity?: number | undefined;
  }[] | undefined;
  labTests?: {
    labTestId?: string | undefined;
    testName: string;
    instructions?: string | undefined;
    labId?: string | undefined;
  }[] | undefined;
}

export const prescriptionsApi = {
  async getAll(params?: {
    patient_id?: string | undefined;
    user_id?: string | undefined;
    appointment_id?: string | undefined;
    doctor_id?: string | undefined;
    status?: string | undefined;
    tab?: string | undefined;
    search?: string | undefined;
    limit?: number | undefined;
    offset?: number | undefined;
  }): Promise<Prescription[]> {
    const res = await api.get('/prescriptions', { params });
    return res.data?.data || [];
  },

  async getById(id: string): Promise<Prescription> {
    const res = await api.get(`/prescriptions/${id}`);
    return res.data?.data;
  },

  async getByPatient(patientId: string): Promise<Prescription[]> {
    const res = await api.get(`/prescriptions/patient/${patientId}`);
    return res.data?.data || [];
  },

  async getByAppointment(appointmentId: string): Promise<Prescription[]> {
    const res = await api.get(`/prescriptions/appointment/${appointmentId}`);
    return res.data?.data || [];
  },

  async create(payload: CreatePrescriptionPayload): Promise<Prescription> {
    const res = await api.post('/prescriptions', payload);
    return res.data?.data;
  },

  async update(id: string, payload: UpdatePrescriptionPayload): Promise<Prescription> {
    const res = await api.put(`/prescriptions/${id}`, payload);
    return res.data?.data;
  },

  /**
   * The same save sent with the Prescriptions table's view (`view`), so the answer also
   * carries `list`: the row as the table shows it and the table's figures (saveWithView).
   */
  updateInView(
    id: string,
    payload: UpdatePrescriptionPayload,
    view: Record<string, string | number | undefined> | undefined,
  ) {
    return api.put<{ data: Prescription; list?: unknown }>(
      `/prescriptions/${id}`,
      payload,
      view ? { params: view } : undefined,
    );
  },

  async downloadPdf(id: string, filenameFallback?: string): Promise<void> {
    const res = await api.get<Blob>(`/prescriptions/${id}/pdf`, {
      responseType: 'blob',
    });
    const blob =
      res.data instanceof Blob
        ? res.data
        : new Blob([res.data], { type: 'application/pdf' });
    const disposition =
      typeof res.headers?.['content-disposition'] === 'string'
        ? res.headers['content-disposition']
        : '';
    const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
    const filename =
      match?.[1]?.trim() || filenameFallback || `prescription-${id.slice(0, 8)}.pdf`;

    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      window.URL.revokeObjectURL(blobUrl);
    }, 1000);
  },
};
