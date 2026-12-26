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
  /** Where the patient is registered, e.g. to book a bed for them. */
  hospital_id?: string | null;
  branch_id?: string | null;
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

/**
 * Update payload. Optional fields take `null` to CLEAR the stored value;
 * a field that is left out (undefined) is not changed.
 */
export type UpdateExistingPatientPayload = { name?: string } & Partial<
  Record<Exclude<keyof CreateExistingPatientPayload, 'name' | 'previous_visits'>, string | null>
>;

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

  async update(id: string, payload: UpdateExistingPatientPayload): Promise<any> {
    const res = await api.put(`/patients/existing/${id}`, payload);
    return res.data;
  },

  async delete(id: string): Promise<boolean> {
    const res = await api.delete(`/patients/existing/${id}`);
    return res.data?.success ?? true;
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

  async downloadDocument(
    doc: { id: string; patient_id?: string; file_url?: string; file_name?: string; title?: string },
    patientIdFallback?: string,
  ): Promise<void> {
    const patientId = doc.patient_id || patientIdFallback;
    const fallbackName = doc.file_name || doc.title || 'medical-document';

    // 1. Try authenticated backend download endpoint first
    try {
      const endpoint = patientId
        ? `/patients/${patientId}/medical-documents/${doc.id}/download`
        : `/patients/medical-documents/${doc.id}/download`;
      const res = await api.get<Blob>(endpoint, {
        responseType: 'blob',
      });
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      const disposition =
        typeof res.headers?.['content-disposition'] === 'string'
          ? res.headers['content-disposition']
          : '';
      const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
      const filename = match?.[1] ? decodeURIComponent(match[1].trim()) : fallbackName;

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
      return;
    } catch (primaryErr) {
      console.warn('[downloadDocument] Primary download endpoint failed, trying proxy/stream fallback:', primaryErr);
    }

    // 2. Fallback: Proxy streaming through /api/proxy/image
    if (doc.file_url) {
      const proxyUrl = doc.file_url.includes('amazonaws.com')
        ? `/proxy/image?url=${encodeURIComponent(doc.file_url)}`
        : doc.file_url;
      const res = await api.get<Blob>(proxyUrl, {
        responseType: 'blob',
      });
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fallbackName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
      }, 1000);
    }
  },
};
