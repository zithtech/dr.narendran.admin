import { CalendarCheck, MessageSquareText, Star, StarHalf, ThumbsUp } from 'lucide-react';

import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { type StatItem, StatStrip } from '../../../components/ui/StatStrip';
import { usePagedResource } from '../../../hooks/usePagedResource';
import { formatDate } from '../../../lib/format';
import { Stars } from '../components/ReviewListParts';
import { RATING_VALUES, ratingLabel } from '../lib/reviewStats';

/** One of the signed-in doctor's reviews, as GET /doctor/reviews?paged=true sends it. */
export interface DoctorOwnReview {
  id: string;
  appointmentId: string;
  rating: number;
  comment: string | null;
  communicationRating: number | null;
  experienceRating: number | null;
  professionalismRating: number | null;
  waitingTimeRating: number | null;
  satisfactionRating: number | null;
  createdAt: string;
  updatedAt: string;
  appointmentDate: string | null;
  tokenNumber: string | null;
  /** Masked by the server, e.g. "Ravi K." */
  patientName: string;
}

const CATEGORIES = [
  { stat: 'communication', key: 'communicationRating', label: "Doctor's Communication" },
  { stat: 'experience', key: 'experienceRating', label: 'Consultation Experience' },
  { stat: 'professionalism', key: 'professionalismRating', label: 'Professionalism & Care' },
  { stat: 'waitingTime', key: 'waitingTimeRating', label: 'Waiting Time Experience' },
  { stat: 'satisfaction', key: 'satisfactionRating', label: 'Overall Satisfaction' },
] as const;

const STARS = ['star5', 'star4', 'star3', 'star2', 'star1'] as const;

const FACETS: Facet<DoctorOwnReview>[] = [
  {
    id: 'rating',
    label: 'Rating',
    allLabel: 'All ratings',
    quick: true,
    value: (r) => String(r.rating),
    optionLabel: ratingLabel,
    order: RATING_VALUES,
  },
];

const visitOf = (r: DoctorOwnReview) =>
  [r.appointmentDate && formatDate(r.appointmentDate), r.tokenNumber && `Token ${r.tokenNumber}`]
    .filter(Boolean)
    .join(' · ');

const columns: Column<DoctorOwnReview>[] = [
  {
    id: 'date',
    header: 'Reviewed',
    sort: (r) => r.createdAt,
    cell: (r) => formatDate(r.createdAt),
  },
  {
    id: 'patient',
    header: 'Patient',
    cell: (r) => <span className="font-medium text-slate-800">{r.patientName}</span>,
  },
  {
    id: 'rating',
    header: 'Rating',
    sort: (r) => r.rating,
    cell: (r) => <Stars rating={r.rating} />,
  },
  {
    id: 'comment',
    header: 'Review',
    hideBelow: 'md',
    cell: (r) =>
      r.comment?.trim() ? (
        <span className="line-clamp-2 max-w-md text-slate-700">{r.comment}</span>
      ) : (
        <span className="ui-muted">No comment</span>
      ),
  },
  {
    id: 'visit',
    header: 'Visit',
    hideBelow: 'lg',
    sort: (r) => r.appointmentDate ?? '',
    cell: (r) => visitOf(r) || '—',
  },
];

/** The breakdown under the cards: count per star and the average of each category. */
function RatingBreakdown({ stats, total }: { stats: Record<string, number>; total: number }) {
  return (
    <section
      aria-label="Rating breakdown"
      className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-2"
    >
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Star ratings
        </h3>
        <ul className="space-y-1.5">
          {STARS.map((key, i) => {
            const count = stats[key] ?? 0;
            const share = total ? Math.round((count / total) * 100) : 0;
            return (
              <li key={key} className="flex items-center gap-2 text-xs text-slate-600">
                <span className="w-12 shrink-0">{5 - i} {i === 4 ? 'star' : 'stars'}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-amber-400" style={{ width: `${share}%` }} />
                </span>
                <span className="w-16 shrink-0 text-right tabular-nums">
                  {count} ({share}%)
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          By category
        </h3>
        <ul className="space-y-1.5">
          {CATEGORIES.map((c) => {
            const value = stats[c.stat] ?? 0;
            return (
              <li key={c.stat} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span>{c.label}</span>
                {value > 0 ? <Stars rating={value} /> : <span className="ui-muted">Not rated yet</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The signed-in doctor's own ratings and reviews; read only, active reviews only. */
export function DoctorMyReviewsPage() {
  const resource = usePagedResource<DoctorOwnReview>('doctor/reviews', 'your reviews');
  const { stats: rawStats, overall } = resource.server;
  const stats = rawStats ?? {};
  const loaded = resource.syncedAt !== null;
  const five = stats.star5 ?? 0;

  const cards: StatItem[] = [
    {
      id: 'average',
      label: 'Average rating',
      value: loaded && overall ? (stats.average ?? 0) : null,
      note: overall ? 'Out of 5 stars' : 'No reviews yet',
      icon: StarHalf,
      format: (v) => v.toFixed(1),
    },
    { id: 'total', label: 'Total reviews', value: loaded ? overall : null, note: 'Published reviews', icon: MessageSquareText },
    {
      id: 'month',
      label: 'This month',
      value: loaded ? (stats.thisMonth ?? 0) : null,
      note: 'Reviews since the 1st',
      icon: CalendarCheck,
    },
    {
      id: 'five',
      label: '5-star share',
      value: loaded && overall ? Math.round((five / overall) * 100) : null,
      note: `${five} of ${overall} reviews`,
      icon: ThumbsUp,
      format: (v) => `${v}%`,
    },
  ];

  return (
    <DataView<DoctorOwnReview>
      prefsKey="doctor-own-reviews"
      layout="workspace"
      accent="teal"
      title="My Ratings & Reviews"
      subtitle="What patients said after their consultations with you. Reviews hidden by the clinic are not shown."
      icon={Star}
      noun="review"
      nounPlural="reviews"
      resource={resource}
      summary={
        resource.error && !loaded ? null : (
          <>
            <StatStrip label="Ratings summary" items={cards} loading={!loaded} />
            {loaded && overall > 0 && <RatingBreakdown stats={stats} total={overall} />}
          </>
        )
      }
      searchPlaceholder="Search review text or token…"
      searchFields={(r) => [r.comment, r.tokenNumber]}
      facets={FACETS}
      dateOf={(r) => r.createdAt}
      dateLabel="Reviewed"
      columns={columns}
      nameOf={(r) => `Review by ${r.patientName}`}
      canCreate={false}
      canUpdate={false}
      canDelete={false}
      view="drawer"
      rowOpensView
      viewExtra={(r) => (
        <ul className="space-y-1.5">
          {CATEGORIES.map((c) => {
            const value = r[c.key];
            return (
              <li key={c.key} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                <span>{c.label}</span>
                {value ? <Stars rating={value} /> : <span className="ui-muted">Not rated</span>}
              </li>
            );
          })}
        </ul>
      )}
      emptyTitle="No reviews yet"
      emptyHint="Reviews appear here once patients rate their completed consultations with you."
      minTableWidth={720}
    />
  );
}
