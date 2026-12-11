import { ClipboardList } from 'lucide-react';

import type { Patient } from '../components/PatientModal';
import type { StatItem } from '../components/ui/StatStrip';
import { type EmailStatusOf, listStats } from './listStats';

type StatPatient = Pick<
  Patient,
  | 'id'
  | 'status'
  | 'created_at'
  | 'hospital_id'
  | 'phone'
  | 'email'
  | 'date_of_birth'
  | 'gender'
  | 'blood_group'
>;

function isIncomplete(p: StatPatient): boolean {
  return [p.phone, p.email, p.date_of_birth, p.gender, p.blood_group].some((v) => !v?.trim());
}

/** The six figures above the All Patients list. They cover every patient, whatever is filtered. */
export function patientStats(
  patients: StatPatient[],
  emailStatusOf: EmailStatusOf,
  now: Date,
): StatItem[] {
  return [
    ...listStats(patients, 'patients', emailStatusOf, now),
    {
      id: 'incomplete',
      label: 'Incomplete records',
      value: patients.filter(isIncomplete).length,
      note: 'Missing phone, email, DOB, gender or blood group',
      icon: ClipboardList,
      tone: 'attention',
    },
  ];
}
