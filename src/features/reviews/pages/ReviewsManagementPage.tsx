import { Star } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { DataView, type Facet } from '../../../components/ui/DataView';
import { QuickSelect } from '../../../components/ui/QuickSelect';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useCountedServerResource } from '../../../hooks/useCountedServerResource';
import type { FacetCounts, ServerListQuery, ServerPage } from '../../../hooks/useServerResource';
import { filled } from '../../../lib/format';
import { ReviewDetailsDrawer } from '../components/ReviewDetailsDrawer';
import {
  DOCTOR_COLUMN_GROUPS,
  doctorOf,
  DoctorSummaryCard,
  doctorSummaryColumns,
  OpenReviewButton,
  patientOf,
  REVIEW_COLUMN_GROUPS,
  ReviewCard,
  reviewColumns,
  type ReviewSection,
  ReviewsNav,
  ShowReviewsButton,
} from '../components/ReviewListParts';
import {
  joinScope,
  RATING_VALUES,
  ratingCounts,
  ratingLabel,
  REVIEW_STATUS_LABELS,
  reviewStats,
  splitScope,
} from '../lib/reviewStats';
import { reviewsApi } from '../services/reviewsApi';
import type { DoctorRatingSummary, DoctorReviewItem, ReviewStatus } from '../types/reviews';

/** A doctor summary as a list row. */
type DoctorRow = DoctorRatingSummary & { id: string };

async function fetchReviewPage(q: ServerListQuery): Promise<ServerPage<DoctorReviewItem>> {
  const { status, doctorId } = splitScope(q.tab);
  const { reviews, pagination } = await reviewsApi.getAdminReviews({
    page: q.page,
    limit: q.perPage,
    doctor_id: doctorId || undefined,
    rating: q.filters.rating ? Number(q.filters.rating) : undefined,
    status: status || undefined,
    search: q.search || undefined,
    startDate: q.from ?? undefined,
    endDate: q.to ?? undefined,
  });
  return { items: reviews, total: pagination.totalCount, overall: pagination.totalCount };
}

interface ReviewCounts {
  /** Every review, before any filter. */
  total: number | null;
  summaries: DoctorRatingSummary[];
}

async function fetchReviewCounts(): Promise<ReviewCounts> {
  const [summaries, total] = await Promise.all([
    reviewsApi.getDoctorRatingSummaries(),
    reviewsApi.getAdminReviews({ page: 1, limit: 1 }).then(
      (res) => res.pagination.totalCount,
      () => null,
    ),
  ]);
  return { total, summaries };
}

const facetCountsOf = (counts: ReviewCounts): FacetCounts => ({
  rating: ratingCounts(counts.summaries),
});

const FACETS: Facet<DoctorReviewItem>[] = [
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

export function ReviewsManagementPage() {
  const { canUpdate } = usePermission();
  const canModerate = canUpdate('REVIEWS');
  const [section, setSection] = useState<ReviewSection>('reviews');
  const [status, setStatus] = useState<ReviewStatus | ''>('');
  const [doctorId, setDoctorId] = useState('');
  // The review stays set while the drawer closes, so that its content does not vanish first.
  const [openReviewId, setOpenReviewId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const { resource, counts } = useCountedServerResource(
    fetchReviewPage,
    'reviews',
    fetchReviewCounts,
    facetCountsOf,
  );
  const summaries = counts?.summaries ?? null;
  const doctorRows = useMemo<DoctorRow[]>(
    () => (summaries ?? []).map((d) => ({ ...d, id: d.doctorId })),
    [summaries],
  );

  const openReview = (r: DoctorReviewItem) => {
    setOpenReviewId(r.id);
    setIsDrawerOpen(true);
  };
  const showDoctorReviews = useCallback((d: DoctorRatingSummary) => {
    setDoctorId(d.doctorId);
    setStatus('');
    setSection('reviews');
  }, []);

  const doctorLabels = useMemo(
    () => Object.fromEntries((summaries ?? []).map((d) => [d.doctorId, d.doctorName])),
    [summaries],
  );
  // Status and doctor are also set by the cards and the Doctor Summaries tab,
  // so they live outside the filter panel.
  const statusSelect = {
    label: 'Review status',
    allLabel: 'All statuses',
    labels: REVIEW_STATUS_LABELS,
    value: status,
    onChange: setStatus,
  };
  const doctorSelect = {
    label: 'Doctor',
    allLabel: 'All doctors',
    labels: doctorLabels,
    value: doctorId,
    onChange: setDoctorId,
  };
  const columns = useMemo(() => reviewColumns(now), [now]);
  const doctorColumns = useMemo(() => doctorSummaryColumns(showDoctorReviews), [showDoctorReviews]);
  const activeId = isDrawerOpen ? openReviewId : null;
  const loaded = resource.syncedAt !== null;
  const nav = <ReviewsNav active={section} onChange={setSection} />;
  const stats =
    resource.error && !loaded ? null : (
      <StatStrip
        label="Ratings summary"
        items={reviewStats(summaries, doctorId, status, (next) => {
          setStatus(next);
          setSection('reviews');
        })}
        loading={!counts}
      />
    );
  const common = {
    moduleSlug: 'REVIEWS',
    layout: 'workspace',
    accent: 'teal',
    title: 'Ratings & Reviews',
    subtitle: 'Patient feedback on consultations, doctor ratings and review moderation.',
    icon: Star,
    enableDesktopCardView: true,
    desktopViewModePlacement: 'header',
  } as const;

  const refreshAll = useCallback(() => {
    void resource.refresh();
  }, [resource]);

  return (
    <>
      {/* The keys keep each section's search and filters its own. */}
      {section === 'reviews' ? (
        <DataView<DoctorReviewItem>
          key="reviews"
          {...common}
          prefsKey="ADMIN_REVIEWS"
          noun="review"
          nounPlural="reviews"
          resource={resource}
          summary={
            <>
              {nav}
              {stats}
              <QuickSelect placement="phone" {...statusSelect} />
              <QuickSelect placement="phone" {...doctorSelect} />
            </>
          }
          searchPlaceholder="Search patient, doctor, comment…"
          searchFields={(r) => [patientOf(r), doctorOf(r), r.review_comment]}
          facets={FACETS}
          dateOf={(r) => r.created_at}
          dateLabel="Reviewed"
          activeTab={joinScope(status, doctorId)}
          onTabChange={() => {
            setStatus('');
            setDoctorId('');
          }}
          scope={joinScope(status, doctorId)}
          toolbarExtra={
            <>
              <QuickSelect placement="toolbar" {...statusSelect} />
              <QuickSelect placement="toolbar" {...doctorSelect} />
            </>
          }
          columnGroups={REVIEW_COLUMN_GROUPS}
          columns={columns}
          view="own"
          onRowClick={openReview}
          activeId={activeId}
          rowActions={(r) => (
            <OpenReviewButton review={r} canModerate={canModerate} onOpen={openReview} />
          )}
          renderMobileCard={(r) => (
            <ReviewCard
              key={r.id}
              review={r}
              now={now}
              canModerate={canModerate}
              isActive={activeId === r.id}
              onOpen={openReview}
            />
          )}
          emptyTitle="No reviews yet"
          emptyHint="Reviews appear here once patients rate their completed consultations."
        />
      ) : (
        <DataView<DoctorRow>
          key="doctors"
          {...common}
          prefsKey="ADMIN_REVIEW_DOCTORS"
          noun="doctor"
          nounPlural="doctors"
          resource={{
            items: doctorRows,
            loading: !counts,
            error: '',
            syncedAt: counts ? resource.syncedAt : null,
            refresh: resource.refresh,
          }}
          summary={
            <>
              {nav}
              {stats}
            </>
          }
          searchPlaceholder="Search doctor, speciality…"
          searchFields={(d) => [d.doctorName, d.specialization]}
          facets={[]}
          columnGroups={DOCTOR_COLUMN_GROUPS}
          columns={doctorColumns}
          viewProfile={(d) => ({
            name: d.doctorName,
            sub: filled(d.specialization) ?? 'Consultant Physician',
            avatarSrc: d.profileImageUrl,
          })}
          view="drawer"
          viewOpenLabel="Show reviews"
          onRowClick={showDoctorReviews}
          rowActions={(d) => <ShowReviewsButton doctor={d} onShow={showDoctorReviews} />}
          renderMobileCard={(d, h) => (
            <DoctorSummaryCard
              key={d.doctorId}
              doctor={d}
              onShow={showDoctorReviews}
              onView={h.onView}
            />
          )}
          emptyTitle="No doctor ratings yet"
          emptyHint="Doctors appear here once patients rate their consultations."
        />
      )}
      <ReviewDetailsDrawer
        reviewId={openReviewId}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onReviewUpdated={refreshAll}
      />
    </>
  );
}
