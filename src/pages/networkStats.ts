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
import type { FacetCounts } from '../hooks/useServerResource';
import { type AddressFields, addressLines } from '../lib/address';
import { monthKey } from '../lib/format';

/** The six figures above each Network list. They cover every record, whatever is filtered. */

interface Entry {
  status: string;
  created_at: string;
}

type Text = string | null | undefined;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const percent = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** Different non-empty values, ignoring case: "Chennai" and "chennai " count once. */
export function distinct(values: Text[]): number {
  return new Set(values.map((v) => v?.trim().toLowerCase()).filter(Boolean)).size;
}

function sinceMonths(now: Date, months: number): string | null {
  return monthKey(new Date(now.getFullYear(), now.getMonth() - months, 1).toISOString());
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
  const addedIn = (key: string | null) => (key ? (months[key] ?? 0) : 0);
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
      value: addedIn(sinceMonths(now, 0)),
      note: `${addedIn(sinceMonths(now, 1))} last month`,
      icon: CalendarPlus,
    },
  ];
}

export function entryStats(entries: Entry[], nounPlural: string, icon: LucideIcon, now: Date) {
  const months: Record<string, number> = {};
  for (const e of entries) {
    const key = monthKey(e.created_at);
    if (key) months[key] = (months[key] ?? 0) + 1;
  }
  const active = entries.filter((e) => e.status === 'ACTIVE').length;
  return baseStats({ total: entries.length, active, months }, nounPlural, icon, now);
}

function citiesStat(places: { city?: Text; state?: Text }[]): StatItem {
  return {
    id: 'cities',
    label: 'Cities covered',
    value: distinct(places.map((p) => p.city)),
    note: plural(distinct(places.map((p) => p.state)), 'state'),
    icon: MapPin,
  };
}

function missingStat<T>(entries: T[], isMissing: (e: T) => boolean, note: string): StatItem {
  return {
    id: 'missing',
    label: 'Missing details',
    value: entries.filter(isMissing).length,
    note,
    icon: ClipboardList,
    tone: 'attention',
  };
}

const hasNoPhoneOrAddress = (e: AddressFields & { phone?: Text }) =>
  !e.phone?.trim() || !addressLines(e).full;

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

export function branchStats(
  branches: (Entry & AddressFields & { hospital_id: string; phone: Text })[],
  now: Date,
): StatItem[] {
  const hospitals = distinct(branches.map((b) => b.hospital_id));
  return [
    ...entryStats(branches, 'branches', Building2, now),
    {
      id: 'hospitals',
      label: 'Hospitals',
      value: hospitals,
      note: `${hospitals ? (branches.length / hospitals).toFixed(1) : 0} branches each`,
      icon: Stethoscope,
    },
    citiesStat(branches),
    missingStat(branches, hasNoPhoneOrAddress, 'No phone or address'),
  ];
}

export function labStats(
  labs: (Entry &
    AddressFields & {
      phone: Text;
      services?: { name: string }[];
      portal_account?: object | null | undefined;
    })[],
  now: Date,
): StatItem[] {
  const withPortal = labs.filter((l) => l.portal_account).length;
  const withoutServices = labs.filter((l) => !l.services?.length).length;
  return [
    ...entryStats(labs, 'labs', FlaskConical, now),
    {
      id: 'portal',
      label: 'Client portals',
      value: withPortal,
      note: `${labs.length - withPortal} without a portal`,
      icon: Globe,
    },
    {
      id: 'services',
      label: 'Services offered',
      value: distinct(labs.flatMap((l) => (l.services ?? []).map((s) => s.name))),
      note: `${plural(withoutServices, 'lab')} list none`,
      icon: Stethoscope,
    },
    missingStat(labs, hasNoPhoneOrAddress, 'No phone or address'),
  ];
}

export function medicalStats(
  medicals: (Entry & AddressFields & { phone: Text; start_time: Text; end_time: Text })[],
  now: Date,
): StatItem[] {
  const withHours = medicals.filter((m) => m.start_time && m.end_time).length;
  return [
    ...entryStats(medicals, 'medicals', Stethoscope, now),
    citiesStat(medicals),
    {
      id: 'hours',
      label: 'Opening hours set',
      value: withHours,
      note: `${medicals.length - withHours} without hours`,
      icon: Clock,
    },
    missingStat(medicals, hasNoPhoneOrAddress, 'No phone or address'),
  ];
}

export function referralStats(
  referrals: (Entry & AddressFields & { phone: Text; occupation: Text })[],
  now: Date,
): StatItem[] {
  return [
    ...entryStats(referrals, 'referrals', UserRound, now),
    {
      id: 'occupations',
      label: 'Occupations',
      value: distinct(referrals.map((r) => r.occupation)),
      note: `${referrals.filter((r) => !r.occupation?.trim()).length} not given`,
      icon: Stethoscope,
    },
    citiesStat(referrals),
    missingStat(referrals, hasNoPhoneOrAddress, 'No phone or address'),
  ];
}

export function allianceStats(
  doctors: (Entry & {
    category?: Text;
    specialization?: Text;
    hospital_clinic_name?: Text;
    mobile_number?: Text;
    email?: Text;
  })[],
  now: Date,
): StatItem[] {
  return [
    ...entryStats(doctors, 'doctors', UserRound, now),
    {
      id: 'specializations',
      label: 'Specializations',
      value: distinct(doctors.map((d) => d.specialization)),
      note: plural(distinct(doctors.map((d) => d.category)), 'category', 'categories'),
      icon: Stethoscope,
    },
    {
      id: 'hospitals',
      label: 'Hospitals & clinics',
      value: distinct(doctors.map((d) => d.hospital_clinic_name)),
      note: `${doctors.filter((d) => !d.hospital_clinic_name?.trim()).length} without one`,
      icon: Building2,
    },
    missingStat(doctors, (d) => !d.mobile_number?.trim() || !d.email?.trim(), 'No phone or email'),
  ];
}
