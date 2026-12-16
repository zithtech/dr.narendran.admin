import { UserX } from 'lucide-react';

import type { Doctor } from '../components/DoctorModal';
import type { StatItem } from '../components/ui/StatStrip';
import { type EmailStatusOf, listStats } from './listStats';

type StatDoctor = Pick<Doctor, 'id' | 'status' | 'created_at' | 'hospital_id' | 'user_account_id'>;

/** The six figures above the Doctors list. They cover every doctor, whatever is filtered. */
export function doctorStats(
  doctors: StatDoctor[],
  emailStatusOf: EmailStatusOf,
  now: Date,
): StatItem[] {
  const linked = doctors.filter((d) => d.user_account_id).length;
  return [
    ...listStats(doctors, 'doctors', emailStatusOf, now),
    {
      id: 'no-login',
      label: 'No app login',
      value: doctors.length - linked,
      note: `${linked} with an account`,
      icon: UserX,
      tone: 'attention',
    },
  ];
}
