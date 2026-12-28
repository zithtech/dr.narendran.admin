import { Clock, MailCheck, UserCheck, UserPlus, Users } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { OnboardingDisplayStatus } from '../features/onboarding/onboardingEmailApi';
import type { ListFigures } from '../hooks/useServerResource';
import { addedLately, plural, readFigures } from './networkStats';

/** People per onboarding email status. Empty means the statuses could not be loaded. */
export type EmailCounts = Partial<Record<OnboardingDisplayStatus, number>>;

/** The figures every list of people starts with. They cover everyone, whatever is filtered. */
export function listStats(
  list: ListFigures,
  nounPlural: string,
  emails: EmailCounts,
  now: Date,
): StatItem[] {
  const { total, months, count, stat } = readFigures(list);
  const active = count('status', 'ACTIVE');
  const { thisMonth, lastMonth } = addedLately(months, now);

  const emailCount = (...statuses: OnboardingDisplayStatus[]) =>
    statuses.reduce((sum, status) => sum + (emails[status] ?? 0), 0);
  // No status at all means the emails could not be loaded, which is not the same as zero.
  const emailsKnown = Object.keys(emails).length > 0 || total === 0;

  return [
    {
      id: 'total',
      label: `Total ${nounPlural}`,
      value: total,
      note: plural(stat('hospitals'), 'hospital'),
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
      value: thisMonth,
      note: `${lastMonth} last month`,
      icon: UserPlus,
    },
    {
      id: 'emails-sent',
      label: 'Emails sent',
      value: emailsKnown ? emailCount('SENT') : null,
      note: emailsKnown ? `${emailCount('NO_EMAIL')} without an email` : 'Not available',
      icon: MailCheck,
    },
    {
      id: 'emails-pending',
      label: 'Emails pending',
      value: emailsKnown ? emailCount('NOT_SENT', 'PENDING', 'SENDING', 'FAILED') : null,
      note: emailsKnown ? `${emailCount('FAILED')} failed` : 'Not available',
      icon: Clock,
      tone: 'attention',
    },
  ];
}
