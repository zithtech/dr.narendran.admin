import { message } from 'antd';
import {
  Bot,
  CheckCircle2,
  CircleUser,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  Sparkles,
  Stethoscope,
  User,
  XCircle,
} from 'lucide-react';
import React, { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { Drawer } from '../../../components/ui/Drawer';
import { FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Badge, cx } from '../../../components/ui/primitives';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { usePermission } from '../../../context/PermissionContext';
import { getErrorMessage } from '../../../utils/errors';
import { adminSupportApi, type TicketDetailsResponse } from '../api/adminSupportApi';
import { STATUS_LABELS } from '../lib/supportLabels';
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

/** One labelled value; a missing one shows a dash. */
function Detail({ label, children }: { label: string; children?: ReactNode }) {
  const empty = children == null || children === '' || children === false;
  return (
    <div className="ticket-detail">
      <dt>{label}</dt>
      <dd>{empty ? <span className="ui-muted">—</span> : children}</dd>
    </div>
  );
}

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
      const updated = await adminSupportApi.assignTicket(ticketId, agentId);
      message.success(agentId ? 'Ticket assigned to support agent' : 'Ticket unassigned');
      if (details) {
        setDetails({ ...details, ticket: { ...details.ticket, ...updated } });
      }
      onTicketUpdated();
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
      await adminSupportApi.replyToTicket(ticketId, replyText.trim(), replyStatusChange);
      message.success(
        isDoctor
          ? 'Reply dispatched to doctor with in-app notification'
          : 'Reply dispatched to patient with notification',
      );
      setReplyText('');
      setReplyStatusChange(undefined);
      showLatest.current = true;
      await fetchDetails();
      onTicketUpdated();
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
      await adminSupportApi.addInternalNote(ticketId, noteText.trim());
      message.success('Private staff note saved');
      setNoteText('');
      showLatest.current = true;
      await fetchDetails();
      onTicketUpdated();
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
      await adminSupportApi.updateTicket(ticketId, {
        status: 'RESOLVED',
        resolutionNotes: resolutionNotes.trim()
          ? resolutionNotes.trim()
          : 'Resolved by support agent',
      });
      message.success('Ticket marked as Resolved');
      setResolutionModalVisible(false);
      await fetchDetails();
      onTicketUpdated();
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to resolve ticket'));
    } finally {
      setChangingStatus(false);
    }
  };

  const handleCloseTicket = async () => {
    try {
      setChangingStatus(true);
      await adminSupportApi.updateTicket(ticketId, { status: 'CLOSED' });
      message.success('Ticket closed');
      await fetchDetails();
      onTicketUpdated();
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to close ticket'));
    } finally {
      setChangingStatus(false);
    }
  };

  const handleReopenTicket = async () => {
    try {
      setChangingStatus(true);
      await adminSupportApi.updateTicket(ticketId, { status: 'OPEN' });
      message.success('Ticket reopened');
      await fetchDetails();
      onTicketUpdated();
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to reopen ticket'));
    } finally {
      setChangingStatus(false);
    }
  };

  const messages = details?.messages ?? [];
  const aiMessages = details?.aiConversation?.messages ?? [];
  const phone = ticket && phoneOf(ticket);
  const email = ticket && emailOf(ticket);
  const agentOptions = [
    { value: '', label: 'Unassigned' },
    // An agent who is no longer active keeps their tickets but is not in the list.
    ...(ticket?.assigned_to && !agents.some((a) => a.id === ticket.assigned_to)
      ? [{ value: ticket.assigned_to, label: ticket.assigned_agent_name ?? 'Assigned' }]
      : []),
    ...agents.map((a) => ({ value: a.id, label: a.name })),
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

  const headerActions = ticket && canModify && (
    <>
      {ticket.status === 'RESOLVED' && (
        <button
          type="button"
          className="ui-btn ui-btn-neutral"
          disabled={changingStatus}
          onClick={() => {
            void handleCloseTicket();
          }}
        >
          <XCircle size={14} aria-hidden="true" /> Close ticket
        </button>
      )}
      {isDone ? (
        <button
          type="button"
          className="ui-btn ui-btn-soft"
          disabled={changingStatus}
          onClick={() => {
            void handleReopenTicket();
          }}
        >
          <RefreshCw size={14} aria-hidden="true" /> Reopen ticket
        </button>
      ) : (
        <button
          type="button"
          className="ui-btn ui-btn-primary"
          disabled={changingStatus}
          onClick={() => setResolutionModalVisible(true)}
        >
          <CheckCircle2 size={14} aria-hidden="true" /> Mark resolved
        </button>
      )}
    </>
  );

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
        className="ui-textarea"
        rows={2}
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

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        size="lg"
        className="ui-form-drawer ticket-drawer has-soft-hero"
        label={ticket ? (isDoctor ? 'Doctor ticket' : 'Patient ticket') : 'Support ticket'}
        headerActions={headerActions}
        loading={!details && !loadError}
        loadingText="Loading ticket…"
        error={details ? null : loadError}
        onRetry={() => {
          setLoadError(null);
          void fetchDetails();
        }}
        footer={composerForm}
        hero={
          ticket && (
            <>
              <span className="ui-form-drawer-icon" aria-hidden="true">
                {isDoctor ? <Stethoscope size={19} /> : <User size={19} />}
              </span>
              <div className="min-w-0 flex-1">
                <h2>{ticket.subject}</h2>
                <div className="ui-drawer-hero-sub">
                  Raised by {requesterOf(ticket)} · {dateTime(ticket.created_at)}
                </div>
                <div className="ui-drawer-tags">
                  <Badge mono>{ticketNumberOf(ticket)}</Badge>
                  <TicketStatusPill ticket={ticket} />
                  <PriorityBadge ticket={ticket} />
                  <Badge>{categoryOf(ticket)}</Badge>
                </div>
              </div>
            </>
          )
        }
      >
        {ticket && (
          <>
            <FormDrawerSection
              icon={<CircleUser size={13} />}
              title={isDoctor ? 'Doctor and assignment' : 'Patient and assignment'}
            >
              <dl className="ticket-details">
                <Detail label={isDoctor ? 'Doctor' : 'Patient'}>{requesterOf(ticket)}</Detail>
                <Detail label="Phone">
                  {phone && (
                    <a href={`tel:${phone}`}>
                      <Phone size={12} aria-hidden="true" />
                      <span>{phone}</span>
                    </a>
                  )}
                </Detail>
                <Detail label="Email">
                  {email && (
                    <a href={`mailto:${email}`} title={email}>
                      <Mail size={12} aria-hidden="true" />
                      <span>{email}</span>
                    </a>
                  )}
                </Detail>
                {isDoctor && (
                  <>
                    <Detail label="Specialization">{ticket.doctor_specialization}</Detail>
                    <Detail label="Qualification">{ticket.doctor_qualification}</Detail>
                    <Detail label="Hospital / branch">
                      {[ticket.doctor_hospital_name, ticket.doctor_branch_name]
                        .filter(Boolean)
                        .join(' · ')}
                    </Detail>
                  </>
                )}
                <Detail label="Assigned agent">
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
                </Detail>
                <Detail label="Last updated">{dateTime(ticket.updated_at)}</Detail>
                <Detail label="Resolved on">
                  {ticket.resolved_at && dateTime(ticket.resolved_at)}
                </Detail>
              </dl>
            </FormDrawerSection>

            <section className="ui-form-card ticket-ai">
              <div className="ui-form-card-head">
                <span className="ui-form-card-badge" aria-hidden="true">
                  <Sparkles size={13} />
                </span>
                <h3>AI summary</h3>
                <div className="ui-form-card-extra">
                  <button
                    type="button"
                    className="ui-btn"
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
                </div>
              </div>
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
            </section>

            {aiMessages.length > 0 && (
              <FormDrawerSection icon={<Bot size={13} />} title="AI chat before this ticket">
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
              </FormDrawerSection>
            )}

            <FormDrawerSection icon={<MessageSquare size={13} />} title="Conversation and history">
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
            </FormDrawerSection>
          </>
        )}
      </Drawer>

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
