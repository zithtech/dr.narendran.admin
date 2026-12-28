import { CalendarCheck, ClipboardList, History, UserCheck, UserPlus, Users } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { ListFigures } from '../hooks/useServerResource';
import { type EmailCounts, listStats } from './listStats';
import { addedLately, readFigures } from './networkStats';

/** The last card of both patient lists. */
function incompleteStat(list: ListFigures): StatItem {
  return {
    id: 'incomplete',
    label: 'Incomplete records',
    value: readFigures(list).stat('incomplete'),
    note: 'Missing phone, email, DOB, gender or blood group',
    icon: ClipboardList,
    tone: 'attention',
  };
}

/** The six figures above the All Patients list. They cover every patient, whatever is filtered. */
export function patientStats(list: ListFigures, emails: EmailCounts, now: Date): StatItem[] {
  return [...listStats(list, 'patients', emails, now), incompleteStat(list)];
}

/** The six figures above the Existing Patients list. They cover every row, whatever is filtered. */
export function existingPatientStats(list: ListFigures, now: Date): StatItem[] {
  const { total, months, count, stat } = readFigures(list);
  const active = count('status', 'ACTIVE');
  const { thisMonth, lastMonth } = addedLately(months, now);
  const average = total ? Math.round((stat('visits') / total) * 10) / 10 : 0;

  return [
    {
      id: 'total',
      label: 'Total existing patients',
      value: total,
      note: `${stat('withoutVisits')} without a visit`,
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
      value: thisMonth,
      note: `${lastMonth} last month`,
      icon: UserPlus,
    },
    {
      id: 'visits',
      label: 'Previous visits',
      value: stat('visits'),
      note: `${average} per patient`,
      icon: History,
    },
    {
      id: 'visited',
      label: 'Last visit this month',
      value: stat('visitedThisMonth'),
      note: 'Patients last seen this month',
      icon: CalendarCheck,
    },
    incompleteStat(list),
  ];
}
