import { UserX } from 'lucide-react';

import type { StatItem } from '../components/ui/StatStrip';
import type { ListFigures } from '../hooks/useServerResource';
import { type EmailCounts, listStats } from './listStats';
import { readFigures } from './networkStats';

/** The six figures above the Doctors list. They cover every doctor, whatever is filtered. */
export function doctorStats(list: ListFigures, emails: EmailCounts, now: Date): StatItem[] {
  const { total, stat } = readFigures(list);
  const linked = stat('withAccount');
  return [
    ...listStats(list, 'doctors', emails, now),
    {
      id: 'no-login',
      label: 'No app login',
      value: total - linked,
      note: `${linked} with an account`,
      icon: UserX,
      tone: 'attention',
    },
  ];
}
