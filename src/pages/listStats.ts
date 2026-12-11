import { Clock, MailCheck, UserCheck, UserPlus, Users } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { OnboardingDisplayStatus } from '../features/onboarding/onboardingEmailApi';
import { monthKey } from '../lib/format';

export type EmailStatusOf = (id: string) => OnboardingDisplayStatus | undefined;

interface Person {
  id: string;
  status: string;
  created_at: string;
  hospital_id: string;
}

/** The figures every list of people starts with. They cover everyone, whatever is filtered. */
export function listStats(
  people: Person[],
  nounPlural: string,
  emailStatusOf: EmailStatusOf,
  now: Date,
): StatItem[] {
  const total = people.length;
  const active = people.filter((p) => p.status === 'ACTIVE').length;
  const hospitals = new Set(people.map((p) => p.hospital_id).filter(Boolean)).size;

  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const addedIn = (month: Date) => {
    const key = monthKey(month.toISOString());
    return people.filter((p) => monthKey(p.created_at) === key).length;
  };

  const emails = people.map((p) => emailStatusOf(p.id)).filter((s) => s !== undefined);
  const emailCount = (...statuses: OnboardingDisplayStatus[]) =>
    emails.filter((s) => statuses.includes(s)).length;
  // No status at all means the emails could not be loaded, which is not the same as zero.
  const emailsKnown = emails.length > 0 || total === 0;
  const failed = emailCount('FAILED');
  const noAddress = emailCount('NO_EMAIL');

  return [
    {
      id: 'total',
      label: `Total ${nounPlural}`,
      value: total,
      note: `${hospitals} ${hospitals === 1 ? 'hospital' : 'hospitals'}`,
      icon: Users,
    },
    {
      id: 'active',
      label: `Active ${nounPlural}`,
      value: active,
      note: `${total - active} inactive`,
      icon: UserCheck,
    },
    {
      id: 'new',
      label: 'New this month',
      value: addedIn(now),
      note: `${addedIn(lastMonth)} last month`,
      icon: UserPlus,
    },
    {
      id: 'emails-sent',
      label: 'Emails sent',
      value: emailsKnown ? emailCount('SENT') : null,
      note: emailsKnown ? `${noAddress} without an email` : 'Not available',
      icon: MailCheck,
    },
    {
      id: 'emails-pending',
      label: 'Emails pending',
      value: emailsKnown ? emailCount('NOT_SENT', 'PENDING', 'SENDING', 'FAILED') : null,
      note: emailsKnown ? `${failed} failed` : 'Not available',
      icon: Clock,
      tone: 'attention',
    },
  ];
}
