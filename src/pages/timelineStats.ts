import { CalendarPlus, Mars, UserCheck, UserPlus, Users, Venus } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import { patientTimelinesApi } from '../features/timelines/services/patientTimelinesApi';
import { type Counts, loadCounts } from '../hooks/useCountedServerResource';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type TimelineCounts = Counts<
  'total' | 'active' | 'month' | 'lastMonth' | 'week' | 'male' | 'female' | 'other'
>;

type CountParams = NonNullable<Parameters<typeof patientTimelinesApi.getPatients>[0]>;

const countPatients = (params: CountParams) => async (): Promise<number> =>
  (await patientTimelinesApi.getPatients({ ...params, page: 1, limit: 1 })).pagination.totalCount;

/** Every figure in one request; an older backend without it is asked one figure at a time. */
export async function loadTimelineCounts(now: Date): Promise<TimelineCounts> {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  try {
    const counts = (await patientTimelinesApi.getCounts({
      monthFrom: monthStart.toISOString(),
      lastFrom: lastMonthStart.toISOString(),
      lastTo: new Date(monthStart.getTime() - 1).toISOString(),
      weekFrom: new Date(now.getTime() - WEEK_MS).toISOString(),
    })) as TimelineCounts;
    if (typeof counts?.total === 'number') return counts;
  } catch {
    // Counted one by one below.
  }
  return loadCounts({
    total: countPatients({}),
    active: countPatients({ status: 'ACTIVE' }),
    male: countPatients({ gender: 'MALE' }),
    female: countPatients({ gender: 'FEMALE' }),
    other: countPatients({ gender: 'OTHER' }),
    month: countPatients({ registeredFrom: monthStart.toISOString() }),
    lastMonth: countPatients({
      registeredFrom: lastMonthStart.toISOString(),
      registeredTo: new Date(monthStart.getTime() - 1).toISOString(),
    }),
    week: countPatients({ registeredFrom: new Date(now.getTime() - WEEK_MS).toISOString() }),
  });
}

/** Rows per filter option, as DataView expects them from a server list. */
export function timelineFacetCounts(c: TimelineCounts): Record<string, Record<string, number>> {
  return {
    gender: { MALE: c.male ?? 0, FEMALE: c.female ?? 0, OTHER: c.other ?? 0 },
    status: {
      ACTIVE: c.active ?? 0,
      INACTIVE: c.total !== null && c.active !== null ? c.total - c.active : 0,
    },
  };
}

/** The six figures above the Patient Timelines list. They cover everyone, whatever is filtered. */
export function timelineStats(counts: TimelineCounts | null): StatItem[] {
  const c: TimelineCounts = {
    total: null,
    active: null,
    month: null,
    lastMonth: null,
    week: null,
    male: null,
    female: null,
    other: null,
    ...counts,
  };
  const unknown = 'Not available';
  const share = (n: number | null) =>
    n === null || c.total === null
      ? unknown
      : `${c.total ? Math.round((n / c.total) * 100) : 0}% of patients`;

  return [
    { id: 'total', label: 'Total patients', value: c.total, note: 'All registered', icon: Users },
    {
      id: 'active',
      label: 'Active patients',
      value: c.active,
      note: c.total !== null && c.active !== null ? `${c.total - c.active} inactive` : unknown,
      icon: UserCheck,
    },
    {
      id: 'new',
      label: 'New this month',
      value: c.month,
      note: c.lastMonth !== null ? `${c.lastMonth} last month` : unknown,
      icon: UserPlus,
    },
    {
      id: 'week',
      label: 'New this week',
      value: c.week,
      note: 'In the last 7 days',
      icon: CalendarPlus,
    },
    { id: 'male', label: 'Male', value: c.male, note: share(c.male), icon: Mars },
    { id: 'female', label: 'Female', value: c.female, note: share(c.female), icon: Venus },
  ];
}
