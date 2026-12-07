import api from '../../utils/api';

/** Tables that show onboarding email status, as the backend routes name them. */
export type OnboardingScope = 'patients' | 'doctors' | 'user-accounts';

export type OnboardingDisplayStatus = 'SENT' | 'SENDING' | 'PENDING' | 'FAILED' | 'NOT_SENT' | 'NO_EMAIL';

/** One row's onboarding email status (GET /onboarding-emails/:scope). */
export interface OnboardingStatusItem {
  entityId: string;
  status: OnboardingDisplayStatus;
  detail: string | null;
  failureReason: string | null;
  recipientEmail: string | null;
  attempts: number;
  lastAttemptAt: string | null;
  sentAt: string | null;
  nextRetryAt: string | null;
  /** True when an administrator may send (or resend after a failure) the email now. */
  canSend: boolean;
}

export async function fetchOnboardingStatuses(scope: OnboardingScope): Promise<OnboardingStatusItem[]> {
  const { data } = await api.get<OnboardingStatusItem[]>(`onboarding-emails/${scope}`);
  return Array.isArray(data) ? data : [];
}

/** Send (or resend after a failure) one person's onboarding email; returns the row's new status. */
export async function sendOnboardingEmail(
  scope: OnboardingScope,
  entityId: string,
): Promise<OnboardingStatusItem> {
  const { data } = await api.post<OnboardingStatusItem>(
    `onboarding-emails/${scope}/${encodeURIComponent(entityId)}/send`,
  );
  return data;
}

/* ── Send All Pending Emails ───────────────────────────────────────────── */

export type BulkCategory = 'patients' | 'doctors' | 'user_accounts';

export interface BulkCategoryCounts {
  total: number;
  sent: number;
  failed: number;
  skipped: number;
}

export interface BulkSendSummary {
  state: 'idle' | 'running' | 'completed';
  startedAt: string | null;
  finishedAt: string | null;
  categories: BulkCategory[];
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  skippedNoEmail: number;
  remaining: number;
  byCategory: Record<BulkCategory, BulkCategoryCounts>;
}

export interface BulkSendPreview {
  /** The tables this administrator may send for. */
  categories: BulkCategory[];
  eligible: number;
  byCategory: Record<BulkCategory, number>;
  running: boolean;
}

export async function previewBulkSend(): Promise<BulkSendPreview> {
  const { data } = await api.get<BulkSendPreview>('onboarding-emails/bulk-send/preview');
  return data;
}

/** Start a bulk run. Rejects with HTTP 409 (whose body carries `summary`) if one is already running. */
export async function startBulkSend(): Promise<BulkSendSummary> {
  const { data } = await api.post<BulkSendSummary>('onboarding-emails/bulk-send');
  return data;
}

export async function getBulkSendStatus(): Promise<BulkSendSummary> {
  const { data } = await api.get<BulkSendSummary>('onboarding-emails/bulk-send/status');
  return data;
}
