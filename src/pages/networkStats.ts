import {
  Building2,
  CalendarPlus,
  CircleCheck,
  ClipboardList,
  Clock,
  FlaskConical,
  Globe,
  type LucideIcon,
  Mail,
  MapPin,
  PhoneOff,
  Stethoscope,
  UserRound,
} from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { FacetCounts, ListFigures } from '../hooks/useServerResource';
import { monthKey } from '../lib/format';

/** The six figures above each Network list. They cover every record, whatever is filtered. */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const percent = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** The counts and sums the API sends with each page, over every row of the list. */
export function readFigures({ overall, facetCounts, stats, texts }: ListFigures) {
  const months: Record<string, number | null> = facetCounts?.added ?? {};
  return {
    total: overall,
    /** Rows per month they were added in: "2026-09" -> 4. */
    months,
    /** Rows with this value of a filter. */
    count: (facet: string, value: string) => facetCounts?.[facet]?.[value] ?? 0,
    /** Rows with any value of a filter. */
    countAll: (facet: string) =>
      Object.values(facetCounts?.[facet] ?? {}).reduce<number>((sum, n) => sum + (n ?? 0), 0),
    stat: (name: string) => stats?.[name] ?? 0,
    text: (name: string) => texts?.[name] ?? null,
  };
}

/** How many rows were added this month and the month before. */
export function addedLately(months: Record<string, number | null>, now: Date) {
  const addedIn = (monthsAgo: number) => {
    const key = monthKey(new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1).toISOString());
    return (key && months[key]) || 0;
  };
  return { thisMonth: addedIn(0), lastMonth: addedIn(1) };
}

/** The three figures every Network list starts with. */
function baseStats(
  {
    total,
    active,
    months,
  }: { total: number; active: number; months: Record<string, number | null> },
  nounPlural: string,
  icon: LucideIcon,
  now: Date,
): StatItem[] {
  const { thisMonth, lastMonth } = addedLately(months, now);
  const thisYear = Object.entries(months)
    .filter(([key]) => key.startsWith(`${now.getFullYear()}-`))
    .reduce((sum, [, n]) => sum + (n ?? 0), 0);
  return [
    {
      id: 'total',
      label: `Total ${nounPlural}`,
      value: total,
      note: `${thisYear} added this year`,
      icon,
    },
    {
      id: 'active',
      label: 'Active',
      value: active,
      note: `${total - active} inactive`,
      icon: CircleCheck,
    },
    {
      id: 'new',
      label: 'New this month',
      value: thisMonth,
      note: `${lastMonth} last month`,
      icon: CalendarPlus,
    },
  ];
}

export function entryStats(
  list: ListFigures,
  nounPlural: string,
  icon: LucideIcon,
  now: Date,
  activeStatus = 'ACTIVE',
) {
  const { total, months, count } = readFigures(list);
  const active = count('status', activeStatus);
  return baseStats({ total, active, months }, nounPlural, icon, now);
}

function citiesStat(list: ListFigures): StatItem {
  const { stat } = readFigures(list);
  return {
    id: 'cities',
    label: 'Cities covered',
    value: stat('cities'),
    note: plural(stat('states'), 'state'),
    icon: MapPin,
  };
}

function missingStat(list: ListFigures, note: string): StatItem {
  return {
    id: 'missing',
    label: 'Missing details',
    value: readFigures(list).stat('missing'),
    note,
    icon: ClipboardList,
    tone: 'attention',
  };
}

/** Hospitals are paged by the API, which sends these counts over all of them with each page. */
export function hospitalStats(total: number, counts: FacetCounts, now: Date): StatItem[] {
  const contact = (key: string) => counts.contact?.[key] ?? 0;
  return [
    ...baseStats(
      { total, active: counts.status?.ACTIVE ?? 0, months: counts.added ?? {} },
      'hospitals',
      Building2,
      now,
    ),
    {
      id: 'reachable',
      label: 'Email & phone',
      value: contact('complete'),
      note: `${percent(contact('complete'), total)}% of hospitals`,
      icon: Mail,
    },
    {
      id: 'partial',
      label: 'Only one contact',
      value: contact('partial'),
      note: 'Email or phone missing',
      icon: UserRound,
      tone: 'attention',
    },
    {
      id: 'no-contact',
      label: 'No contact info',
      value: contact('missing'),
      note: 'No email and no phone',
      icon: PhoneOff,
      tone: 'attention',
    },
  ];
}

export function branchStats(list: ListFigures, now: Date): StatItem[] {
  const { total, stat } = readFigures(list);
  const hospitals = stat('hospitals');
  return [
    ...entryStats(list, 'branches', Building2, now),
    {
      id: 'hospitals',
      label: 'Hospitals',
      value: hospitals,
      note: `${hospitals ? (total / hospitals).toFixed(1) : 0} branches each`,
      icon: Stethoscope,
    },
    citiesStat(list),
    missingStat(list, 'No phone or address'),
  ];
}

export function labStats(list: ListFigures, now: Date): StatItem[] {
  const { total, stat } = readFigures(list);
  return [
    ...entryStats(list, 'labs', FlaskConical, now),
    {
      id: 'portal',
      label: 'Client portals',
      value: stat('withPortal'),
      note: `${total - stat('withPortal')} without a portal`,
      icon: Globe,
    },
    {
      id: 'services',
      label: 'Services offered',
      value: stat('services'),
      note: `${plural(stat('withoutServices'), 'lab')} list none`,
      icon: Stethoscope,
    },
    missingStat(list, 'No phone or address'),
  ];
}

export function medicalStats(list: ListFigures, now: Date): StatItem[] {
  const { total, stat } = readFigures(list);
  return [
    ...entryStats(list, 'medicals', Stethoscope, now),
    citiesStat(list),
    {
      id: 'hours',
      label: 'Opening hours set',
      value: stat('withHours'),
      note: `${total - stat('withHours')} without hours`,
      icon: Clock,
    },
    missingStat(list, 'No phone or address'),
  ];
}

export function referralStats(list: ListFigures, now: Date): StatItem[] {
  const { stat } = readFigures(list);
  return [
    ...entryStats(list, 'referrals', UserRound, now),
    {
      id: 'occupations',
      label: 'Occupations',
      value: stat('occupations'),
      note: `${stat('withoutOccupation')} not given`,
      icon: Stethoscope,
    },
    citiesStat(list),
    missingStat(list, 'No phone or address'),
  ];
}

export function allianceStats(list: ListFigures, now: Date): StatItem[] {
  const { stat } = readFigures(list);
  return [
    ...entryStats(list, 'doctors', UserRound, now),
    {
      id: 'specializations',
      label: 'Specializations',
      value: stat('specializations'),
      note: plural(stat('categories'), 'category', 'categories'),
      icon: Stethoscope,
    },
    {
      id: 'hospitals',
      label: 'Hospitals & clinics',
      value: stat('hospitals'),
      note: `${stat('withoutHospital')} without one`,
      icon: Building2,
    },
    missingStat(list, 'No phone or email'),
  ];
}
