import type { Doctor } from '../../../components/DoctorModal';

/**
 * The doctor's rating from active reviews. The API sends text ("4.5", "12"), and a made-up
 * "5.0" when nobody has rated yet, so the count decides whether there is a rating.
 */
export function doctorRatingOf(d: Doctor): { average: number; count: number } | null {
  const raw = d as { rating?: string | number; reviews?: string | number };
  const count = Number(raw.reviews ?? 0);
  const average = Number(raw.rating ?? 0);
  return count > 0 && average > 0 ? { average, count } : null;
}
