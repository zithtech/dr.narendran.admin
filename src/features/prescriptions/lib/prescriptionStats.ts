import { CalendarClock, CheckCircle2, FileText, Pill, PlayCircle, XCircle } from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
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
  items: Prescription[],
  status: PrescriptionStatus | '',
  onStatusChange: (status: PrescriptionStatus | '') => void,
  now = new Date(),
): StatItem[] {
  const count = (own: PrescriptionStatus) =>
    items.filter((p) => (p.status || '').toLowerCase() === own).length;
  const filter = (own: PrescriptionStatus) => ({
    selected: status === own,
    onSelect: () => onStatusChange(status === own ? '' : own),
  });
  const thisMonth = items.filter((p) => {
    const day = dayOf(p.prescription_date || p.created_at || '');
    return day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth();
  }).length;
  const due = items.map((p) => followUpDue(p, now));
  const overdue = due.filter((d) => d === 'overdue').length;
  const medicines = items.reduce(
    (sum, p) => sum + (p.medicines?.length || p.medicines_count || 0),
    0,
  );

  return [
    {
      id: 'total',
      label: 'Prescriptions',
      value: items.length,
      note: `${thisMonth} this month`,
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
      value: due.filter(Boolean).length,
      note: overdue ? `${overdue} overdue` : `Next ${FOLLOW_UP_WINDOW_DAYS} days`,
      icon: CalendarClock,
      tone: 'attention',
    },
    {
      id: 'medicines',
      label: 'Medicines prescribed',
      value: medicines,
      note: items.length
        ? `${(medicines / items.length).toFixed(1)} per prescription`
        : 'No prescriptions yet',
      icon: Pill,
    },
  ];
}
