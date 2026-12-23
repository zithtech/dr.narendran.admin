import { CalendarCheck, Eye, MessageSquareText, PenLine, Star, StarHalf } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { type Column, DataView, type Facet, PrimaryCell } from '../../components/ui/DataView';
import { Badge, type BadgeTone } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import RateDoctorDrawer, { type RatedVisit } from '../../features/reviews/components/RateDoctorDrawer';
import { Stars } from '../../features/reviews/components/ReviewListParts';
import { RATING_VALUES,ratingLabel } from '../../features/reviews/lib/reviewStats';
import { type MyReview, myReviewsApi } from '../../features/reviews/services/myReviewsApi';
import { usePortalList } from '../../hooks/usePortalList';
import { filled, formatDate, monthKey } from '../../lib/format';

const doctorName = (r: MyReview) => {
  const name = filled(r.doctor_name) ?? 'Doctor';
  return name.startsWith('Dr.') ? name : `Dr. ${name}`;
};

/** What the patient may do with a review, in their words. */
const STATE: Record<string, { label: string; tone: BadgeTone }> = {
  editable: { label: 'Can be edited', tone: 'green' },
  ACTIVE: { label: 'Published', tone: 'blue' },
  HIDDEN: { label: 'Hidden by the clinic', tone: 'neutral' },
  FLAGGED: { label: 'Under review', tone: 'amber' },
};
const stateOf = (r: MyReview) => (r.can_edit ? 'editable' : r.status);

function reviewStats(reviews: MyReview[]): StatItem[] {
  const thisMonth = monthKey(new Date().toISOString());
  const avg = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  return [
    { id: 'total', label: 'Reviews written', value: reviews.length, note: 'Across all your visits', icon: MessageSquareText },
    {
      id: 'average',
      label: 'Average rating you gave',
      value: reviews.length ? avg : null,
      note: reviews.length ? 'Out of 5 stars' : 'No reviews yet',
      icon: StarHalf,
      format: (v) => v.toFixed(1),
    },
    {
      id: 'editable',
      label: 'Can still be edited',
      value: reviews.filter((r) => r.can_edit).length,
      note: 'Within 30 days of writing',
      icon: PenLine,
    },
    {
      id: 'month',
      label: 'Written this month',
      value: reviews.filter((r) => monthKey(r.created_at) === thisMonth).length,
      note: 'Since the 1st',
      icon: CalendarCheck,
    },
  ];
}

const FACETS: Facet<MyReview>[] = [
  {
    id: 'rating',
    label: 'Ratings',
    allLabel: 'All ratings',
    quick: true,
    value: (r) => String(r.rating),
    optionLabel: ratingLabel,
    order: RATING_VALUES,
  },
  {
    id: 'state',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: stateOf,
    optionLabel: (v) => STATE[v]?.label ?? v,
  },
];

/** The signed-in patient's reviews of their doctors (My Reviews), as in the patient app. */
export default function PatientReviewsPage() {
  const load = useCallback(() => myReviewsApi.listMine(), []);
  const resource = usePortalList(load, 'your reviews');
  const stats = useMemo(() => reviewStats(resource.items), [resource.items]);
  const [visit, setVisit] = useState<RatedVisit | null>(null);

  const open = (r: MyReview) =>
    setVisit({
      appointmentId: r.appointment_id,
      doctorName: doctorName(r),
      visitLabel: [r.appointment_date && formatDate(r.appointment_date), r.token_number]
        .filter(Boolean)
        .join(' · '),
    });

  const columns: Column<MyReview>[] = [
    {
      id: 'doctor',
      header: 'Doctor',
      sort: (r) => doctorName(r).toLowerCase(),
      cell: (r) => (
        <PrimaryCell
          name={doctorName(r)}
          sub={filled(r.doctor_specialty) ?? 'Consultation'}
          avatarSrc={r.doctor_image_url ?? undefined}
          onOpen={() => open(r)}
        />
      ),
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
        r.review_comment?.trim() ? (
          <span className="line-clamp-2 max-w-md text-slate-700">{r.review_comment}</span>
        ) : (
          <span className="ui-muted">No comment</span>
        ),
    },
    {
      id: 'visit',
      header: 'Visit',
      hideBelow: 'lg',
      sort: (r) => r.appointment_date ?? '',
      cell: (r) => (
        <div>
          <div>{r.appointment_date ? formatDate(r.appointment_date) : '—'}</div>
          {r.token_number && <div className="ui-cell-sub">Token {r.token_number}</div>}
        </div>
      ),
    },
    {
      id: 'written',
      header: 'Written',
      sort: (r) => r.created_at,
      cell: (r) => formatDate(r.created_at),
    },
    {
      id: 'state',
      header: 'Status',
      sort: stateOf,
      cell: (r) => {
        const s = STATE[stateOf(r)] ?? { label: r.status, tone: 'neutral' as BadgeTone };
        return <Badge tone={s.tone}>{s.label}</Badge>;
      },
    },
  ];

  return (
    <>
      <DataView<MyReview>
        prefsKey="patient-reviews"
        layout="workspace"
        accent="teal"
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Review summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="My Reviews"
        subtitle="Your ratings of the doctors you consulted. Rate a visit from My Appointments once it is completed."
        icon={Star}
        noun="review"
        nounPlural="reviews"
        resource={resource}
        searchPlaceholder="Search doctor, specialization, review…"
        searchFields={(r) => [r.doctor_name, r.doctor_specialty, r.review_comment, r.token_number]}
        facets={FACETS}
        dateOf={(r) => r.created_at}
        dateLabel="Written"
        emptyTitle="No reviews yet"
        emptyHint="After a completed visit, use Rate Doctor on My Appointments."
        columns={columns}
        nameOf={doctorName}
        // The patient's own data: nothing to add or delete here, editing is the drawer.
        canCreate={false}
        canUpdate={false}
        canDelete={false}
        view="own"
        onRowClick={open}
        rowActions={(r) => (
          <button
            type="button"
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-teal-200 px-2.5 text-xs font-medium text-teal-700 transition-colors hover:bg-teal-50"
            onClick={(e) => {
              e.stopPropagation();
              open(r);
            }}
          >
            {r.can_edit ? <PenLine size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
            <span>{r.can_edit ? 'Edit' : 'View'}</span>
          </button>
        )}
        minTableWidth={720}
      />

      <RateDoctorDrawer
        visit={visit}
        onClose={() => setVisit(null)}
        onSaved={() => {
          setVisit(null);
          void resource.refresh();
        }}
      />
    </>
  );
}
