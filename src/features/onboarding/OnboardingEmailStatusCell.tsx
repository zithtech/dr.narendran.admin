import { Tooltip } from 'antd';

import { StatusPill, type StatusTone } from '../../components/ui/CommonTable';
import { formatDate } from '../../lib/format';
import type { OnboardingDisplayStatus, OnboardingStatusItem } from './onboardingEmailApi';

export const ONBOARDING_STATUS_LABEL: Record<OnboardingDisplayStatus, string> = {
  SENT: 'Sent',
  SENDING: 'Sending',
  PENDING: 'Pending',
  FAILED: 'Failed',
  NOT_SENT: 'Not Sent',
  NO_EMAIL: 'No Email',
};

const TONE: Record<OnboardingDisplayStatus, StatusTone> = {
  SENT: 'green',
  SENDING: 'blue',
  PENDING: 'amber',
  FAILED: 'red',
  NOT_SENT: 'gray',
  NO_EMAIL: 'amber',
};

function when(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${formatDate(value)}, ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

function detailLines(item: OnboardingStatusItem): string[] {
  const lines: string[] = [];
  if (item.recipientEmail) {
    lines.push(item.status === 'NO_EMAIL' ? `Registered: ${item.recipientEmail}` : `To: ${item.recipientEmail}`);
  }
  const sent = when(item.sentAt);
  if (sent) lines.push(`Sent: ${sent}`);
  if (item.status === 'FAILED' && item.failureReason) lines.push(`Reason: ${item.failureReason}`);
  const last = when(item.lastAttemptAt);
  if (item.status !== 'SENT' && last) lines.push(`Last attempt: ${last}`);
  if (item.attempts > 0 && item.status !== 'SENT') lines.push(`Attempts: ${String(item.attempts)}`);
  const next = when(item.nextRetryAt);
  if (item.status === 'FAILED' && next) lines.push(`Next automatic retry: after ${next}`);
  if (item.detail) lines.push(item.detail);
  return lines;
}

interface Props {
  item: OnboardingStatusItem | undefined;
  loaded: boolean;
}

export function OnboardingEmailStatusCell({ item, loaded }: Props) {
  if (!item) {
    return <span className="ui-muted">{loaded ? '—' : '…'}</span>;
  }

  const label = ONBOARDING_STATUS_LABEL[item.status];
  const lines = detailLines(item);

  return (
    <div className="flex items-center gap-1.5 min-w-0" data-testid="onboarding-email-status">
      <Tooltip
        title={
          lines.length > 0 ? (
            <div className="space-y-0.5 text-[11px] leading-snug">
              {lines.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          ) : undefined
        }
      >
        <span
          tabIndex={lines.length > 0 ? 0 : undefined}
          aria-label={`Onboarding email: ${label}${lines.length > 0 ? `. ${lines.join('. ')}` : ''}`}
        >
          <StatusPill label={label} tone={TONE[item.status]} />
        </span>
      </Tooltip>
    </div>
  );
}
