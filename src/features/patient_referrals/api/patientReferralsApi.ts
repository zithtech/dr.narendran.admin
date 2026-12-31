import api from '../../../utils/api';

export type ReferralTargetType = 'DOCTOR' | 'ALLIANCE_DOCTOR' | 'REFERRAL_PARTNER' | 'OTHER';
export type ReferralUrgency = 'ROUTINE' | 'SOON' | 'URGENT';
export type ReferralStatus = 'REFERRED' | 'SEEN' | 'CANCELLED';

/** The patient sent on to another doctor or specialist. */
export interface PatientReferral {
  id: string;
  patient_id: string;
  prescription_id: string | null;
  prescription_number: string | null;
  referring_doctor_id: string | null;
  referring_doctor_name: string | null;
  target_type: ReferralTargetType;
  target_doctor_id: string | null;
  target_alliance_doctor_id: string | null;
  target_referral_id: string | null;
  target_name: string;
  target_phone: string | null;
  target_place: string | null;
  specialty: string | null;
  reason: string;
  urgency: ReferralUrgency;
  notes: string | null;
  status: ReferralStatus;
  referred_on: string;
  created_at: string;
  updated_at: string;
}

/** Someone a patient can be referred to: one of the hospital's doctors, an alliance doctor or a referral partner. */
export interface ReferralTarget {
  id: string;
  type: Exclude<ReferralTargetType, 'OTHER'>;
  name: string;
  specialty: string | null;
  place: string | null;
}

export interface ReferralTargets {
  targets: ReferralTarget[];
  specialties: string[];
}

export interface NewPatientReferral {
  target_type: ReferralTargetType;
  target_id?: string | null | undefined;
  target_name?: string | null | undefined;
  specialty?: string | null | undefined;
  reason: string;
  urgency: ReferralUrgency;
  notes?: string | null | undefined;
  prescription_id?: string | null | undefined;
}

export type PatientReferralChanges = Partial<
  Pick<
    PatientReferral,
    'specialty' | 'reason' | 'urgency' | 'notes' | 'prescription_id' | 'status' | 'referred_on'
  >
>;

export const REFERRAL_TARGET_LABELS: Record<ReferralTargetType, string> = {
  DOCTOR: 'Our doctor',
  ALLIANCE_DOCTOR: 'Alliance doctor',
  REFERRAL_PARTNER: 'Referral partner',
  OTHER: 'Outside specialist',
};

export const REFERRAL_URGENCY_LABELS: Record<ReferralUrgency, string> = {
  ROUTINE: 'Routine',
  SOON: 'Soon',
  URGENT: 'Urgent',
};

export const REFERRAL_STATUS_LABELS: Record<ReferralStatus, string> = {
  REFERRED: 'Referred',
  SEEN: 'Seen',
  CANCELLED: 'Cancelled',
};

const base = (patientId: string) => `patients/${encodeURIComponent(patientId)}`;

export const patientReferralsApi = {
  async list(patientId: string): Promise<PatientReferral[]> {
    const res = await api.get<PatientReferral[]>(`${base(patientId)}/referrals`);
    return Array.isArray(res.data) ? res.data : [];
  },

  async targets(patientId: string): Promise<ReferralTargets> {
    const res = await api.get<ReferralTargets>(`${base(patientId)}/referral-targets`);
    return { targets: res.data?.targets ?? [], specialties: res.data?.specialties ?? [] };
  },

  async create(patientId: string, data: NewPatientReferral): Promise<PatientReferral> {
    const res = await api.post<PatientReferral>(`${base(patientId)}/referrals`, data);
    return res.data;
  },

  async update(
    patientId: string,
    id: string,
    changes: PatientReferralChanges,
  ): Promise<PatientReferral> {
    const res = await api.put<PatientReferral>(
      `${base(patientId)}/referrals/${encodeURIComponent(id)}`,
      changes,
    );
    return res.data;
  },

  async remove(patientId: string, id: string): Promise<void> {
    await api.delete(`${base(patientId)}/referrals/${encodeURIComponent(id)}`);
  },
};
