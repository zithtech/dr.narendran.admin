import { AlertTriangle, EyeOff, Flag, MessageSquare, Star, ThumbsUp } from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
import type { DoctorRatingSummary, ReviewStatus } from '../types/reviews';

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  ACTIVE: 'Active',
  FLAGGED: 'Flagged',
  HIDDEN: 'Hidden',
};

export const RATING_VALUES = ['5', '4', '3', '2', '1'] as const;

export const ratingLabel = (value: string) => `${value} ${value === '1' ? 'star' : 'stars'}`;

/**
 * The status and doctor chosen outside the filter panel travel to the list API as one tab:
 * "status|doctorId". Either part may be empty.
 */
export const joinScope = (status: string, doctorId: string) =>
  status || doctorId ? `${status}|${doctorId}` : '';

export function splitScope(tab: string | undefined): { status: string; doctorId: string } {
  const [status = '', doctorId = ''] = (tab ?? '').split('|');
  return { status: status === 'ALL' ? '' : status, doctorId };
}

const percent = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}% of reviews` : 'No reviews yet';

/**
 * The cards above the reviews, worked out from the doctor summaries: all doctors, or the one
 * chosen. `summaries` is null while they load.
 */
export function reviewStats(
  summaries: DoctorRatingSummary[] | null,
  doctorId: string,
  status: ReviewStatus | '',
  onStatusChange: (status: ReviewStatus | '') => void,
): StatItem[] {
  const docs = (summaries ?? []).filter((d) => !doctorId || d.doctorId === doctorId);
  const known = summaries !== null;
  const sum = (of: (d: DoctorRatingSummary) => number) =>
    known ? docs.reduce((total, d) => total + of(d), 0) : null;
  const total = sum((d) => d.totalReviews || 0) ?? 0;
  const stars = sum((d) => (d.averageRating || 0) * (d.totalReviews || 0)) ?? 0;
  const fiveStar = sum((d) => d.distribution?.star5 ?? 0) ?? 0;
  const lowRated = sum((d) => (d.distribution?.star1 ?? 0) + (d.distribution?.star2 ?? 0)) ?? 0;
  const filter = (own: ReviewStatus) => ({
    selected: status === own,
    onSelect: () => onStatusChange(status === own ? '' : own),
  });
  const scopeNote =
    doctorId && docs[0]
      ? docs[0].doctorName
      : `Across ${docs.length} ${docs.length === 1 ? 'doctor' : 'doctors'}`;

  return [
    {
      id: 'total',
      label: 'Total reviews',
      value: known ? total : null,
      note: scopeNote,
      icon: MessageSquare,
    },
    {
      id: 'average',
      label: 'Average rating',
      value: known && total ? stars / total : null,
      format: (v) => `${v.toFixed(1)} / 5`,
      note: total ? 'Per review' : 'No reviews yet',
      icon: Star,
    },
    {
      id: 'five-star',
      label: '5-star reviews',
      value: known ? fiveStar : null,
      note: percent(fiveStar, total),
      icon: ThumbsUp,
    },
    {
      id: 'low',
      label: 'Low rated (1–2★)',
      value: known ? lowRated : null,
      note: percent(lowRated, total),
      icon: AlertTriangle,
      tone: 'attention',
    },
    {
      id: 'flagged',
      label: 'Flagged',
      value: sum((d) => d.flaggedReviews || 0),
      note: 'Needs a decision',
      icon: Flag,
      tone: 'attention',
      ...filter('FLAGGED'),
    },
    {
      id: 'hidden',
      label: 'Hidden',
      value: sum((d) => d.hiddenReviews || 0),
      note: 'Not public',
      icon: EyeOff,
      ...filter('HIDDEN'),
    },
  ];
}

/** Reviews per star rating over all doctors, for the counts in the Rating filter. */
export function ratingCounts(
  summaries: DoctorRatingSummary[] | null,
): Record<string, number | null> {
  return Object.fromEntries(
    RATING_VALUES.map((v) => [
      v,
      summaries
        ? summaries.reduce(
            (total, d) =>
              total +
              (d.distribution?.[`star${v}` as keyof DoctorRatingSummary['distribution']] ?? 0),
            0,
          )
        : null,
    ]),
  );
}
