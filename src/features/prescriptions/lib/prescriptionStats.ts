import { CalendarClock, CheckCircle2, FileText, Pill, PlayCircle, XCircle } from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
import type { ListFigures } from '../../../hooks/useServerResource';
import { readFigures } from '../../../pages/networkStats';
import type { Prescription } from '../api/prescriptionsApi';

export type PrescriptionStatus = 'active' | 'completed' | 'expired' | 'cancelled';

export const PRESCRIPTION_STATUS_LABELS: Record<PrescriptionStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

const FOLLOW_UP_WINDOW_DAYS = 7;

/** A YYYY-MM-DD day (or date-time) as local midnight. */
function dayOf(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/**
 * Whether an active prescription's follow-up is past ('overdue') or within the next
 * week ('soon'); null otherwise.
 */
export function followUpDue(p: Prescription, now = new Date()): 'overdue' | 'soon' | null {
  if (!p.follow_up_date || (p.status || '').toLowerCase() !== 'active') return null;
  if ((p.follow_up_status ?? '').toLowerCase() === 'completed') return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = dayOf(p.follow_up_date);
  if (due < today) return 'overdue';
  const limit = new Date(today);
  limit.setDate(limit.getDate() + FOLLOW_UP_WINDOW_DAYS);
  return due <= limit ? 'soon' : null;
}

/** The cards above the prescriptions; the status cards also filter the list. */
export function prescriptionStats(
  list: ListFigures,
  status: PrescriptionStatus | '',
  onStatusChange: (status: PrescriptionStatus | '') => void,
): StatItem[] {
  const { total, count: countOf, stat } = readFigures(list);
  const count = (own: PrescriptionStatus) => countOf('tab', own);
  const filter = (own: PrescriptionStatus) => ({
    selected: status === own,
    onSelect: () => onStatusChange(status === own ? '' : own),
  });
  const overdue = stat('followUpsOverdue');
  const medicines = stat('medicines');

  return [
    {
      id: 'total',
      label: 'Prescriptions',
      value: total,
      note: `${stat('thisMonth')} this month`,
      icon: FileText,
    },
    {
      id: 'active',
      label: 'Active',
      value: count('active'),
      note: 'Being taken',
      icon: PlayCircle,
      ...filter('active'),
    },
    {
      id: 'completed',
      label: 'Completed',
      value: count('completed'),
      note: 'Course finished',
      icon: CheckCircle2,
      ...filter('completed'),
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      value: count('cancelled'),
      note: `${count('expired')} expired`,
      icon: XCircle,
      ...filter('cancelled'),
    },
    {
      id: 'follow-up',
      label: 'Follow-ups due',
      value: overdue + stat('followUpsSoon'),
      note: overdue ? `${overdue} overdue` : `Next ${FOLLOW_UP_WINDOW_DAYS} days`,
      icon: CalendarClock,
      tone: 'attention',
    },
    {
      id: 'medicines',
      label: 'Medicines prescribed',
      value: medicines,
      note: total ? `${(medicines / total).toFixed(1)} per prescription` : 'No prescriptions yet',
      icon: Pill,
    },
  ];
}
