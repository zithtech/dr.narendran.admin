import api from '../../../utils/api';
import type { DoctorReviewItem, ReviewRatingDistribution } from '../types/reviews';

/** What a patient sends for a review; the categories and the comment are optional. */
export interface ReviewInput {
  rating: number;
  review_comment?: string | null;
  communication_rating?: number | null;
  experience_rating?: number | null;
  professionalism_rating?: number | null;
  waiting_time_rating?: number | null;
  satisfaction_rating?: number | null;
}

/** One of the signed-in patient's reviews; `can_edit` while active and within 30 days. */
export interface MyReview extends DoctorReviewItem {
  can_edit: boolean;
}

/** A doctor's public rating: active reviews only, patient names masked. */
export interface DoctorPublicReviews {
  doctorId: string;
  averageRating: number;
  totalReviews: number;
  distribution: ReviewRatingDistribution;
  reviews: DoctorReviewItem[];
  pagination: { page: number; limit: number; totalPages: number; totalCount: number };
}

/** Whether an appointment can be rated now, and the review it already has. */
export interface ReviewEligibility {
  eligible: boolean;
  already_reviewed: boolean;
  appointment_status: string;
  review_id?: string | null;
  can_edit: boolean;
  existing_review?: DoctorReviewItem | null;
  reason?: string | null;
}

export type PublicReviewSort = 'newest' | 'highest' | 'lowest';

/**
 * The review calls of the patient and doctor logins, the same endpoints the patient app uses.
 * The backend takes the patient or doctor from the session.
 */
export const myReviewsApi = {
  async submit(appointmentId: string, input: ReviewInput): Promise<DoctorReviewItem> {
    const res = await api.post<{ data: DoctorReviewItem }>('patient/reviews', {
      appointment_id: appointmentId,
      ...input,
    });
    return res.data.data;
  },

  async eligibility(appointmentId: string): Promise<ReviewEligibility> {
    const res = await api.get<{ data: ReviewEligibility }>(
      `patient/appointments/${encodeURIComponent(appointmentId)}/review-eligibility`,
    );
    return res.data.data;
  },

  async update(reviewId: string, input: ReviewInput): Promise<DoctorReviewItem> {
    const res = await api.put<{ data: DoctorReviewItem }>(
      `patient/reviews/${encodeURIComponent(reviewId)}`,
      input,
    );
    return res.data.data;
  },

  /** Every review of the signed-in patient (the API serves up to 100 a page). */
  async listMine(): Promise<MyReview[]> {
    const all: MyReview[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const res = await api.get<{ data: MyReview[]; pagination?: { totalPages?: number } }>(
        'patient/reviews',
        { params: { page, limit: 100 } },
      );
      all.push(...(res.data.data ?? []));
      if (page >= (res.data.pagination?.totalPages ?? 1)) break;
    }
    return all;
  },

  async doctorReviews(
    doctorId: string,
    params: { page?: number; limit?: number; sort?: PublicReviewSort } = {},
  ): Promise<DoctorPublicReviews> {
    const res = await api.get<{ data?: Partial<DoctorPublicReviews> }>(
      `doctors/${encodeURIComponent(doctorId)}/reviews`,
      { params: { page: params.page ?? 1, limit: params.limit ?? 5, sort: params.sort ?? 'newest' } },
    );
    // Missing parts read as "no reviews" rather than breaking the booking page around them.
    const d = res.data.data ?? {};
    const dist = d.distribution;
    return {
      doctorId,
      averageRating: Number(d.averageRating) || 0,
      totalReviews: Number(d.totalReviews) || 0,
      distribution: {
        star5: Number(dist?.star5) || 0,
        star4: Number(dist?.star4) || 0,
        star3: Number(dist?.star3) || 0,
        star2: Number(dist?.star2) || 0,
        star1: Number(dist?.star1) || 0,
      },
      reviews: Array.isArray(d.reviews) ? d.reviews : [],
      pagination: {
        page: Number(d.pagination?.page) || 1,
        limit: Number(d.pagination?.limit) || (params.limit ?? 5),
        totalPages: Number(d.pagination?.totalPages) || 1,
        totalCount: Number(d.pagination?.totalCount) || 0,
      },
    };
  },
};

/** The five optional category ratings, with the labels the patient app shows. */
export const REVIEW_CATEGORIES = [
  { key: 'communication_rating', label: "Doctor's Communication" },
  { key: 'experience_rating', label: 'Consultation Experience' },
  { key: 'professionalism_rating', label: 'Professionalism & Care' },
  { key: 'waiting_time_rating', label: 'Waiting Time Experience' },
  { key: 'satisfaction_rating', label: 'Overall Satisfaction' },
] as const;

export type ReviewCategoryKey = (typeof REVIEW_CATEGORIES)[number]['key'];

/** Days a review can be edited after it was written (the backend's window). */
export const REVIEW_EDIT_DAYS = 30;

export const MAX_REVIEW_COMMENT = 2000;
