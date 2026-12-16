import { CalendarCheck, ClipboardList, History, UserCheck, UserPlus, Users } from 'lucide-react';

import type { ExistingPatientListingItem } from '../api/existingPatientsApi';
import type { Patient } from '../components/PatientModal';
import type { StatItem } from '../components/ui/StatStrip';
import { monthKey } from '../lib/format';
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

function isIncomplete(
  p: Pick<StatPatient, 'phone' | 'email' | 'date_of_birth' | 'gender' | 'blood_group'>,
): boolean {
  return [p.phone, p.email, p.date_of_birth, p.gender, p.blood_group].some((v) => !v?.trim());
}

/** The last card of both patient lists. */
function incompleteStat(patients: Parameters<typeof isIncomplete>[0][]): StatItem {
  return {
    id: 'incomplete',
    label: 'Incomplete records',
    value: patients.filter(isIncomplete).length,
    note: 'Missing phone, email, DOB, gender or blood group',
    icon: ClipboardList,
    tone: 'attention',
  };
}

/** The six figures above the All Patients list. They cover every patient, whatever is filtered. */
export function patientStats(
  patients: StatPatient[],
  emailStatusOf: EmailStatusOf,
  now: Date,
): StatItem[] {
  return [...listStats(patients, 'patients', emailStatusOf, now), incompleteStat(patients)];
}

/** The six figures above the Existing Patients list. They cover every row, whatever is filtered. */
export function existingPatientStats(
  patients: ExistingPatientListingItem[],
  now: Date,
): StatItem[] {
  const total = patients.length;
  const active = patients.filter((p) => p.status === 'ACTIVE').length;

  const thisMonth = monthKey(now.toISOString());
  const lastMonth = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString());
  const addedIn = (month: string | null) =>
    patients.filter((p) => monthKey(p.created_at) === month).length;

  const visitCounts = patients.map((p) => Number(p.total_previous_visits) || 0);
  const visits = visitCounts.reduce((sum, n) => sum + n, 0);
  const withoutVisits = visitCounts.filter((n) => n === 0).length;
  const average = total ? Math.round((visits / total) * 10) / 10 : 0;

  return [
    {
      id: 'total',
      label: 'Total existing patients',
      value: total,
      note: `${withoutVisits} without a visit`,
      icon: Users,
    },
    {
      id: 'active',
      label: 'Active patients',
      value: active,
      note: `${total - active} inactive`,
      icon: UserCheck,
    },
    {
      id: 'new',
      label: 'New this month',
      value: addedIn(thisMonth),
      note: `${addedIn(lastMonth)} last month`,
      icon: UserPlus,
    },
    {
      id: 'visits',
      label: 'Previous visits',
      value: visits,
      note: `${average} per patient`,
      icon: History,
    },
    {
      id: 'visited',
      label: 'Last visit this month',
      value: patients.filter((p) => p.last_visit_date && monthKey(p.last_visit_date) === thisMonth)
        .length,
      note: 'Patients last seen this month',
      icon: CalendarCheck,
    },
    incompleteStat(patients),
  ];
}
