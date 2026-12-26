import {
  BarChart2,
  Eye,
  ListFilter,
  type LucideIcon,
  MessageSquare,
  Star,
  Stethoscope,
} from 'lucide-react';
import { useEffect, useRef } from 'react';

import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { StatusPill, type StatusTone } from '../../../components/ui/CommonTable';
import { type Column, PrimaryCell } from '../../../components/ui/DataView';
import { ActivityCell, cx } from '../../../components/ui/primitives';
import { filled, formatDate, formatExportDate, timeAgo } from '../../../lib/format';
import { REVIEW_STATUS_LABELS } from '../lib/reviewStats';
import type { DoctorRatingSummary, DoctorReviewItem, ReviewStatus } from '../types/reviews';

/** Columns, cells and cards of the Ratings & Reviews lists. */

const STATUS_TONES: Record<ReviewStatus, StatusTone> = {
  ACTIVE: 'green',
  FLAGGED: 'amber',
  HIDDEN: 'red',
};

export const reviewStatusOf = (r: DoctorReviewItem) =>
  REVIEW_STATUS_LABELS[r.status] ?? filled(r.status) ?? 'Unknown';

export const ReviewStatusPill = ({ review: r }: { review: DoctorReviewItem }) => (
  <StatusPill label={reviewStatusOf(r)} tone={STATUS_TONES[r.status] ?? 'gray'} />
);

export function Stars({ rating, size = 12 }: { rating: number; size?: number }) {
  const value = Math.max(0, Math.min(5, rating || 0));
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap"
      role="img"
      aria-label={`${value.toFixed(1)} out of 5 stars`}
      title={`${value.toFixed(1)} out of 5 stars`}
    >
      <span className="flex items-center" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <Star
            key={i}
            size={size}
            className={cx(
              'shrink-0',
              i < Math.round(value)
                ? 'fill-amber-400 text-amber-400'
                : 'fill-slate-200 text-slate-200',
            )}
          />
        ))}
      </span>
      <span className="text-xs font-semibold text-slate-800 tabular-nums" aria-hidden="true">
        {value.toFixed(1)}
      </span>
    </span>
  );
}

export const patientOf = (r: DoctorReviewItem) => filled(r.patient_name) ?? 'Patient';
export const doctorOf = (r: DoctorReviewItem) => filled(r.doctor_name) ?? 'Doctor';
const specialtyOf = (r: DoctorReviewItem) => filled(r.doctor_specialty) ?? 'General Consultation';
const appointmentOf = (r: DoctorReviewItem) =>
  r.appointment_id ? `Appt #${r.appointment_id.slice(0, 8).toUpperCase()}` : undefined;

export const REVIEW_COLUMN_GROUPS = [
  { id: 'people', label: 'Patient & doctor', description: 'Who wrote the review, and for whom.' },
  { id: 'review', label: 'Review', description: 'Rating, comment, date and status.' },
];

/** The review button of a row or card; moderators see that they can act on it. */
export function OpenReviewButton({
  review,
  canModerate,
  onOpen,
}: {
  review: DoctorReviewItem;
  canModerate: boolean;
  onOpen: (r: DoctorReviewItem) => void;
}) {
  return (
    <RecordAction
      icon={Eye}
      label={`${canModerate ? 'View and moderate' : 'View'} review by ${patientOf(review)}`}
      text={canModerate ? 'Moderate' : 'View'}
      onClick={() => onOpen(review)}
    />
  );
}

export const reviewColumns = (now: number): Column<DoctorReviewItem>[] => [
  {
    id: 'patient',
    header: 'Patient',
    group: 'people',
    hideable: false,
    exportAs: [
      { header: 'Review ID', value: (r) => `#${r.id.slice(0, 8).toUpperCase()}` },
      { header: 'Patient Name', value: patientOf },
      { header: 'Appointment', value: (r) => appointmentOf(r) ?? '' },
    ],
    cell: (r) => <PrimaryCell name={patientOf(r)} sub={appointmentOf(r)} />,
  },
  {
    id: 'doctor',
    header: 'Doctor',
    group: 'people',
    exportAs: [
      { header: 'Doctor Name', value: doctorOf },
      { header: 'Doctor Specialty', value: specialtyOf },
    ],
    cell: (r) => <TwoLineCell main={doctorOf(r)} sub={specialtyOf(r)} />,
  },
  {
    id: 'rating',
    header: 'Rating',
    group: 'review',
    exportValue: (r) => r.rating,
    cell: (r) => <Stars rating={r.rating} />,
  },
  {
    id: 'comment',
    header: 'Review',
    group: 'review',
    exportValue: (r) => filled(r.review_comment) ?? '',
    cell: (r) =>
      filled(r.review_comment) ? (
        <p
          className="max-w-44 truncate text-slate-700 italic xl:max-w-72 2xl:max-w-md"
          title={r.review_comment ?? ''}
        >
          “{r.review_comment}”
        </p>
      ) : (
        <span className="ui-muted">No written comment</span>
      ),
  },
  {
    id: 'created_at',
    header: 'Reviewed',
    group: 'review',
    hideBelow: 'xl',
    exportValue: (r) => formatExportDate(r.created_at, true),
    cell: (r) => (
      <ActivityCell label={formatDate(r.created_at)} when={timeAgo(r.created_at, now)} />
    ),
  },
  {
    id: 'status',
    header: 'Status',
    group: 'review',
    exportValue: reviewStatusOf,
    cell: (r) => <ReviewStatusPill review={r} />,
  },
];

export function ReviewCard({
  review: r,
  now,
  canModerate,
  isActive,
  onOpen,
}: {
  review: DoctorReviewItem;
  now: number;
  canModerate: boolean;
  isActive: boolean;
  onOpen: (r: DoctorReviewItem) => void;
}) {
  return (
    <RecordCard
      testId={`review-card-${r.id}`}
      icon={MessageSquare}
      name={patientOf(r)}
      sub={appointmentOf(r)}
      badge={<ReviewStatusPill review={r} />}
      details={[
        { label: 'Doctor', value: doctorOf(r), sub: specialtyOf(r) },
        { label: 'Rating', value: <Stars rating={r.rating} /> },
      ]}
      footer={`${formatDate(r.created_at)} · ${timeAgo(r.created_at, now)}`}
      actions={<OpenReviewButton review={r} canModerate={canModerate} onOpen={onOpen} />}
      isActive={isActive}
      onOpen={() => onOpen(r)}
    >
      {filled(r.review_comment) ? (
        <blockquote className="line-clamp-3 rounded-lg border border-slate-200/70 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-700 italic">
          “{r.review_comment}”
        </blockquote>
      ) : (
        <p className="ui-muted text-[11px]">No written comment</p>
      )}
    </RecordCard>
  );
}

/* ── Doctor summaries ── */

const DISTRIBUTION = [5, 4, 3, 2, 1] as const;
const starsOf = (d: DoctorRatingSummary, stars: (typeof DISTRIBUTION)[number]) =>
  d.distribution?.[`star${stars}`] ?? 0;

function RatingBars({ doctor: d }: { doctor: DoctorRatingSummary }) {
  const total = d.totalReviews || 0;
  return (
    <div className="w-44 space-y-0.5" aria-label="Reviews per star rating">
      {DISTRIBUTION.map((stars) => {
        const count = starsOf(d, stars);
        return (
          <div key={stars} className="flex items-center gap-1.5 text-[10px] leading-3">
            <span className="w-5 shrink-0 text-[10px]! whitespace-nowrap text-slate-500">{stars}★</span>
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100">
              <span
                className="block h-full rounded-full bg-amber-400"
                style={{ width: `${total ? (count / total) * 100 : 0}%` }}
              />
            </span>
            <span className="w-5 text-right font-mono text-slate-400">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

const moderationOf = (d: DoctorRatingSummary) =>
  [
    d.flaggedReviews ? `${d.flaggedReviews} flagged` : null,
    d.hiddenReviews ? `${d.hiddenReviews} hidden` : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'Nothing to moderate';

export const DOCTOR_COLUMN_GROUPS = [
  { id: 'doctor', label: 'Doctor', description: 'The doctor and their speciality.' },
  { id: 'ratings', label: 'Ratings', description: 'Average, reviews and moderation.' },
];

export const doctorSummaryColumns = (
  onShowReviews: (d: DoctorRatingSummary) => void,
): Column<DoctorRatingSummary>[] => [
  {
    id: 'doctorName',
    header: 'Doctor',
    group: 'doctor',
    hideable: false,
    sort: (d) => d.doctorName,
    exportAs: [
      { header: 'Doctor Name', value: (d) => d.doctorName },
      { header: 'Specialty', value: (d) => filled(d.specialization) ?? '' },
    ],
    cell: (d) => (
      <PrimaryCell
        name={d.doctorName}
        sub={filled(d.specialization) ?? 'Consultant Physician'}
        avatarSrc={d.profileImageUrl}
        onOpen={() => onShowReviews(d)}
      />
    ),
  },
  {
    id: 'averageRating',
    header: 'Average',
    group: 'ratings',
    sort: (d) => d.averageRating || 0,
    exportValue: (d) => (d.averageRating || 0).toFixed(1),
    cell: (d) => <Stars rating={d.averageRating} />,
  },
  {
    id: 'totalReviews',
    header: 'Reviews',
    group: 'ratings',
    sort: (d) => d.totalReviews || 0,
    exportValue: (d) => d.totalReviews || 0,
    cell: (d) => (
      <TwoLineCell
        main={`${d.totalReviews || 0} ${d.totalReviews === 1 ? 'review' : 'reviews'}`}
        sub={`${d.activeReviews || 0} active`}
      />
    ),
  },
  {
    id: 'distribution',
    header: 'Rating breakdown',
    group: 'ratings',
    hideBelow: 'lg',
    exportAs: DISTRIBUTION.map((stars) => ({
      header: `${stars} Star`,
      value: (d: DoctorRatingSummary) => starsOf(d, stars),
    })),
    cell: (d) => <RatingBars doctor={d} />,
    viewAs: (d) => [{ label: 'Rating breakdown', value: <RatingBars doctor={d} /> }],
  },
  {
    id: 'moderation',
    header: 'Moderation',
    group: 'ratings',
    sort: (d) => (d.flaggedReviews || 0) + (d.hiddenReviews || 0),
    exportAs: [
      { header: 'Flagged', value: (d) => d.flaggedReviews || 0 },
      { header: 'Hidden', value: (d) => d.hiddenReviews || 0 },
    ],
    cell: (d) =>
      d.flaggedReviews || d.hiddenReviews ? (
        <div className="flex flex-wrap gap-1">
          {d.flaggedReviews > 0 && (
            <StatusPill label={`${d.flaggedReviews} flagged`} tone="amber" />
          )}
          {d.hiddenReviews > 0 && <StatusPill label={`${d.hiddenReviews} hidden`} tone="red" />}
        </div>
      ) : (
        <span className="ui-muted">Nothing to moderate</span>
      ),
  },
];

export function ShowReviewsButton({
  doctor,
  onShow,
}: {
  doctor: DoctorRatingSummary;
  onShow: (d: DoctorRatingSummary) => void;
}) {
  return (
    <RecordAction
      icon={ListFilter}
      label={`Show the reviews of ${doctor.doctorName}`}
      text="Reviews"
      onClick={() => onShow(doctor)}
    />
  );
}

export function DoctorSummaryCard({
  doctor: d,
  onShow,
  onView,
}: {
  doctor: DoctorRatingSummary;
  onShow: (d: DoctorRatingSummary) => void;
  onView?: (() => void) | undefined;
}) {
  return (
    <RecordCard
      testId={`doctor-rating-card-${d.doctorId}`}
      icon={Stethoscope}
      name={d.doctorName}
      sub={filled(d.specialization) ?? 'Consultant Physician'}
      badge={<Stars rating={d.averageRating} />}
      details={[
        {
          label: 'Reviews',
          value: `${d.totalReviews || 0}`,
          sub: `${d.activeReviews || 0} active`,
        },
        { label: 'Moderation', value: moderationOf(d) },
      ]}
      footer={`${starsOf(d, 5)} five-star · ${starsOf(d, 1) + starsOf(d, 2)} low rated`}
      actions={
        <>
          {onView && (
            <RecordAction
              icon={Eye}
              label={`View ${d.doctorName}`}
              onClick={onView}
            />
          )}
          <ShowReviewsButton doctor={d} onShow={onShow} />
        </>
      }
      onOpen={() => onShow(d)}
    >
      <RatingBars doctor={d} />
    </RecordCard>
  );
}

/* ── Sections ── */

export type ReviewSection = 'reviews' | 'doctors';

const SECTIONS: { id: ReviewSection; label: string; icon: LucideIcon }[] = [
  { id: 'reviews', label: 'All Reviews', icon: ListFilter },
  { id: 'doctors', label: 'Doctor Summaries', icon: BarChart2 },
];

/** The two lists of the page, in the row under the title. */
export function ReviewsNav({
  active,
  onChange,
}: {
  active: ReviewSection;
  onChange: (section: ReviewSection) => void;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  // The list starts afresh on a switch: keep the keyboard focus on the tabs.
  useEffect(() => {
    if (document.activeElement === document.body) activeButton.current?.focus();
  }, []);
  return (
    <div
      role="group"
      aria-label="Ratings & Reviews sections"
      className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-100 px-2.5"
    >
      {SECTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          ref={active === id ? activeButton : undefined}
          type="button"
          aria-pressed={active === id}
          onClick={() => onChange(id)}
          className={cx(
            'ui-tap inline-flex h-9 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
            active === id
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <Icon size={13} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
