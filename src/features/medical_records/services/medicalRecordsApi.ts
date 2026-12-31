import api from '../../../utils/api';
import type {
  MedicalRecord,
  MedicalRecordsFilterParams,
  MedicalRecordsListResponse,
  PatientDossier,
  RecordListChange,
  RecordListParams,
  UpdateMedicalRecordPayload,
  UploadMedicalRecordPayload,
} from '../types/medicalRecords';

export const medicalRecordsApi = {
  async getMedicalRecords(
    params: MedicalRecordsFilterParams = {}
  ): Promise<MedicalRecordsListResponse> {
    const res = await api.get('medical-records', { params });
    return res.data;
  },

  /** Every figure of the page (see recordStats), for this month and the last as plain days. */
  async getCounts(days: Record<string, string>): Promise<Record<string, number>> {
    const res = await api.get<Record<string, number>>('medical-records/counts', { params: days });
    return res.data;
  },

  async getPatientDossier(patientId: string): Promise<PatientDossier> {
    const res = await api.get(`medical-records/patients/${patientId}/dossier`);
    return res.data;
  },

  async uploadMedicalRecord(
    payload: UploadMedicalRecordPayload,
    listParams?: RecordListParams,
  ): Promise<MedicalRecord & RecordListChange> {
    const formData = new FormData();
    formData.append('file', payload.file);
    formData.append('patientId', payload.patientId);
    formData.append('testName', payload.testName);

    if (payload.reportDate) {
      formData.append('reportDate', payload.reportDate);
    }
    if (payload.notes) {
      formData.append('notes', payload.notes);
    }
    if (payload.prescriptionLabTestId) {
      formData.append('prescriptionLabTestId', payload.prescriptionLabTestId);
    }
    if (payload.isExternal !== undefined) {
      formData.append('isExternal', String(payload.isExternal));
    }
    if (payload.allowDuplicate !== undefined) {
      formData.append('allowDuplicate', String(payload.allowDuplicate));
    }

    const res = await api.post('medical-records/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      ...(listParams ? { params: listParams } : {}),
    });
    return res.data;
  },

  async updateMedicalRecord(
    id: string,
    updates: UpdateMedicalRecordPayload,
    listParams?: RecordListParams,
  ): Promise<MedicalRecord & RecordListChange> {
    const res = await api.patch(
      `medical-records/${id}`,
      updates,
      listParams ? { params: listParams } : undefined,
    );
    return res.data;
  },

  async deleteMedicalRecord(
    id: string,
    listParams?: RecordListParams,
  ): Promise<{ success: boolean; message: string } & RecordListChange> {
    const res = await api.delete(
      `medical-records/${id}`,
      listParams ? { params: listParams } : undefined,
    );
    return res.data;
  },

  /**
   * A short-lived pre-signed S3 link for viewing the record's document. `url`
   * is null when the API cannot give a direct S3 link; use getDocumentBlob then.
   */
  async getPreviewUrl(
    id: string
  ): Promise<{ url: string | null; expiresIn: number; fileName: string; fileType: string }> {
    const res = await api.get<{ url: string | null; expiresIn: number; fileName: string; fileType: string }>(
      `medical-records/${id}/preview-url`
    );
    return res.data;
  },

  /** The record's document, streamed by the API from S3 (sent with the Authorization header). */
  async getDocumentBlob(id: string): Promise<Blob> {
    const res = await api.get<Blob>(`medical-records/${id}/file`, { responseType: 'blob' });
    return res.data;
  },

  async getDownloadUrl(
    id: string
  ): Promise<{ downloadUrl: string; fileName: string; fileType: string }> {
    const res = await api.get(`medical-records/${id}/download`);
    return res.data;
  },

  async getAllPatients(): Promise<Array<{ id: string; name: string; phone?: string | null; email?: string | null }>> {
    try {
      const timelineRes = await api.get('admin/patient-timelines/patients', {
        params: { limit: 100 },
      });
      const timelineList = timelineRes.data?.data || timelineRes.data?.patients || [];
      if (Array.isArray(timelineList) && timelineList.length > 0) {
        return timelineList;
      }
    } catch {
      // Fallback
    }

    try {
      const res = await api.get('patients');
      const rawList = Array.isArray(res.data) ? res.data : (res.data?.data || res.data?.patients || []);
      return Array.isArray(rawList) ? rawList : [];
    } catch {
      return [];
    }
  },

  async searchPatients(query: string): Promise<Array<{ id: string; name: string; phone?: string | null; email?: string | null }>> {
    if (!query.trim()) return [];
    try {
      const res = await api.get('admin/patient-timelines/patients', {
        params: { search: query.trim(), limit: 10 },
      });
      const rawList = res.data?.data || res.data?.patients || [];
      if (Array.isArray(rawList) && rawList.length > 0) {
        return rawList;
      }
    } catch {
      // Fallback below
    }

    try {
      const res = await api.get('patients');
      const rawList = Array.isArray(res.data) ? res.data : (res.data?.data || res.data?.patients || []);
      const q = query.trim().toLowerCase();
      return rawList.filter((p: any) =>
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.phone && p.phone.toLowerCase().includes(q)) ||
        (p.email && p.email.toLowerCase().includes(q))
      );
    } catch {
      return [];
    }
  },
};
