import { App } from 'antd';
import { Loader2, MessageSquareText, Star, Stethoscope } from 'lucide-react';
import { useEffect, useState } from 'react';

import { FormDrawerSection, FormDrawerTitle } from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, cx } from '../../../components/ui/primitives';
import { getErrorMessage } from '../../../utils/errors';
import {
  MAX_REVIEW_COMMENT,
  myReviewsApi,
  REVIEW_CATEGORIES,
  REVIEW_EDIT_DAYS,
  type ReviewCategoryKey,
  type ReviewEligibility,
  type ReviewInput,
} from '../services/myReviewsApi';

/** The visit being rated, as the patient's lists know it. */
export interface RatedVisit {
  appointmentId: string;
  doctorName: string;
  /** e.g. "12 Dec 2026 · 10:30 AM · #04" */
  visitLabel?: string | undefined;
}

const STAR_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/** Five stars to pick from; arrow keys move, a second click on the same star clears an optional one. */
export function StarInput({
  value,
  onChange,
  label,
  size = 26,
  optional = false,
  disabled = false,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  size?: number;
  optional?: boolean;
  disabled?: boolean;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center gap-1"
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
          tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
          disabled={disabled}
          className="cursor-pointer rounded-md p-0.5 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-teal-500 disabled:cursor-not-allowed"
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(optional && value === n ? 0 : n)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              onChange(Math.min(5, value + 1));
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              onChange(Math.max(optional ? 0 : 1, value - 1));
            }
          }}
        >
          <Star
            size={size}
            aria-hidden="true"
            className={cx(
              n <= shown ? 'fill-amber-400 text-amber-400' : 'fill-slate-100 text-slate-300',
            )}
          />
        </button>
      ))}
      <span className="ml-1.5 min-w-16 text-xs font-medium text-slate-600" aria-live="polite">
        {shown ? STAR_WORDS[shown] : optional ? 'Not rated' : ''}
      </span>
    </div>
  );
}

type Categories = Record<ReviewCategoryKey, number>;
const NO_CATEGORIES = Object.fromEntries(REVIEW_CATEGORIES.map((c) => [c.key, 0])) as Categories;

/**
 * Rate a doctor after a completed visit, or edit that rating, as in the patient app. What the
 * visit allows (rate, edit, or neither) comes from the server when the drawer opens.
 */
export default function RateDoctorDrawer({
  visit,
  onClose,
  onSaved,
}: {
  visit: RatedVisit | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  // A fresh form for each visit, so nothing of the last one shows while this one loads.
  if (!visit) return null;
  return <RateDoctorForm key={visit.appointmentId} visit={visit} onClose={onClose} onSaved={onSaved} />;
}

function RateDoctorForm({
  visit,
  onClose,
  onSaved,
}: {
  visit: RatedVisit;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [state, setState] = useState<ReviewEligibility | null>(null);
  const [loadError, setLoadError] = useState('');
  const [rating, setRating] = useState(0);
  const [categories, setCategories] = useState<Categories>(NO_CATEGORIES);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const { appointmentId } = visit;
  useEffect(() => {
    let live = true;
    myReviewsApi.eligibility(appointmentId).then(
      (e) => {
        if (!live) return;
        const r = e.existing_review;
        setState(e);
        setRating(r?.rating ?? 0);
        setComment(r?.review_comment ?? '');
        setCategories(
          Object.fromEntries(
            REVIEW_CATEGORIES.map((c) => [c.key, Number(r?.[c.key] ?? 0) || 0]),
          ) as Categories,
        );
      },
      (err: unknown) => {
        if (live) setLoadError(getErrorMessage(err, 'Could not load this visit.'));
      },
    );
    return () => {
      live = false;
    };
  }, [appointmentId]);

  const editing = Boolean(state?.already_reviewed);
  const canSave = state ? (editing ? state.can_edit : state.eligible) : false;
  const readOnly = Boolean(state) && !canSave;

  const save = async () => {
    if (!state || saving) return;
    if (rating < 1) {
      setError('Choose an overall rating from 1 to 5 stars.');
      return;
    }
    const input: ReviewInput = {
      rating,
      review_comment: comment.trim() || null,
      ...Object.fromEntries(REVIEW_CATEGORIES.map((c) => [c.key, categories[c.key] || null])),
    };
    setSaving(true);
    setError('');
    try {
      if (editing && state.review_id) await myReviewsApi.update(state.review_id, input);
      else await myReviewsApi.submit(visit.appointmentId, input);
      void message.success(editing ? 'Your review was updated' : 'Thank you for your review');
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err, 'Your review could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  const title = readOnly ? 'Your Review' : editing ? 'Edit Your Review' : 'Rate Your Doctor';
  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer"
      title={
        <FormDrawerTitle
          icon={<Star size={19} />}
          title={title}
          subtitle={`${visit.doctorName}${visit.visitLabel ? ` · ${visit.visitLabel}` : ''}`}
        />
      }
    >
      <form
        noValidate
        className="ui-modal-form"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="ui-modal-body">
          {loadError && <Alert>{loadError}</Alert>}
          {error && <Alert>{error}</Alert>}
          {!state && !loadError && (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 size={16} className="is-spinning" aria-hidden="true" /> Loading…
            </div>
          )}
          {state && readOnly && (
            <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-800" role="status">
              {editing
                ? state.existing_review?.status !== 'ACTIVE'
                  ? 'The clinic has moderated this review, so it can no longer be edited.'
                  : `Reviews can be edited for ${REVIEW_EDIT_DAYS} days after they are written.`
                : (state.reason ?? 'This visit cannot be rated.')}
            </p>
          )}

          {state && (editing || state.eligible) && (
            <>
              <FormDrawerSection icon={<Stethoscope size={14} />} title="Overall rating">
                <p className="mb-2 text-xs text-slate-500">
                  How was your consultation with {visit.doctorName}? <em className="text-rose-500">*</em>
                </p>
                <StarInput
                  label="Overall rating"
                  value={rating}
                  onChange={(n) => {
                    setRating(n);
                    setError('');
                  }}
                  size={30}
                  disabled={readOnly || saving}
                />
              </FormDrawerSection>

              <FormDrawerSection icon={<Star size={14} />} title="Rate the details (optional)">
                <div className="divide-y divide-slate-100">
                  {REVIEW_CATEGORIES.map((c) => (
                    <div
                      key={c.key}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span className="text-sm text-slate-700">{c.label}</span>
                      <StarInput
                        label={c.label}
                        value={categories[c.key]}
                        onChange={(n) => setCategories((prev) => ({ ...prev, [c.key]: n }))}
                        size={18}
                        optional
                        disabled={readOnly || saving}
                      />
                    </div>
                  ))}
                </div>
              </FormDrawerSection>

              <FormDrawerSection icon={<MessageSquareText size={14} />} title="Your review (optional)">
                <label className="ui-field is-full">
                  <span className="sr-only">Your review</span>
                  <textarea
                    className="ui-textarea"
                    rows={4}
                    maxLength={MAX_REVIEW_COMMENT}
                    placeholder="Share your experience with the doctor…"
                    value={comment}
                    disabled={readOnly || saving}
                    onChange={(e) => setComment(e.target.value)}
                  />
                  <span className="ui-field-hint text-right">
                    {comment.length} / {MAX_REVIEW_COMMENT}
                  </span>
                </label>
              </FormDrawerSection>
            </>
          )}
        </div>
        <div className="ui-modal-foot">
          <span className="ui-form-foot-note">
            {canSave
              ? `You can edit your review for ${REVIEW_EDIT_DAYS} days.`
              : 'Reviews help other patients choose their doctor.'}
          </span>
          <div className="ui-form-foot-actions">
            <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose} disabled={saving}>
              {canSave ? 'Cancel' : 'Close'}
            </button>
            {canSave && (
              <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
                {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Submit Review'}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
