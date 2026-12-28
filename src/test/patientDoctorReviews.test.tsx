import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DOCTOR_OWN_DATA_SLUGS, NAVIGATION_CATEGORIES, withDoctorOwnPages } from '../components/navigation/navigationConfig';
import DoctorPublicReviews from '../features/reviews/components/DoctorPublicReviews';
import RateDoctorDrawer from '../features/reviews/components/RateDoctorDrawer';
import { DoctorMyReviewsPage } from '../features/reviews/pages/DoctorMyReviewsPage';
import PatientAppointmentsPage from '../pages/patient/PatientAppointmentsPage';
import PatientReviewsPage from '../pages/patient/PatientReviewsPage';
import api from '../utils/api';
import { pagedAnswer } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const visit = (id: string, status: string, review?: object) => ({
  id,
  patientId: 'u3',
  doctorId: 'doc-1',
  scheduledStart: '2026-11-03T04:30:00.000Z',
  scheduledEnd: '2026-11-03T05:00:00.000Z',
  date: '03 Nov 2026',
  time: '10:00 AM',
  tokenNumber: `#0${id}`,
  purpose: 'Consultation',
  status,
  doctorName: 'Dr. Asha',
  ...(review ? { review } : {}),
});

const eligible = {
  eligible: true,
  already_reviewed: false,
  appointment_status: 'completed',
  can_edit: false,
};
const reviewed = (canEdit: boolean, status = 'ACTIVE') => ({
  eligible: false,
  already_reviewed: true,
  appointment_status: 'completed',
  review_id: 'rev-1',
  can_edit: canEdit,
  existing_review: {
    id: 'rev-1',
    rating: 4,
    review_comment: 'Kind and clear',
    communication_rating: 5,
    status,
    created_at: '2026-12-01T10:00:00Z',
  },
});

const serveEligibility = (answer: object) =>
  vi.mocked(api.get).mockResolvedValue({ data: { status: 'success', data: answer } });

const visitInfo = { appointmentId: 'appt-1', doctorName: 'Dr. Asha', visitLabel: '03 Nov 2026' };

describe('Rate Doctor drawer', () => {
  beforeEach(() => vi.clearAllMocks());

  it('needs an overall rating, then sends it with the categories and comment', async () => {
    serveEligibility(eligible);
    vi.mocked(api.post).mockResolvedValue({ data: { data: { id: 'rev-1' } } });
    const onSaved = vi.fn();
    renderWithProviders(<RateDoctorDrawer visit={visitInfo} onClose={vi.fn()} onSaved={onSaved} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Submit Review' }));
    expect(await screen.findByText(/Choose an overall rating/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    const overall = screen.getByRole('group', { name: 'Overall rating' });
    fireEvent.click(within(overall).getByRole('button', { name: '4 stars' }));
    const waiting = screen.getByRole('group', { name: 'Waiting Time Experience' });
    fireEvent.click(within(waiting).getByRole('button', { name: '2 stars' }));
    fireEvent.change(screen.getByPlaceholderText(/Share your experience/), {
      target: { value: '  Very helpful  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith('patient/reviews', {
      appointment_id: 'appt-1',
      rating: 4,
      review_comment: 'Very helpful',
      communication_rating: null,
      experience_rating: null,
      professionalism_rating: null,
      waiting_time_rating: 2,
      satisfaction_rating: null,
    });
  });

  it('edits an existing review within the edit window', async () => {
    serveEligibility(reviewed(true));
    vi.mocked(api.put).mockResolvedValue({ data: { data: { id: 'rev-1' } } });
    const onSaved = vi.fn();
    renderWithProviders(<RateDoctorDrawer visit={visitInfo} onClose={vi.fn()} onSaved={onSaved} />);

    expect(await screen.findByDisplayValue('Kind and clear')).toBeInTheDocument();
    const overall = screen.getByRole('group', { name: 'Overall rating' });
    expect(within(overall).getByRole('button', { name: '4 stars' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(overall).getByRole('button', { name: '5 stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.put).toHaveBeenCalledWith(
      'patient/reviews/rev-1',
      expect.objectContaining({ rating: 5, communication_rating: 5, review_comment: 'Kind and clear' }),
    );
  });

  it('only shows a review that can no longer be edited', async () => {
    serveEligibility(reviewed(false, 'HIDDEN'));
    renderWithProviders(<RateDoctorDrawer visit={visitInfo} onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(await screen.findByText(/clinic has moderated this review/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Changes|Submit Review/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0);
  });
});

describe('Patient pages', () => {
  beforeEach(() => vi.clearAllMocks());

  it('offers Rate Doctor on completed visits only, and the review on rated ones', async () => {
    vi.mocked(api.get).mockImplementation((_url, config) => {
      const tab = (config?.params as { tab?: string } | undefined)?.tab;
      const data =
        tab === 'history'
          ? [
              visit('2', 'completed'),
              visit('3', 'completed', { id: 'rev-3', rating: 4, status: 'ACTIVE', canEdit: true }),
              visit('4', 'cancelled'),
            ]
          : [];
      return Promise.resolve({ data: { status: 'success', data } });
    });
    renderWithProviders(<PatientAppointmentsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /^Past & Cancelled/ }));
    expect(await screen.findAllByRole('button', { name: 'Rate Dr. Asha' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Edit your 4-star review' })).toBeInTheDocument();
  });

  it('lists the patient’s reviews with what they may still do', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        data: [
          {
            id: 'r1',
            appointment_id: 'a1',
            doctor_name: 'Asha',
            rating: 5,
            review_comment: 'Great',
            status: 'ACTIVE',
            can_edit: true,
            created_at: '2026-12-10T10:00:00Z',
          },
          {
            id: 'r2',
            appointment_id: 'a2',
            doctor_name: 'Dr. Ravi',
            rating: 2,
            status: 'HIDDEN',
            can_edit: false,
            created_at: '2026-10-10T10:00:00Z',
          },
        ],
        pagination: { totalPages: 1 },
      },
    });
    renderWithProviders(<PatientReviewsPage />);

    expect((await screen.findAllByText('Dr. Asha')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Hidden by the clinic').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /^Edit$/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^View$/ })).toHaveLength(1);
    expect(api.get).toHaveBeenCalledWith('patient/reviews', { params: { page: 1, limit: 100 } });
  });
});

describe('Doctor login', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the doctor’s own reviews and figures from the server', async () => {
    const rows = [
      {
        id: 'r1',
        appointmentId: 'a1',
        rating: 5,
        comment: 'Explained everything',
        communicationRating: 5,
        createdAt: '2026-12-10T10:00:00Z',
        appointmentDate: '2026-12-09T10:00:00Z',
        tokenNumber: '04',
        patientName: 'Ravi K.',
      },
    ];
    vi.mocked(api.get).mockImplementation((_url, config) => {
      const answer = pagedAnswer(rows, (config?.params ?? {}) as Record<string, unknown>);
      return Promise.resolve({
        data: {
          ...answer,
          meta: {
            ...answer.meta,
            stats: { average: 4.5, thisMonth: 1, star5: 1, star4: 1, star3: 0, star2: 0, star1: 0, communication: 5 },
          },
        },
      });
    });
    renderWithProviders(<DoctorMyReviewsPage />);

    expect((await screen.findAllByText('Ravi K.')).length).toBeGreaterThan(0);
    expect(vi.mocked(api.get).mock.calls[0]?.[0]).toBe('doctor/reviews');
    expect(screen.getByText('4.5')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Rating breakdown' })).toBeInTheDocument();
  });

  it('adds My Ratings & Reviews to the doctor menu only, outside the role editor', () => {
    const slugs = (cats: typeof NAVIGATION_CATEGORIES) =>
      cats.flatMap((c) => c.modules.map((m) => m.slug));
    expect(slugs(NAVIGATION_CATEGORIES)).not.toContain('MY_DOCTOR_REVIEWS');
    expect(slugs(withDoctorOwnPages(NAVIGATION_CATEGORIES))).toContain('MY_DOCTOR_REVIEWS');
    expect(DOCTOR_OWN_DATA_SLUGS.has('MY_DOCTOR_REVIEWS')).toBe(true);
  });
});

describe('public doctor reviews', () => {
  const review = (id: string, rating: number) => ({
    id,
    rating,
    review_comment: `Review ${id}`,
    patient_name: `Patient ${id}`,
    status: 'ACTIVE',
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
  });
  const answer = (reviews: object[], totalPages: number) => ({
    data: {
      data: {
        averageRating: 4,
        totalReviews: 10,
        distribution: { star5: 5, star4: 5, star3: 0, star2: 0, star1: 0 },
        reviews,
        pagination: { page: 1, limit: 5, totalPages, totalCount: 10 },
      },
    },
  });

  it('drops a "Show more" page that arrives after the sort changed', async () => {
    const pending: Record<string, (value: unknown) => void> = {};
    vi.mocked(api.get).mockImplementation((_url, config) => {
      const { page, sort } = (config as { params: { page: number; sort: string } }).params;
      return new Promise((resolve) => {
        pending[`${sort}:${page}`] = resolve;
      });
    });
    renderWithProviders(<DoctorPublicReviews doctorId="doc-1" />);

    await waitFor(() => expect(pending['newest:1']).toBeDefined());
    pending['newest:1']!(answer([review('n1', 5)], 2));
    fireEvent.click(await screen.findByRole('button', { name: /Show more reviews/ }));
    await waitFor(() => expect(pending['newest:2']).toBeDefined());

    // Change the sort while page 2 of "Newest" is still on its way.
    fireEvent.click(screen.getByRole('button', { name: 'Highest' }));
    await waitFor(() => expect(pending['highest:1']).toBeDefined());
    pending['highest:1']!(answer([review('h1', 5)], 2));
    await screen.findByText('Review h1');

    pending['newest:2']!(answer([review('n2', 4)], 2));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Review n2')).toBeNull();
    expect(screen.queryByText('Review n1')).toBeNull();
    expect(screen.getByRole('button', { name: /Show more reviews/ })).toBeEnabled();
  });
});
