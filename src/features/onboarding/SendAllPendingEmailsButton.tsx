import { App, Modal, Progress } from 'antd';
import axios from 'axios';
import { Loader2, MailPlus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { headerButtonClass } from '../../components/ui/PageHeader';
import { usePermission } from '../../context/PermissionContext';
import { getErrorMessage } from '../../utils/errors';
import {
  type BulkCategory,
  type BulkSendPreview,
  type BulkSendSummary,
  getBulkSendStatus,
  previewBulkSend,
  startBulkSend,
} from './onboardingEmailApi';

const POLL_MS = 2_000;

const CATEGORY_LABEL: Record<BulkCategory, string> = {
  patients: 'Patients',
  doctors: 'Doctors',
  user_accounts: 'Other user accounts',
};

function runningSummaryFrom(err: unknown): BulkSendSummary | null {
  if (axios.isAxiosError<{ summary?: BulkSendSummary }>(err) && err.response?.status === 409) {
    return err.response.data?.summary ?? null;
  }
  return null;
}

function PreviewBreakdown({ preview }: { preview: BulkSendPreview }) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        Send the welcome email to <strong>{preview.eligible}</strong>{' '}
        {preview.eligible === 1 ? 'person who has' : 'people who have'} not received it yet (not sent, failed, or
        stuck pending).
      </p>
      <ul className="list-disc pl-5 text-slate-600">
        {preview.categories.map((c) => (
          <li key={c}>
            {CATEGORY_LABEL[c]}: {preview.byCategory[c]}
          </li>
        ))}
      </ul>
      <p className="text-slate-500 text-xs">
        Anyone already sent is left out. People without a valid email address are skipped and counted in the summary.
        Emails go out in small batches in the background.
      </p>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string | undefined }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone ?? 'text-slate-900'}`}>{value}</div>
    </div>
  );
}

function SummaryBody({ summary }: { summary: BulkSendSummary }) {
  const done = summary.total - summary.remaining;
  const percent = summary.total > 0 ? Math.round((done / summary.total) * 100) : 100;
  return (
    <div className="space-y-3" data-testid="bulk-send-summary">
      <Progress
        percent={percent}
        status={summary.state === 'running' ? 'active' : summary.failed > 0 ? 'exception' : 'success'}
        format={() => `${done}/${summary.total}`}
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Stat label="Total eligible" value={summary.total} />
        <Stat label="Successfully sent" value={summary.sent} tone="text-emerald-700" />
        <Stat label="Failed" value={summary.failed} tone={summary.failed > 0 ? 'text-red-600' : undefined} />
        <Stat label="Skipped" value={summary.skipped} />
        <Stat label="Remaining" value={summary.remaining} />
      </div>
      {summary.skippedNoEmail > 0 && (
        <p className="text-xs text-slate-500">
          {summary.skippedNoEmail} skipped: no valid registered email address.
        </p>
      )}
      {summary.failed > 0 && summary.state === 'completed' && (
        <p className="text-xs text-slate-500">Failed emails can be retried from each table’s Send Email column.</p>
      )}
      {summary.state === 'running' && (
        <p className="text-xs text-slate-500">You can close this window; sending continues in the background.</p>
      )}
    </div>
  );
}

/**
 * "Send All Pending Emails": emails everyone in the tables this administrator
 * may update who has not been sent the onboarding email yet.
 */
export function SendAllPendingEmailsButton({
  onFinished,
  labelClassName = 'hidden sm:inline',
}: {
  onFinished?: () => void;
  /** When the text label shows; below that the button is icon-only with a tooltip. */
  labelClassName?: string;
}) {
  const { message, modal } = App.useApp();
  const { canUpdate } = usePermission();
  const [checking, setChecking] = useState(false);
  const [summary, setSummary] = useState<BulkSendSummary | null>(null);
  const [open, setOpen] = useState(false);

  const running = summary?.state === 'running';

  // Follow a running job until it completes.
  useEffect(() => {
    if (!open || !running) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      getBulkSendStatus().then(
        (next) => {
          if (cancelled) return;
          setSummary(next);
          if (next.state !== 'running') onFinished?.();
        },
        () => {
          // Keep the last known progress; the next tick tries again.
          if (!cancelled) setSummary((prev) => (prev ? { ...prev } : prev));
        },
      );
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, running, summary, onFinished]);

  if (!canUpdate('PATIENTS') && !canUpdate('DOCTORS') && !canUpdate('USERS')) return null;

  const showProgress = (next: BulkSendSummary) => {
    setSummary(next);
    setOpen(true);
  };

  const start = async () => {
    try {
      showProgress(await startBulkSend());
    } catch (err) {
      const current = runningSummaryFrom(err);
      if (current) {
        void message.info('Onboarding emails are already being sent. Showing progress.');
        showProgress(current);
        return;
      }
      void message.error(getErrorMessage(err, 'Failed to start sending onboarding emails'));
    }
  };

  const handleClick = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const preview = await previewBulkSend();
      if (preview.running) {
        showProgress(await getBulkSendStatus());
        return;
      }
      if (preview.eligible === 0) {
        void message.info('There are no pending onboarding emails to send.');
        return;
      }
      modal.confirm({
        title: 'Send all pending onboarding emails?',
        content: <PreviewBreakdown preview={preview} />,
        okText: `Send ${preview.eligible} email${preview.eligible === 1 ? '' : 's'}`,
        cancelText: 'Cancel',
        width: 480,
        onOk: () => start(),
      });
    } catch (err) {
      void message.error(getErrorMessage(err, 'Failed to check pending onboarding emails'));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={headerButtonClass.secondary}
        onClick={() => {
          void handleClick();
        }}
        disabled={checking}
        aria-busy={checking || running || undefined}
        title="Send the onboarding email to everyone who has not received it"
        aria-label="Send All Pending Emails"
      >
        {checking || running ? (
          <Loader2 size={13} className="animate-spin text-slate-500" aria-hidden="true" />
        ) : (
          <MailPlus size={13} className="text-slate-500" aria-hidden="true" />
        )}
        <span className={labelClassName}>Send All Pending Emails</span>
      </button>
      <Modal
        open={open}
        title={running ? 'Sending onboarding emails…' : 'Onboarding emails: summary'}
        onCancel={() => setOpen(false)}
        onOk={() => setOpen(false)}
        okText="Close"
        cancelButtonProps={{ style: { display: 'none' } }}
        destroyOnHidden
      >
        {summary && <SummaryBody summary={summary} />}
      </Modal>
    </>
  );
}
