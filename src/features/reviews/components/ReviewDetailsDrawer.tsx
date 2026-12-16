import { App } from 'antd';
import { CheckCircle2, Flag, ShieldAlert } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { ProfileDrawer, ProfileSection } from '../../../components/ui/ProfileDrawer';
import { usePermission } from '../../../context/PermissionContext';
import { formatDate, timeAgo } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import { reviewsApi } from '../services/reviewsApi';
import type {
  DoctorReviewItem,
  ModerationAction,
  ReviewModerationLog,
} from '../types/reviews';
import { doctorOf, patientOf, reviewStatusOf, ReviewStatusPill, Stars } from './ReviewListParts';

interface ReviewDetailsDrawerProps {
  reviewId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onReviewUpdated?: () => void;
}

export const ReviewDetailsDrawer: React.FC<ReviewDetailsDrawerProps> = ({
  reviewId,
  isOpen,
  onClose,
  onReviewUpdated,
}) => {
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const canModerate = canUpdate('REVIEWS');
  const [review, setReview] = useState<DoctorReviewItem | null>(null);
  const [logs, setLogs] = useState<ReviewModerationLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Moderation action form state
  const [pendingAction, setPendingAction] = useState<ModerationAction | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [moderating, setModerating] = useState(false);

  const fetchDetails = async (id: string) => {
    try {
      setLoading(true);
      setError(null);
      const data = await reviewsApi.getAdminReviewDetails(id);
      setReview(data.review);
      setLogs(data.logs ?? []);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load review details.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && reviewId) {
      const timer = window.setTimeout(() => {
        void fetchDetails(reviewId);
        setPendingAction(null);
        setReason('');
        setReasonError(null);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setReview(null);
      setLogs([]);
      setError(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, reviewId]);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    void message.success(`${label} copied to clipboard`);
  };

  const handleStartModeration = (action: ModerationAction) => {
    setPendingAction(action);
    setReason('');
    setReasonError(null);
  };

  const handleCancelModeration = () => {
    setPendingAction(null);
    setReason('');
    setReasonError(null);
  };

  const handleConfirmModeration = async () => {
    if (!reviewId || !pendingAction) return;

    if (!reason.trim() || reason.trim().length < 2) {
      setReasonError('Please provide a specific reason for this moderation action (min 2 characters).');
      return;
    }

    try {
      setModerating(true);
      setReasonError(null);
      const updated = await reviewsApi.moderateReview(reviewId, {
        action: pendingAction,
        reason: reason.trim(),
      });

      message.success(`Review status successfully changed to ${updated.status}.`);
      setPendingAction(null);
      setReason('');
      // Reload drawer details and trigger list refresh
      await fetchDetails(reviewId);
      onReviewUpdated?.();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to update review moderation status.');
      message.error(msg);
      setReasonError(msg);
    } finally {
      setModerating(false);
    }
  };

  const ratings = review
    ? [
        { label: 'Communication', value: review.communication_rating },
        { label: 'Experience', value: review.experience_rating },
        { label: 'Professionalism', value: review.professionalism_rating },
        { label: 'Waiting time', value: review.waiting_time_rating },
        { label: 'Overall satisfaction', value: review.satisfaction_rating },
      ]
    : [];

  return (
    <ProfileDrawer
      open={isOpen}
      onClose={onClose}
      label="Review details"
      profile={
        review
          ? {
              name: patientOf(review),
              sub: `#${review.id.slice(0, 8).toUpperCase()}`,
              status: { label: reviewStatusOf(review), active: review.status === 'ACTIVE' },
            }
          : { name: error ? 'Review' : 'Loading…' }
      }
      loading={loading}
      loadingText="Loading review details..."
      error={error}
      onRetry={() => {
        if (reviewId) {
          void fetchDetails(reviewId);
        }
      }}
      footer={
        <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
          Close
        </button>
      }
    >
      {review && !loading ? (
        <>
          <ProfileSection
            title="Review"
            rows={[
              { label: 'Rating', mark: '★', value: <Stars rating={review.rating} size={15} /> },
              {
                label: 'Comment',
                value: review.review_comment && (
                  <span className="profile-row-note">“{review.review_comment}”</span>
                ),
                empty: 'No written comment',
              },
              { label: 'Status', value: <ReviewStatusPill review={review} /> },
              {
                label: 'Reviewed on',
                value: formatDate(review.created_at),
                sub: timeAgo(review.created_at),
              },
              {
                label: 'Review ID',
                mark: 'Id',
                value: `#${review.id.slice(0, 8).toUpperCase()}`,
                action: {
                  label: 'Copy',
                  name: 'Copy review ID',
                  onClick: () => copyToClipboard(review.id, 'Review ID'),
                },
              },
            ]}
          />
          <ProfileSection
            title="Consultation"
            rows={[
              { label: 'Doctor', value: doctorOf(review), sub: review.doctor_specialty },
              {
                label: 'Consultation date',
                value: review.appointment_date && formatDate(review.appointment_date),
              },
              {
                label: 'Appointment',
                value:
                  review.appointment_id && `#${review.appointment_id.slice(0, 8).toUpperCase()}`,
                action: review.appointment_id
                  ? {
                      label: 'Copy',
                      name: 'Copy appointment ID',
                      onClick: () => copyToClipboard(review.appointment_id, 'Appointment ID'),
                    }
                  : undefined,
              },
            ]}
          />
          <ProfileSection title="Category ratings">
            <dl className="profile-scores">
              {ratings.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value ? <Stars rating={r.value} /> : 'Not rated'}</dd>
                </div>
              ))}
            </dl>
          </ProfileSection>

          {/* Moderation Controls Card */}
          {canModerate && (
            <ProfileSection title="Moderation controls">
              <p className="m-0 mb-3 text-xs text-slate-500">
                Update review visibility on doctor public profiles. Changes are audited with
                mandatory reasons.
              </p>

              {!pendingAction ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {review.status !== 'FLAGGED' && (
                    <button
                      type="button"
                      onClick={() => handleStartModeration('FLAG')}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer flex-1 xs:flex-initial"
                    >
                      <Flag size={12} />
                      <span>Flag for Review</span>
                    </button>
                  )}

                  {review.status !== 'HIDDEN' && (
                    <button
                      type="button"
                      onClick={() => handleStartModeration('HIDE')}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer flex-1 xs:flex-initial"
                    >
                      <ShieldAlert size={12} />
                      <span>Hide from Public Profile</span>
                    </button>
                  )}

                  {review.status !== 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleStartModeration('RESTORE')}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer flex-1 xs:flex-initial"
                    >
                      <CheckCircle2 size={12} />
                      <span>Restore to Active</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 uppercase tracking-wider">
                      Confirm Action: {pendingAction}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelModeration}
                      className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div>
                    <label htmlFor="moderation-reason-input" className="block text-xs font-semibold text-slate-700 mb-1">
                      Reason for Moderation (Required for audit log) *
                    </label>
                    <textarea
                      id="moderation-reason-input"
                      rows={2}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        if (reasonError) setReasonError(null);
                      }}
                      placeholder="State why this review is being moderated (e.g. Clinical review required, Off-topic content, Verified resolved)…"
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 bg-white placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                    {reasonError && (
                      <p className="text-xs text-rose-600 mt-1 font-medium">{reasonError}</p>
                    )}
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleCancelModeration}
                      className="h-7.5 px-3 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={moderating}
                      onClick={() => {
                        void handleConfirmModeration();
                      }}
                      className={`inline-flex items-center gap-1.5 h-7.5 px-3.5 text-xs font-bold rounded-lg text-white shadow-2xs cursor-pointer ${
                        pendingAction === 'HIDE'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : pendingAction === 'FLAG'
                            ? 'bg-amber-600 hover:bg-amber-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {moderating ? 'Updating…' : `Confirm ${pendingAction}`}
                    </button>
                  </div>
                </div>
              )}
            </ProfileSection>
          )}

          {/* Moderation History Audit Timeline */}
          <ProfileSection title={`Moderation audit logs (${logs.length})`}>
            {logs.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 text-xs flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            log.action === 'HIDE'
                              ? 'bg-rose-100 text-rose-800'
                              : log.action === 'FLAG'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {log.action}
                        </span>
                        <span className="text-slate-600 font-medium">
                          by {log.admin_name ?? 'Admin'}
                        </span>
                      </div>
                      <p className="text-slate-700 italic">"{log.reason}"</p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatDate(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">
                No moderation actions have been performed yet.
              </p>
            )}
          </ProfileSection>
        </>
      ) : null}
    </ProfileDrawer>
  );
};
