import { message } from 'antd';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  History,
  Loader2,
  Lock,
  MessageSquare,
  MessagesSquare,
  Phone,
  RefreshCw,
  Send,
  Stethoscope,
  Ticket,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { CopyableCode } from '../../../components/ui/CopyableCode';
import { Modal } from '../../../components/ui/Modal';
import { cx } from '../../../components/ui/primitives';
import { emailRow, phoneRow } from '../../../components/ui/ProfileDrawer';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import {
  type AttentionItem,
  SectionDrawer,
  type SectionDrawerSection,
} from '../../../components/ui/SectionDrawer';
import { usePermission } from '../../../context/PermissionContext';
import { getErrorMessage } from '../../../utils/errors';
import {
  adminSupportApi,
  type TicketDetailsResponse,
  type TicketQueueAnswer,
  type TicketQueueView,
} from '../api/adminSupportApi';
import { agentLabel } from '../lib/agentLabel';
import { labelOf, STATUS_LABELS } from '../lib/supportLabels';
import type { AdminAgent, SupportTicketMessage, TicketStatus } from '../types/support';
import {
  categoryOf,
  emailOf,
  isDoctorTicket,
  phoneOf,
  PriorityBadge,
  requesterOf,
  ticketNumberOf,
  TicketStatusPill,
} from './SupportListParts';

interface FormattedAiSummary {
  problemSummary?: string;
  troubleshootingAttempted?: string;
  suggestedNextSteps?: string;
  summary?: string;
}

interface SupportTicketDrawerProps {
  ticketId: string | null;
  visible: boolean;
  onClose: () => void;
  onTicketUpdated: () => void;
  agents?: AdminAgent[];
  /**
   * The queue's view to send with a change, and how the queue shows the answer's page and
   * figures (false: it could not, and `onTicketUpdated` reloads them).
   */
  withQueue?: (() => QueueLink | null) | undefined;
}

/** See SupportTicketDrawerProps.withQueue. */
export interface QueueLink {
  view: TicketQueueView;
  show: (queue: TicketQueueAnswer | undefined) => boolean;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const shortDateTime = (value: string) =>
  new Date(value).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function TimelineMessage({
  message: m,
  requester,
  isDoctor,
}: {
  message: SupportTicketMessage;
  requester: string;
  isDoctor: boolean;
}) {
  const time = <time dateTime={m.created_at}>{shortDateTime(m.created_at)}</time>;
  if (m.message_type === 'INTERNAL_NOTE') {
    return (
      <li className="ticket-note">
        <div className="ticket-message-head">
          <span>
            <Lock size={12} aria-hidden="true" />
            Internal note · {m.sender_name ?? 'Admin Staff'}
          </span>
          {time}
        </div>
        <p>{m.message}</p>
        <small>Hidden from the {isDoctor ? 'doctor' : 'patient'}</small>
      </li>
    );
  }
  if (m.sender_type === 'SYSTEM') {
    return (
      <li className="ticket-event">
        {m.message} · {time}
      </li>
    );
  }
  const fromRequester = m.sender_type === 'PATIENT' || m.sender_type === 'DOCTOR';
  return (
    <li className={cx('ticket-message', !fromRequester && 'is-staff')}>
      <div className="ticket-message-head">
        <span>{m.sender_name ?? (fromRequester ? requester : 'Support Staff')}</span>
        {time}
      </div>
      <p>{m.message}</p>
    </li>
  );
}

/** Mounted afresh for each ticket, so nothing typed or loaded for one shows under another. */
export const SupportTicketDrawer: React.FC<SupportTicketDrawerProps> = ({
  ticketId,
  visible,
  ...rest
}) => (visible && ticketId ? <TicketDrawer key={ticketId} ticketId={ticketId} {...rest} /> : null);

function TicketDrawer({
  ticketId,
  onClose,
  onTicketUpdated,
  agents = [],
  withQueue,
}: Omit<SupportTicketDrawerProps, 'ticketId' | 'visible'> & { ticketId: string }) {
  const { canUpdate } = usePermission();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [details, setDetails] = useState<TicketDetailsResponse | null>(null);
  const [composer, setComposer] = useState<'reply' | 'note'>('reply');
  const [replyText, setReplyText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [submittingNote, setSubmittingNote] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [aiSummary, setAiSummary] = useState<FormattedAiSummary | null>(null);
  const [replyStatusChange, setReplyStatusChange] = useState<TicketStatus | undefined>(undefined);
  const [resolutionModalVisible, setResolutionModalVisible] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const timeline = useRef<HTMLUListElement>(null);
  const composerBox = useRef<HTMLTextAreaElement>(null);
  /** Set after sending, so the new message is scrolled to once it is on screen. */
  const showLatest = useRef(false);

  const fetchDetails = useCallback(async () => {
    try {
      const data = await adminSupportApi.getTicketDetails(ticketId);
      setDetails(data);
      setResolutionNotes(data.ticket.resolution_notes ?? '');
    } catch (err: unknown) {
      const text = getErrorMessage(err, 'Failed to load ticket details');
      setLoadError(text);
      message.error(text);
    }
  }, [ticketId]);

  /**
   * After a change: the ticket and the queue from its answer (sent with `link`'s view), so
   * neither loads again; whatever the answer lacks is loaded as before.
   */
  const showChange = async (
    answer: { queue?: TicketQueueAnswer | undefined } | null | undefined,
    link: QueueLink | null,
    loadDetails = true,
  ) => {
    const fresh = answer?.queue?.details;
    if (fresh) {
      setDetails(fresh);
      setResolutionNotes(fresh.ticket.resolution_notes ?? '');
    } else if (loadDetails) {
      await fetchDetails();
    }
    if (!link?.show(answer?.queue)) onTicketUpdated();
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchDetails();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchDetails]);

  useEffect(() => {
    if (!showLatest.current) return;
    showLatest.current = false;
    timeline.current?.lastElementChild?.scrollIntoView?.({ block: 'nearest' });
  }, [details]);

  const ticket = details?.ticket;
  const isDoctor = ticket ? isDoctorTicket(ticket) : false;
  const canModify = isDoctor
    ? canUpdate('DOCTOR_SUPPORT', ['SUPPORT'])
    : canUpdate('PATIENT_SUPPORT', ['SUPPORT']);
  const audience = isDoctor ? 'doctor' : 'patient';
  const isDone = ticket?.status === 'RESOLVED' || ticket?.status === 'CLOSED';

  const handleAssignChange = async (agentId: string | null) => {
    try {
      const link = withQueue?.() ?? null;
      const { queue, ...updated } = await adminSupportApi.assignTicket(ticketId, agentId, link?.view);
      message.success(agentId ? 'Ticket assigned to support agent' : 'Ticket unassigned');
      if (details && !queue?.details) {
        setDetails({ ...details, ticket: { ...details.ticket, ...updated } });
      }
      await showChange({ queue }, link, false);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to assign ticket'));
    }
  };

  const handleSendReply = async () => {
    if (!replyText.trim()) {
      message.warning('Please enter a reply message');
      return;
    }
    try {
      setSubmittingReply(true);
      const link = withQueue?.() ?? null;
      const answer = await adminSupportApi.replyToTicket(
        ticketId,
        replyText.trim(),
        replyStatusChange,
        link?.view,
      );
      message.success(
        isDoctor
          ? 'Reply dispatched to doctor with in-app notification'
          : 'Reply dispatched to patient with notification',
      );
      setReplyText('');
      setReplyStatusChange(undefined);
      showLatest.current = true;
      await showChange(answer, link);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to send reply'));
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleAddInternalNote = async () => {
    if (!noteText.trim()) {
      message.warning('Please enter note content');
      return;
    }
    try {
      setSubmittingNote(true);
      const link = withQueue?.() ?? null;
      const answer = await adminSupportApi.addInternalNote(ticketId, noteText.trim(), link?.view);
      message.success('Private staff note saved');
      setNoteText('');
      showLatest.current = true;
      await showChange(answer, link);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to save internal note'));
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleGenerateSummary = async () => {
    try {
      setGeneratingSummary(true);
      const res = await adminSupportApi.generateAiSummary(ticketId);
      setAiSummary(res);
      message.success('AI incident summary generated');
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to generate AI summary'));
    } finally {
      setGeneratingSummary(false);
    }
  };

  const handleMarkResolved = async () => {
    try {
      setChangingStatus(true);
      const link = withQueue?.() ?? null;
      const answer = await adminSupportApi.updateTicket(
        ticketId,
        {
          status: 'RESOLVED',
          resolutionNotes: resolutionNotes.trim()
            ? resolutionNotes.trim()
            : 'Resolved by support agent',
        },
        link?.view,
      );
      message.success('Ticket marked as Resolved');
      setResolutionModalVisible(false);
      await showChange(answer, link);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to resolve ticket'));
    } finally {
      setChangingStatus(false);
    }
  };

  const handleCloseTicket = async () => {
    try {
      setChangingStatus(true);
      const link = withQueue?.() ?? null;
      const answer = await adminSupportApi.updateTicket(ticketId, { status: 'CLOSED' }, link?.view);
      message.success('Ticket closed');
      await showChange(answer, link);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to close ticket'));
    } finally {
      setChangingStatus(false);
    }
  };

  const handleReopenTicket = async () => {
    try {
      setChangingStatus(true);
      const link = withQueue?.() ?? null;
      const answer = await adminSupportApi.updateTicket(ticketId, { status: 'OPEN' }, link?.view);
      message.success('Ticket reopened');
      await showChange(answer, link);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to reopen ticket'));
    } finally {
      setChangingStatus(false);
    }
  };

  const messages = details?.messages ?? [];
  const aiMessages = details?.aiConversation?.messages ?? [];
  const agentOptions = [
    { value: '', label: 'Unassigned' },
    // An agent who is no longer active keeps their tickets but is not in the list.
    ...(ticket?.assigned_to && !agents.some((a) => a.id === ticket.assigned_to)
      ? [{ value: ticket.assigned_to, label: ticket.assigned_agent_name ?? 'Assigned' }]
      : []),
    ...agents.map((a) => ({ value: a.id, label: agentLabel(a, agents) })),
  ];
  const nextStatuses: TicketStatus[] = [
    isDoctor ? 'WAITING_FOR_DOCTOR' : 'WAITING_FOR_PATIENT',
    'IN_PROGRESS',
    'RESOLVED',
  ];
  const summaryParts = aiSummary
    ? [
        ['Problem', aiSummary.problemSummary ?? aiSummary.summary],
        ['Already tried', aiSummary.troubleshootingAttempted],
        ['Suggested next steps', aiSummary.suggestedNextSteps],
      ].filter(([, text]) => text)
    : [];

  const writeReply = () => {
    setComposer('reply');
    composerBox.current?.scrollIntoView?.({ block: 'center' });
    composerBox.current?.focus({ preventScroll: true });
  };
  const actions =
    ticket && canModify ? (
      <>
        <button type="button" className="sd-btn is-primary" onClick={writeReply}>
          <MessageSquare size={15} aria-hidden="true" /> Write a reply
        </button>
        {isDone ? (
          <button
            type="button"
            className="sd-btn"
            disabled={changingStatus}
            onClick={() => {
              void handleReopenTicket();
            }}
          >
            <RefreshCw size={15} aria-hidden="true" /> Reopen ticket
          </button>
        ) : (
          <button
            type="button"
            className="sd-btn"
            disabled={changingStatus}
            onClick={() => setResolutionModalVisible(true)}
          >
            <CheckCircle2 size={15} aria-hidden="true" /> Mark resolved
          </button>
        )}
        {ticket.status === 'RESOLVED' && (
          <button
            type="button"
            className="sd-btn is-danger"
            disabled={changingStatus}
            onClick={() => {
              void handleCloseTicket();
            }}
          >
            <XCircle size={15} aria-hidden="true" /> Close ticket
          </button>
        )}
      </>
    ) : undefined;

  const isReply = composer === 'reply';
  const sending = isReply ? submittingReply : submittingNote;
  const composerForm = ticket && canModify && (
    <form
      className={cx('ticket-composer', !isReply && 'is-note')}
      onSubmit={(e) => {
        e.preventDefault();
        void (isReply ? handleSendReply() : handleAddInternalNote());
      }}
    >
      <div className="ticket-composer-head">
        <div className="ui-segment" role="radiogroup" aria-label="Message type">
          <button
            type="button"
            role="radio"
            aria-checked={isReply}
            className={isReply ? 'is-on' : ''}
            onClick={() => setComposer('reply')}
          >
            <MessageSquare size={13} aria-hidden="true" /> Reply to {audience}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!isReply}
            className={isReply ? '' : 'is-on'}
            onClick={() => setComposer('note')}
          >
            <Lock size={13} aria-hidden="true" /> Internal note
          </button>
        </div>
        <span className="ui-form-foot-note">
          {isReply
            ? `The ${audience} gets an in-app notification.`
            : `Staff only. The ${audience} never sees it.`}
        </span>
      </div>
      <textarea
        ref={composerBox}
        className="ui-textarea"
        rows={3}
        aria-label={isReply ? `Reply to ${audience}` : 'Internal note'}
        placeholder={
          isReply
            ? `Write a clear, professional reply to the ${audience}…`
            : 'Record staff observations, instructions, follow-up actions…'
        }
        value={isReply ? replyText : noteText}
        onChange={(e) => (isReply ? setReplyText : setNoteText)(e.target.value)}
      />
      <div className="ticket-composer-foot">
        {isReply && (
          <div className="ticket-next-status">
            <span aria-hidden="true">Then set status</span>
            <SearchableSelect
              aria-label="Status after the reply"
              size="sm"
              searchable={false}
              value={replyStatusChange ?? ''}
              onChange={(v) => setReplyStatusChange((v || undefined) as TicketStatus | undefined)}
              options={[
                { value: '', label: 'Leave unchanged' },
                ...nextStatuses.map((s) => ({ value: s, label: STATUS_LABELS[s] })),
              ]}
              isSet={false}
            />
          </div>
        )}
        <div className="ui-form-foot-actions">
          <button type="submit" className="ui-btn ui-btn-primary" disabled={sending}>
            {sending ? (
              <Loader2 size={14} className="is-spinning" aria-hidden="true" />
            ) : isReply ? (
              <Send size={14} aria-hidden="true" />
            ) : (
              <Lock size={14} aria-hidden="true" />
            )}
            {isReply ? 'Send reply' : 'Save note'}
          </button>
        </div>
      </div>
    </form>
  );

  /** The last message from the requester or staff, notes and events left out. */
  const lastSpoken = [...messages]
    .reverse()
    .find((m) => m.message_type !== 'INTERNAL_NOTE' && m.sender_type !== 'SYSTEM');
  const attention: AttentionItem[] = [];
  if (ticket && !isDone) {
    if (lastSpoken && (lastSpoken.sender_type === 'PATIENT' || lastSpoken.sender_type === 'DOCTOR'))
      attention.push({
        label: `The ${audience} is waiting for a reply`,
        action: canModify ? { label: 'Write a reply', section: 'conversation' } : undefined,
      });
    if (!ticket.assigned_to)
      attention.push({
        label: 'No agent assigned',
        action: canModify ? { label: 'Assign', section: 'overview' } : undefined,
      });
  }
  if (ticket && !phoneOf(ticket)?.trim() && !emailOf(ticket)?.trim())
    attention.push({ label: `No phone or email for the ${audience}` });

  const sections: SectionDrawerSection[] = ticket
    ? [
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Ticket',
          icon: Ticket,
          rows: [
            { label: 'Subject', value: ticket.subject },
            { label: 'Status', value: <TicketStatusPill ticket={ticket} /> },
            { label: 'Priority', value: <PriorityBadge ticket={ticket} /> },
            { label: 'Category', value: categoryOf(ticket) },
            {
              label: 'Assigned agent',
              value: (
                <SearchableSelect
                  aria-label="Assigned agent"
                  size="sm"
                  disabled={!canModify}
                  value={ticket.assigned_to ?? ''}
                  onChange={(v) => {
                    void handleAssignChange(v || null);
                  }}
                  options={agentOptions}
                  isSet={false}
                />
              ),
            },
          ],
        },
        {
          id: 'contact',
          nav: 'Reach out',
          title: 'Reach out',
          icon: Phone,
          rows: [phoneRow(phoneOf(ticket)), emailRow(emailOf(ticket))],
        },
        ...(isDoctor
          ? [
              {
                id: 'doctor',
                nav: 'Doctor',
                title: 'Doctor',
                icon: Stethoscope,
                rows: [
                  { label: 'Specialization', value: ticket.doctor_specialization },
                  { label: 'Qualification', value: ticket.doctor_qualification },
                  {
                    label: 'Hospital & branch',
                    value: ticket.doctor_hospital_name ?? ticket.doctor_branch_name,
                    sub: ticket.doctor_hospital_name && ticket.doctor_branch_name,
                  },
                ],
              },
            ]
          : []),
        {
          id: 'ai',
          nav: 'AI summary',
          title: 'AI summary',
          icon: Bot,
          extra: (
            <button
              type="button"
              className="ui-btn ticket-ai-btn"
              disabled={generatingSummary}
              onClick={() => {
                void handleGenerateSummary();
              }}
            >
              {generatingSummary ? (
                <Loader2 size={13} className="is-spinning" aria-hidden="true" />
              ) : (
                <Bot size={13} aria-hidden="true" />
              )}
              {aiSummary ? 'Regenerate' : 'Generate summary'}
            </button>
          ),
          children: (
            <div className="ticket-ai">
              {summaryParts.length > 0 ? (
                summaryParts.map(([title, text]) => (
                  <div key={title}>
                    <strong>{title}</strong>
                    <p>{text}</p>
                  </div>
                ))
              ) : (
                <p>
                  A short briefing written by Gemini from the {audience}’s details and messages.
                </p>
              )}
            </div>
          ),
        },
        ...(aiMessages.length > 0
          ? [
              {
                id: 'ai-chat',
                nav: 'AI chat',
                title: 'AI chat before this ticket',
                icon: MessagesSquare,
                count: aiMessages.length,
                children: (
                  <ul className="ticket-timeline is-short">
                    {aiMessages.map((m) => (
                      <li
                        key={m.id}
                        className={cx('ticket-message', m.sender_type !== 'PATIENT' && 'is-ai')}
                      >
                        <div className="ticket-message-head">
                          <span>{m.sender_type === 'PATIENT' ? 'Patient' : 'AI Assistant'}</span>
                        </div>
                        <p>{m.message}</p>
                      </li>
                    ))}
                  </ul>
                ),
              },
            ]
          : []),
        {
          id: 'conversation',
          nav: 'Conversation',
          title: 'Conversation and history',
          icon: MessageSquare,
          count: messages.length,
          children: (
            <>
              {messages.length === 0 ? (
                <p className="ticket-empty">No messages yet.</p>
              ) : (
                <ul className="ticket-timeline" ref={timeline}>
                  {messages.map((m) => (
                    <TimelineMessage
                      key={m.id}
                      message={m}
                      requester={requesterOf(ticket)}
                      isDoctor={isDoctor}
                    />
                  ))}
                </ul>
              )}
              {composerForm && <div className="mt-4">{composerForm}</div>}
            </>
          ),
        },
        {
          id: 'record',
          nav: 'Record',
          title: 'Dates & resolution',
          icon: History,
          rows: [
            { label: 'Raised on', value: dateTime(ticket.created_at) },
            { label: 'Last updated', value: dateTime(ticket.updated_at) },
            ...(ticket.resolved_at
              ? [{ label: 'Resolved on', value: dateTime(ticket.resolved_at) }]
              : []),
            ...(ticket.resolution_notes
              ? [{ label: 'Resolution notes', value: ticket.resolution_notes }]
              : []),
          ],
        },
      ]
    : [];

  return (
    <>
      {ticket ? (
        <SectionDrawer
          onClose={onClose}
          label={isDoctor ? 'Doctor ticket' : 'Patient ticket'}
          name={requesterOf(ticket)}
          status={{ label: labelOf(STATUS_LABELS, ticket.status), active: !isDone }}
          facts={[
            <CopyableCode key="number" code={ticketNumberOf(ticket)} label="ticket number" />,
            categoryOf(ticket),
            `Raised ${dateTime(ticket.created_at)}`,
          ]}
          actions={actions}
          summary={{
            title: requesterOf(ticket),
            lines: [
              `${ticketNumberOf(ticket)} · ${labelOf(STATUS_LABELS, ticket.status)}`,
              categoryOf(ticket),
            ],
          }}
          attention={attention}
          sections={sections}
        />
      ) : (
        <SectionDrawer
          onClose={onClose}
          label="Support ticket"
          name="Support ticket"
          sections={[
            {
              id: 'ticket',
              nav: 'Ticket',
              icon: Ticket,
              children: loadError ? (
                <div className="flex flex-col items-start gap-2 text-rose-800" role="alert">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <AlertCircle size={16} aria-hidden="true" /> {loadError}
                  </span>
                  <button
                    type="button"
                    className="sd-btn is-primary"
                    onClick={() => {
                      setLoadError(null);
                      void fetchDetails();
                    }}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <p className="m-0 inline-flex items-center gap-2">
                  <Loader2 size={15} className="is-spinning" aria-hidden="true" /> Loading ticket…
                </p>
              ),
            },
          ]}
        />
      )}

      <Modal
        open={resolutionModalVisible}
        onClose={() => setResolutionModalVisible(false)}
        className="ui-theme-teal ticket-resolve"
        title={`Resolve ${ticket ? ticketNumberOf(ticket) : 'ticket'}`}
        description={`The ${audience} is notified in the app that the ticket is resolved.`}
      >
        <form
          className="ui-modal-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleMarkResolved();
          }}
        >
          <div className="ui-modal-body">
            <label className="ui-field">
              <span className="ui-field-label">Resolution notes</span>
              <textarea
                className="ui-textarea"
                rows={3}
                placeholder="e.g. Appointment moved to Friday; patient informed"
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
              />
            </label>
          </div>
          <div className="ui-modal-foot">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={() => setResolutionModalVisible(false)}
            >
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={changingStatus}>
              {changingStatus ? 'Resolving…' : 'Resolve ticket'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
