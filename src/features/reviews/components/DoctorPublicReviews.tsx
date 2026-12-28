import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Alert } from '../../../components/ui/primitives';
import { formatDate } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import {
  type DoctorPublicReviews as Reviews,
  myReviewsApi,
  type PublicReviewSort,
} from '../services/myReviewsApi';
import type { DoctorReviewItem } from '../types/reviews';
import { Stars } from './ReviewListParts';

const PAGE_SIZE = 5;
const STARS = ['star5', 'star4', 'star3', 'star2', 'star1'] as const;
const SORTS: { id: PublicReviewSort; label: string }[] = [
  { id: 'newest', label: 'Newest' },
  { id: 'highest', label: 'Highest' },
  { id: 'lowest', label: 'Lowest' },
];

/**
 * A doctor's rating and reviews as patients see them, like the doctor profile in the patient
 * app: active reviews only, with patient names masked by the server.
 */
export default function DoctorPublicReviews({ doctorId }: { doctorId: string }) {
  const [sort, setSort] = useState<PublicReviewSort>('newest');
  const [data, setData] = useState<Reviews | null>(null);
  const [items, setItems] = useState<DoctorReviewItem[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Bumped whenever the doctor or the sort changes (and on unmount): a response that
  // arrives for an older generation, e.g. a slow "Show more", is dropped.
  const generation = useRef(0);

  // State changes only once a request settles; the callers reset what they change.
  const load = useCallback(
    (nextPage: number, nextSort: PublicReviewSort, gen: number) =>
      myReviewsApi.doctorReviews(doctorId, { page: nextPage, limit: PAGE_SIZE, sort: nextSort }).then(
        (res) => {
          if (gen !== generation.current) return;
          setData(res);
          setPage(nextPage);
          setItems((prev) => (nextPage === 1 ? res.reviews : [...prev, ...res.reviews]));
          setError('');
          setLoading(false);
        },
        (err: unknown) => {
          if (gen !== generation.current) return;
          setError(getErrorMessage(err, 'Reviews could not be loaded.'));
          setLoading(false);
        },
      ),
    [doctorId],
  );

  useEffect(() => {
    generation.current += 1;
    load(1, sort, generation.current).catch(() => undefined);
    return () => {
      generation.current += 1;
    };
  }, [load, sort]);

  if (error && !data) return <Alert>{error}</Alert>;
  if (!data) {
    return (
      <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
        <Loader2 size={14} className="is-spinning" aria-hidden="true" /> Loading reviews…
      </div>
    );
  }

  const total = data.totalReviews;
  if (total === 0) {
    return (
      <p className="py-3 text-sm text-slate-500">
        No reviews yet. Patients can rate this doctor after a completed visit.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-center">
        <div className="text-center sm:pr-4">
          <div className="text-3xl font-bold text-slate-900 tabular-nums">
            {data.averageRating.toFixed(1)}
          </div>
          <Stars rating={data.averageRating} />
          <div className="mt-0.5 text-xs text-slate-500">
            {total} {total === 1 ? 'review' : 'reviews'}
          </div>
        </div>
        <ul className="space-y-1" aria-label="Star ratings">
          {STARS.map((key, i) => {
            const count = data.distribution[key] ?? 0;
            const share = Math.round((count / total) * 100);
            return (
              <li key={key} className="flex items-center gap-2 text-xs text-slate-600">
                <span className="w-10 shrink-0">{5 - i} {i === 4 ? 'star' : 'stars'}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-amber-400" style={{ width: `${share}%` }} />
                </span>
                <span className="w-6 shrink-0 text-right tabular-nums">{count}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex items-center gap-1" role="group" aria-label="Sort reviews">
        {SORTS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={sort === s.id}
            onClick={() => {
              if (s.id === sort) return;
              setData(null);
              setItems([]);
              setLoading(false);
              setSort(s.id);
            }}
            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
              sort === s.id
                ? 'border-teal-500 bg-teal-50 text-teal-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <ul className="divide-y divide-slate-100">
        {items.map((r) => (
          <li key={r.id} className="py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-800">{r.patient_name}</span>
              <span className="text-xs text-slate-500">{formatDate(r.created_at)}</span>
            </div>
            <Stars rating={r.rating} size={11} />
            {r.review_comment?.trim() && (
              <p className="mt-1 text-sm whitespace-pre-line text-slate-700">{r.review_comment}</p>
            )}
          </li>
        ))}
      </ul>

      {error && <Alert>{error}</Alert>}
      {page < data.pagination.totalPages && (
        <button
          type="button"
          className="ui-btn ui-btn-neutral w-full"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            void load(page + 1, sort, generation.current);
          }}
        >
          {loading && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
          Show more reviews
        </button>
      )}
    </div>
  );
}
