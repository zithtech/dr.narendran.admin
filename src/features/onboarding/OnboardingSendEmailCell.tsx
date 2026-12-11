import { App } from 'antd';
import { Loader2, Mail, RotateCw } from 'lucide-react';
import { type MouseEvent, useRef, useState } from 'react';

import { getErrorMessage } from '../../utils/errors';
import type { OnboardingStatusItem } from './onboardingEmailApi';

interface Props {
  item: OnboardingStatusItem | undefined;
  loaded: boolean;
  onSend: () => Promise<OnboardingStatusItem>;
  /** Accessible name of the row, e.g. the patient's name. */
  rowLabel: string;
}

/** Why the button is disabled, for its tooltip. */
function unavailableReason(item: OnboardingStatusItem): string {
  if (item.status === 'SENT') return 'The onboarding email has already been sent';
  if (item.status === 'SENDING' || item.status === 'PENDING') return 'The onboarding email is being sent';
  if (item.status === 'NO_EMAIL') {
    return item.detail ?? 'No registered email address. Add one to the record to send the onboarding email.';
  }
  return item.detail ?? 'The onboarding email cannot be sent for this record';
}

/** The per-row "Send Email" action, kept apart from the Edit / Delete actions. */
export function OnboardingSendEmailCell({ item, loaded, onSend, rowLabel }: Props) {
  const { message, modal } = App.useApp();
  const [sending, setSending] = useState(false);
  // A ref, not state: two fast clicks must not both get through before a re-render.
  const inFlight = useRef(false);

  if (!item) {
    return <span className="ui-muted">{loaded ? '—' : '…'}</span>;
  }

  const isRetry = item.status === 'FAILED';
  const disabled = !item.canSend || sending;
  const actionLabel = isRetry ? 'Retry' : 'Send Email';

  const send = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    try {
      const updated = await onSend();
      if (updated.status === 'SENT') {
        void message.success(`Onboarding email sent to ${rowLabel}`);
      } else if (updated.status === 'FAILED') {
        void message.error(updated.failureReason ?? 'The onboarding email could not be delivered.');
      } else {
        void message.info('The onboarding email is being sent');
      }
    } catch (err) {
      void message.error(getErrorMessage(err, 'Failed to send the onboarding email'));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const handleClick = (event: MouseEvent) => {
    // Rows open details on click; this button must not.
    event.stopPropagation();
    if (disabled || inFlight.current) return;
    modal.confirm({
      title: isRetry ? 'Retry onboarding email?' : 'Send onboarding email?',
      content: isRetry
        ? `The last attempt to email ${rowLabel} failed. Send the welcome email again?`
        : `Send the welcome email to ${rowLabel}${item.recipientEmail ? ` (${item.recipientEmail})` : ''}?`,
      okText: isRetry ? 'Retry' : 'Send',
      cancelText: 'Cancel',
      onOk: () => {
        void send();
      },
    });
  };

  const Icon = sending ? Loader2 : isRetry ? RotateCw : Mail;
  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-busy={sending || undefined}
      title={item.canSend ? `${actionLabel}: onboarding email` : unavailableReason(item)}
      aria-label={`${actionLabel} onboarding email for ${rowLabel}`}
      className="ui-row-action-btn inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white disabled:hover:text-slate-700 cursor-pointer shrink-0"
    >
      <Icon size={12} className={sending ? 'animate-spin' : undefined} aria-hidden="true" />
      <span>{sending ? 'Sending…' : actionLabel}</span>
    </button>
  );
}
