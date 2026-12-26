import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { reviewStats } from '../features/reviews/lib/reviewStats';
import { ReviewsManagementPage } from '../features/reviews/pages/ReviewsManagementPage';
import { reviewsApi } from '../features/reviews/services/reviewsApi';
import type { DoctorRatingSummary, DoctorReviewItem } from '../features/reviews/types/reviews';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../features/reviews/services/reviewsApi', () => ({
  reviewsApi: {
    getAdminReviews: vi.fn(),
    getDoctorRatingSummaries: vi.fn(),
    getAdminReviewDetails: vi.fn(),
    moderateReview: vi.fn(),
  },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

const mocked = vi.mocked(reviewsApi);
const created_at = '2026-12-10T05:00:00.000Z';

const review = (id: string, more: Partial<DoctorReviewItem>): DoctorReviewItem => ({
  id,
  appointment_id: `appt-${id}-0000`,
  patient_id: 'p',
  doctor_id: 'd1',
  rating: 5,
  review_comment: 'Very kind and clear',
  status: 'ACTIVE',
  created_at,
  updated_at: created_at,
  doctor_name: 'Dr. Asha Menon',
  doctor_specialty: 'Oncology',
  patient_name: 'Ravi Kumar',
  ...more,
});
const reviews = [
  review('r1', {}),
  review('r2', {
    rating: 2,
    status: 'FLAGGED',
    patient_name: 'Meena S',
    review_comment: 'Long wait',
    doctor_id: 'd2',
    doctor_name: 'Dr. Kiran Rao',
  }),
];
const summary = (id: string, name: string, more: Partial<DoctorRatingSummary>) => ({
  doctorId: id,
  doctorName: name,
  specialization: 'Oncology',
  averageRating: 5,
  totalReviews: 1,
  activeReviews: 1,
  hiddenReviews: 0,
  flaggedReviews: 0,
  distribution: { star5: 1, star4: 0, star3: 0, star2: 0, star1: 0 },
  ...more,
});
const summaries: DoctorRatingSummary[] = [
  summary('d1', 'Dr. Asha Menon', {
    totalReviews: 3,
    averageRating: 4,
    activeReviews: 2,
    hiddenReviews: 1,
    distribution: { star5: 1, star4: 1, star3: 1, star2: 0, star1: 0 },
  }),
  summary('d2', 'Dr. Kiran Rao', {
    averageRating: 2,
    flaggedReviews: 1,
    activeReviews: 0,
    distribution: { star5: 0, star4: 0, star3: 0, star2: 1, star1: 0 },
  }),
];

const lastQuery = () =>
  mocked.getAdminReviews.mock.calls.map(([params]) => params).findLast((p) => p?.limit !== 1);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocked.getAdminReviews.mockImplementation((params) => {
    const rows = reviews.filter(
      (r) =>
        (!params?.status || r.status === params.status) &&
        (!params?.doctor_id || r.doctor_id === params.doctor_id),
    );
    return Promise.resolve({
      reviews: rows,
      pagination: { page: 1, limit: params?.limit ?? 25, totalCount: rows.length, totalPages: 1 },
    });
  });
  mocked.getDoctorRatingSummaries.mockResolvedValue(summaries);
});

const openPage = async () => {
  renderWithProviders(<ReviewsManagementPage />);
  await screen.findByText('Ravi Kumar');
};
const stat = (label: string) =>
  within(screen.getByRole('list', { name: 'Ratings summary' }))
    .getByText(label)
    .closest('li')!;

describe('Ratings & Reviews', () => {
  it('lists the reviews under the figures', async () => {
    await openPage();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Ratings & Reviews' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Meena S')).toBeInTheDocument();
    await waitFor(() => expect(stat('Total reviews')).toHaveTextContent('4'));
    expect(stat('Average rating')).toHaveTextContent('3.5 / 5');
    expect(stat('Flagged')).toHaveTextContent('1');
  });

  it('asks the server for flagged reviews from the Flagged card', async () => {
    await openPage();
    await waitFor(() => expect(stat('Flagged')).toHaveTextContent('1'));
    fireEvent.click(within(stat('Flagged')).getByRole('button'));
    await waitFor(() => expect(lastQuery()?.status).toBe('FLAGGED'));
    await waitFor(() => expect(screen.queryByText('Ravi Kumar')).not.toBeInTheDocument());
    expect(screen.getByText('Meena S')).toBeInTheDocument();
  });

  it('keeps the search and filters of one section out of the other', async () => {
    await openPage();
    fireEvent.change(screen.getByPlaceholderText('Search patient, doctor, comment…'), {
      target: { value: 'Ravi' },
    });
    await waitFor(() => expect(lastQuery()?.search).toBe('Ravi'));

    fireEvent.click(screen.getByRole('button', { name: 'Doctor Summaries' }));
    const doctorSearch = screen.getByPlaceholderText('Search doctor, speciality…');
    expect(doctorSearch).toHaveValue('');
    expect(await screen.findByText('Dr. Asha Menon')).toBeInTheDocument();
    expect(screen.getByText('Dr. Kiran Rao')).toBeInTheDocument();

    fireEvent.change(doctorSearch, { target: { value: 'Kiran' } });
    fireEvent.click(screen.getByRole('button', { name: 'All Reviews' }));
    expect(screen.getByPlaceholderText('Search patient, doctor, comment…')).toHaveValue('');
    expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
    await waitFor(() => expect(lastQuery()?.search).toBeUndefined());
  });

  it('shows one doctor’s reviews from the Doctor Summaries tab', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Doctor Summaries' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Show the reviews of Dr. Kiran Rao' }),
    );
    await waitFor(() => expect(lastQuery()?.doctor_id).toBe('d2'));
    await waitFor(() => expect(screen.queryByText('Ravi Kumar')).not.toBeInTheDocument());
    expect(screen.getByText('Meena S')).toBeInTheDocument();
  });

  it('shows the doctor’s reviews, not a drawer, from the View icon', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Doctor Summaries' }));
    const row = (await screen.findByText('Dr. Kiran Rao')).closest('tr');
    if (!row) throw new Error('row not found');
    fireEvent.click(within(row).getByTitle('View'));
    await waitFor(() => expect(lastQuery()?.doctor_id).toBe('d2'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a review in the moderation drawer', async () => {
    mocked.getAdminReviewDetails.mockResolvedValue({
      review: reviews[0]!,
      moderationLogs: [],
      logs: [],
    });
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'View and moderate review by Ravi Kumar' }));
    await waitFor(() => expect(mocked.getAdminReviewDetails).toHaveBeenCalledWith('r1'));
  });

  it('shows View icons on the cards; on Doctor Summaries it shows the reviews, as in the table', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const reviewCard = await screen.findByTestId('review-card-r1');
    expect(
      within(reviewCard).getByRole('button', { name: 'View and moderate review by Ravi Kumar' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Doctor Summaries' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const summaryCard = await screen.findByTestId('doctor-rating-card-d2');
    fireEvent.click(within(summaryCard).getByRole('button', { name: 'View Dr. Kiran Rao' }));
    await waitFor(() => expect(lastQuery()?.doctor_id).toBe('d2'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('review figures', () => {
  it('works out the figures for one doctor', () => {
    const items = reviewStats(summaries, 'd1', '', vi.fn());
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(byId.total?.value).toBe(3);
    expect(byId.total?.note).toBe('Dr. Asha Menon');
    expect(byId.average?.value).toBe(4);
    expect(byId.hidden?.value).toBe(1);
    expect(byId['five-star']?.note).toBe('33% of reviews');
  });

  it('leaves the figures unknown while the summaries load', () => {
    const items = reviewStats(null, '', '', vi.fn());
    expect(items.every((i) => i.value === null)).toBe(true);
  });
});
