import { App } from 'antd';
import dayjs from 'dayjs';
import { History, KeyRound, LayoutGrid, Mail } from 'lucide-react';
import { useState } from 'react';

import type { OnboardingStatusItem } from '../features/onboarding/onboardingEmailApi';
import {
  ONBOARDING_STATUS_LABEL,
  OnboardingEmailStatusCell,
} from '../features/onboarding/OnboardingEmailStatusCell';
import { formatDate, timeAgo, titleCase } from '../lib/format';
import { getErrorMessage } from '../utils/errors';
import { lastChangeOf } from './NetworkListParts';
import { CopyableCode } from './ui/CopyableCode';
import { ConfirmDialog } from './ui/Modal';
import { Badge, type BadgeTone, StatusDot } from './ui/primitives';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';
import type { UserAccount } from './UserModal';

const ROLE_TONE: Record<string, BadgeTone> = {
  ADMIN: 'violet',
  SUPER_ADMIN: 'violet',
  DOCTOR: 'blue',
  PATIENT: 'green',
};

export function RoleBadge({ role }: { role: string }) {
  return <Badge tone={ROLE_TONE[role.toUpperCase()] ?? 'amber'}>{titleCase(role)}</Badge>;
}

/** The view drawer of a user account, in the section layout. */
export default function UserAccountDrawer({
  account: u,
  onboarding,
  onboardingLoaded,
  onClose,
  onEdit,
  onDelete,
  onSendEmail,
  deleteWarning,
}: {
  account: UserAccount;
  onboarding: OnboardingStatusItem | undefined;
  onboardingLoaded: boolean;
  onClose: () => void;
  /** Left out without the right to edit. */
  onEdit?: (() => void) | undefined;
  /** Left out without the right to delete. */
  onDelete?: (() => Promise<unknown>) | undefined;
  /** Sends the onboarding email; left out without the right to edit. */
  onSendEmail?: (() => Promise<OnboardingStatusItem>) | undefined;
  deleteWarning: string;
}) {
  const { message } = App.useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const isActive = u.status === 'ACTIVE';
  const login = `${titleCase(u.role)} login`;
  const changed = lastChangeOf(u);
  const changeLabel = changed === u.created_at ? 'Account created' : 'Account updated';
  const emailStatus = onboarding ? ONBOARDING_STATUS_LABEL[onboarding.status] : null;
  const canSend = Boolean(onSendEmail && onboarding?.canSend);
  const isRetry = onboarding?.status === 'FAILED';

  const send = async () => {
    if (!onSendEmail) return;
    try {
      const updated = await onSendEmail();
      if (updated.status === 'SENT') void message.success(`Onboarding email sent to ${u.username}`);
      else if (updated.status === 'FAILED') {
        void message.error(updated.failureReason ?? 'The onboarding email could not be delivered.');
      } else void message.info('The onboarding email is being sent');
    } catch (err) {
      void message.error(getErrorMessage(err, 'Failed to send the onboarding email'));
    }
  };
  const sendAction = canSend
    ? { label: isRetry ? 'Retry' : 'Send email', onClick: () => setConfirmSend(true) }
    : undefined;

  const attention: AttentionItem[] = [];
  if (!isActive) {
    attention.push({
      label: 'Account is inactive',
      action: onEdit ? { label: 'Activate', onClick: onEdit } : undefined,
    });
  }
  if (onboarding?.status === 'FAILED') {
    attention.push({ label: 'Onboarding email failed', action: sendAction });
  } else if (onboarding?.status === 'NOT_SENT') {
    attention.push({ label: 'Onboarding email not sent', action: sendAction });
  } else if (onboarding?.status === 'NO_EMAIL') {
    attention.push({ label: 'No email address for the onboarding email' });
  }

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="User account"
        name={u.username}
        status={{ label: isActive ? 'Active' : 'Inactive', active: isActive }}
        facts={[login, `Created ${formatDate(u.created_at)}`, `${changeLabel} ${timeAgo(changed)}`]}
        summary={{
          title: u.username,
          lines: [
            `${login} · ${isActive ? 'Active' : 'Inactive'}`,
            ...(emailStatus ? [`Onboarding email: ${emailStatus}`] : []),
          ],
        }}
        attention={attention}
        actions={
          <>
            {onEdit && (
              <button type="button" className="sd-btn is-primary" onClick={onEdit}>
                Edit user account
              </button>
            )}
            {sendAction && (
              <button type="button" className="sd-btn" onClick={sendAction.onClick}>
                {isRetry ? 'Retry onboarding email' : 'Send onboarding email'}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="sd-btn is-danger"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </button>
            )}
          </>
        }
        sections={[
          {
            id: 'overview',
            nav: 'Overview',
            title: 'Account details',
            icon: LayoutGrid,
            rows: [
              {
                label: 'Username',
                value: <CopyableCode code={u.username} label="username" />,
              },
              { label: 'Role', value: <RoleBadge role={u.role} /> },
              { label: 'Login', value: login },
              { label: 'Status', value: <StatusDot active={isActive} /> },
            ],
          },
          {
            id: 'onboarding',
            nav: 'Onboarding email',
            icon: Mail,
            rows: [
              {
                label: 'Status',
                value: <OnboardingEmailStatusCell item={onboarding} loaded={onboardingLoaded} />,
                sub: onboarding?.failureReason ?? onboarding?.detail,
              },
              {
                label: 'Sent to',
                value: onboarding?.recipientEmail,
                empty: 'No email address',
              },
              {
                label: 'Sent on',
                value:
                  onboarding?.sentAt && dayjs(onboarding.sentAt).format('DD MMM YYYY, hh:mm A'),
                empty: 'Not sent',
              },
              ...(onboarding && onboarding.attempts > 0
                ? [
                    {
                      label: 'Attempts',
                      value: String(onboarding.attempts),
                      sub: onboarding.lastAttemptAt && `Last ${timeAgo(onboarding.lastAttemptAt)}`,
                    },
                  ]
                : []),
            ],
          },
          {
            id: 'access',
            nav: 'Access',
            title: 'App access',
            icon: KeyRound,
            rows: [
              { label: 'Can sign in', value: isActive ? 'Yes' : 'No, the account is inactive' },
              { label: 'Signs in to', value: `The ${titleCase(u.role).toLowerCase()} app` },
            ],
          },
          {
            id: 'record',
            nav: 'Record',
            title: 'Status & changes',
            icon: History,
            rows: [
              { label: 'Created on', value: formatDate(u.created_at) },
              { label: 'Last activity', value: changeLabel, sub: timeAgo(changed) },
              { label: 'Account ID', value: <CopyableCode code={u.id} label="account ID" /> },
            ],
          },
        ]}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete user account?"
        message={
          <>
            <strong>{u.username}</strong> will be deleted.
          </>
        }
        warning={deleteWarning}
        onConfirm={async () => {
          try {
            await onDelete?.();
            void message.success('User account deleted');
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            void message.error(getErrorMessage(err, 'Failed to delete user account.'));
            setConfirmDelete(false);
          }
        }}
        onClose={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        open={confirmSend}
        title={isRetry ? 'Retry onboarding email?' : 'Send onboarding email?'}
        icon={<Mail size={18} />}
        confirmLabel={isRetry ? 'Retry' : 'Send'}
        message={
          isRetry
            ? `The last attempt to email ${u.username} failed. Send the welcome email again?`
            : `Send the welcome email to ${u.username}${
                onboarding?.recipientEmail ? ` (${onboarding.recipientEmail})` : ''
              }?`
        }
        onConfirm={async () => {
          setConfirmSend(false);
          await send();
        }}
        onClose={() => setConfirmSend(false)}
      />
    </>
  );
}
