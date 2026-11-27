import api from '../utils/api';

export interface PatientPreviousVisit {
  id: string;
  patient_id: string;
  visit_date: string;
  doctor_name: string | null;
  department: string | null;
  diagnosis: string | null;
  symptoms: string | null;
  treatment_details: string | null;
  consultation_notes: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  documents?: PatientMedicalDocument[];
}

export interface PatientMedicalDocument {
  id: string;
  patient_id: string;
  previous_visit_id?: string | null;
  medical_history_id?: string | null;
  document_type: string;
  title: string;
  file_name: string;
  file_url: string;
  file_type?: string | null;
  file_size?: number | null;
  document_date?: string | null;
  notes?: string | null;
  uploaded_by_name?: string | null;
  created_at: string;
}

export interface ExistingPatientListingItem {
  id: string;
  patient_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  blood_group: string | null;
  address: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  total_previous_visits: number;
  last_visit_date: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface CreatePreviousVisitPayload {
  visit_date: string;
  doctor_name?: string;
  department?: string;
  diagnosis?: string;
  symptoms?: string;
  treatment_details?: string;
  consultation_notes?: string;
}

export interface CreateExistingPatientPayload {
  name: string;
  phone?: string | undefined;
  email?: string | undefined;
  date_of_birth?: string | undefined;
  gender?: string | undefined;
  blood_group?: string | undefined;
  address?: string | undefined;
  address_line_1?: string | undefined;
  address_line_2?: string | undefined;
  city?: string | undefined;
  state?: string | undefined;
  pincode?: string | undefined;
  previous_visits?: CreatePreviousVisitPayload[] | undefined;
}

export interface ExistingPatientDetailResponse {
  patient: ExistingPatientListingItem & { [key: string]: any };
  previous_visits: PatientPreviousVisit[];
  medical_documents: PatientMedicalDocument[];
}

export const existingPatientsApi = {
  async list(params?: {
    search?: string | undefined;
    gender?: string | undefined;
    blood_group?: string | undefined;
    page?: number | undefined;
    limit?: number | undefined;
  }): Promise<{
    items: ExistingPatientListingItem[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const res = await api.get('/patients/existing', { params });
    return res.data;
  },

  async getById(id: string): Promise<ExistingPatientDetailResponse> {
    const res = await api.get(`/patients/existing/${id}`);
    return res.data;
  },

  async create(payload: CreateExistingPatientPayload): Promise<{
    patient: any;
    previous_visits: PatientPreviousVisit[];
  }> {
    const res = await api.post('/patients/existing', payload);
    return res.data;
  },

  async update(id: string, payload: Partial<CreateExistingPatientPayload>): Promise<any> {
    const res = await api.put(`/patients/existing/${id}`, payload);
    return res.data;
  },

  async addVisit(
    patientId: string,
    visit: CreatePreviousVisitPayload,
  ): Promise<PatientPreviousVisit> {
    const res = await api.post(`/patients/${patientId}/previous-visits`, visit);
    return res.data;
  },

  async updateVisit(
    patientId: string,
    visitId: string,
    visit: Partial<CreatePreviousVisitPayload>,
  ): Promise<PatientPreviousVisit> {
    const res = await api.put(`/patients/${patientId}/previous-visits/${visitId}`, visit);
    return res.data;
  },

  async deleteVisit(patientId: string, visitId: string): Promise<boolean> {
    const res = await api.delete(`/patients/${patientId}/previous-visits/${visitId}`);
    return res.data?.success ?? true;
  },

  async uploadDocument(
    patientId: string,
    formData: FormData,
  ): Promise<PatientMedicalDocument> {
    const res = await api.post(`/patients/${patientId}/medical-documents`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  async deleteDocument(patientId: string, documentId: string): Promise<boolean> {
    const res = await api.delete(`/patients/${patientId}/medical-documents/${documentId}`);
    return res.data?.success ?? true;
  },
};
