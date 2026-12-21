import { App } from 'antd';
import {
  CalendarDays,
  CheckCircle2,
  Inbox,
  LifeBuoy,
  Loader2,
  Lock,
  MessageSquare,
  MessageSquareReply,
  RotateCcw,
  Send,
  Tag,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';

import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../components/ui/FormDrawerParts';
import { Modal } from '../../components/ui/Modal';
import { ProfileDrawer, ProfileSection } from '../../components/ui/ProfileDrawer';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import {
  type NewPatientTicket,
  patientSupportApi,
} from '../../features/support/api/patientSupportApi';
import {
  categoryOf,
  PriorityBadge,
  ticketNumberOf,
  TicketStatusPill,
} from '../../features/support/components/SupportListParts';
import {
  labelOf,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TICKET_CATEGORY_LABELS,
} from '../../features/support/lib/supportLabels';
import type {
  SupportTicket,
  SupportTicketMessage,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '../../features/support/types/support';
import { usePortalList } from '../../hooks/usePortalList';
import { filled, formatExportDate, monthKey, timeAgo } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';

/** How often an open, visible page checks for replies from the support team. */
const REFRESH_MS = 60_000;

/** Stable, as usePortalList needs: only the signed-in patient's own tickets. */
const loadTickets = () => patientSupportApi.getTickets();

/** What a patient can ask about; the staff-only topics (payouts, schedules) are left out. */
const PATIENT_CATEGORIES: TicketCategory[] = [
  'APPOINTMENTS',
  'PRESCRIPTIONS',
  'LAB_REPORTS',
  'MEDICINE_ORDERS',
  'PAYMENTS',
  'TECHNICAL_HELP',
  'GENERAL_INQUIRY',
];
const PRIORITIES: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

/** The tabs: tickets still being worked on, waiting on the patient, and finished ones. */
type Tab = 'all' | 'open' | 'waiting' | 'resolved' | 'closed';
const TAB_OF: Record<TicketStatus, Exclude<Tab, 'all'>> = {
  OPEN: 'open',
  IN_PROGRESS: 'open',
  WAITING_FOR_DOCTOR: 'open',
  WAITING_FOR_PATIENT: 'waiting',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
};

/** Said from the patient's side: the team waits on them, not on "the patient". */
const statusText = (t: SupportTicket) =>
  t.status === 'WAITING_FOR_PATIENT' ? 'Awaiting your reply' : labelOf(STATUS_LABELS, t.status);

const lastMessageOf = (t: SupportTicket) => filled(t.latest_message) ?? filled(t.last_message);
const changedAt = (t: SupportTicket) =>
  [t.latest_message_at, t.last_message_at, t.updated_at].find(Boolean) ?? t.created_at;

const FACETS: Facet<SupportTicket>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (t) => t.status,
    optionLabel: (v) =>
      v === 'WAITING_FOR_PATIENT' ? 'Awaiting your reply' : labelOf(STATUS_LABELS, v),
    order: Object.keys(STATUS_LABELS),
  },
  {
    id: 'category',
    label: 'Topic',
    allLabel: 'All topics',
    quick: true,
    value: (t) => t.category,
    optionLabel: (v) => labelOf(TICKET_CATEGORY_LABELS, v),
    order: Object.keys(TICKET_CATEGORY_LABELS),
  },
  {
    id: 'priority',
    label: 'Priority',
    allLabel: 'All priorities',
    value: (t) => t.priority,
    optionLabel: (v) => labelOf(PRIORITY_LABELS, v),
    order: Object.keys(PRIORITY_LABELS),
  },
];

const COLUMNS: Column<SupportTicket>[] = [
  {
    id: 'ticket',
    header: 'Ticket',
    hideable: false,
    sort: (t) => new Date(t.created_at).getTime(),
    exportAs: [
      { header: 'Ticket number', value: (t) => `#${ticketNumberOf(t)}` },
      { header: 'Subject', value: (t) => t.subject },
    ],
    cell: (t) => (
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-mono text-sm font-semibold text-blue-700">#{ticketNumberOf(t)}</span>
        <span className="truncate text-xs font-medium text-slate-700">{t.subject}</span>
      </div>
    ),
  },
  {
    id: 'topic',
    header: 'Topic',
    sort: categoryOf,
    exportValue: categoryOf,
    cell: (t) => <span className="text-xs text-slate-600">{categoryOf(t)}</span>,
  },
  {
    id: 'latest',
    header: 'Latest message',
    hideBelow: 'lg',
    exportValue: (t) => lastMessageOf(t) ?? '',
    cell: (t) => (
      <span className="line-clamp-2 max-w-[22rem] text-xs text-slate-500">
        {lastMessageOf(t) ?? '—'}
      </span>
    ),
  },
  {
    id: 'priority',
    header: 'Priority',
    sort: (t) => PRIORITIES.indexOf(t.priority),
    exportValue: (t) => labelOf(PRIORITY_LABELS, t.priority),
    cell: (t) => <PriorityBadge ticket={t} />,
  },
  {
    id: 'status',
    header: 'Status',
    sort: statusText,
    exportValue: statusText,
    cell: (t) => <TicketStatusPill ticket={t} />,
  },
  {
    id: 'updated',
    header: 'Last update',
    sort: (t) => new Date(changedAt(t)).getTime(),
    exportValue: (t) => formatExportDate(changedAt(t), true),
    cell: (t) => (
      <span className="text-xs text-slate-500" title={formatExportDate(changedAt(t), true)}>
        {timeAgo(changedAt(t))}
      </span>
    ),
  },
];

export default function PatientSupportPage() {
  const resource = usePortalList(loadTickets, 'your support tickets', REFRESH_MS);
  const [tab, setTab] = useState<Tab>('all');
  const [creating, setCreating] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const tickets = resource.items;
  const loaded = resource.syncedAt !== null;
  const countOf = useCallback(
    (t: Exclude<Tab, 'all'>) => tickets.filter((x) => TAB_OF[x.status] === t).length,
    [tickets],
  );

  const stats = useMemo<StatItem[]>(() => {
    const thisMonth = monthKey(new Date().toISOString());
    const pick = (next: Tab) => () => setTab((current) => (current === next ? 'all' : next));
    return [
      {
        id: 'all',
        label: 'All tickets',
        value: tickets.length,
        note: 'Every request you raised',
        icon: Inbox,
        onSelect: pick('all'),
        selected: tab === 'all',
      },
      {
        id: 'open',
        label: 'Open',
        value: countOf('open'),
        note: 'Being looked into by our team',
        icon: MessageSquare,
        onSelect: pick('open'),
        selected: tab === 'open',
      },
      {
        id: 'waiting',
        label: 'Awaiting your reply',
        value: countOf('waiting'),
        note: 'The team needs more from you',
        icon: MessageSquareReply,
        tone: 'attention',
        onSelect: pick('waiting'),
        selected: tab === 'waiting',
      },
      {
        id: 'resolved',
        label: 'Resolved',
        value: countOf('resolved'),
        note: 'Reopen one if it is not fixed',
        icon: CheckCircle2,
        onSelect: pick('resolved'),
        selected: tab === 'resolved',
      },
      {
        id: 'closed',
        label: 'Closed',
        value: countOf('closed'),
        note: 'Finished requests',
        icon: Lock,
        onSelect: pick('closed'),
        selected: tab === 'closed',
      },
      {
        id: 'month',
        label: 'Raised this month',
        value: tickets.filter((t) => monthKey(t.created_at) === thisMonth).length,
        note: 'New requests in this calendar month',
        icon: CalendarDays,
      },
    ];
  }, [tickets, tab, countOf]);

  const viewing = tickets.find((t) => t.id === viewingId) ?? null;

  return (
    <>
      <DataView<SupportTicket>
        prefsKey="patient-support"
        layout="workspace"
        accent="teal"
        summary={
          resource.error && !loaded ? null : (
            <StatStrip label="Support tickets summary" items={stats} loading={!loaded} />
          )
        }
        title="Patient Support"
        subtitle="Ask our team for help with appointments, prescriptions, reports or the app, and follow their replies."
        icon={LifeBuoy}
        noun="ticket"
        nounPlural="tickets"
        resource={resource}
        searchPlaceholder="Search ticket #, subject, message…"
        searchFields={(t) => [t.ticket_number, t.subject, lastMessageOf(t)]}
        facets={FACETS}
        tabs={[
          { id: 'all', label: 'All', count: tickets.length },
          { id: 'open', label: 'Open', count: countOf('open') },
          { id: 'waiting', label: 'Awaiting your reply', count: countOf('waiting') },
          { id: 'resolved', label: 'Resolved', count: countOf('resolved') },
          { id: 'closed', label: 'Closed', count: countOf('closed') },
        ]}
        activeTab={tab}
        onTabChange={(id) => setTab(id as Tab)}
        tabFilter={(t, active) => TAB_OF[t.status] === active}
        scope={tab}
        dateOf={(t) => t.created_at}
        dateLabel="Raised"
        columns={COLUMNS}
        createLabel="New ticket"
        onCreate={() => setCreating(true)}
        canCreate
        canUpdate={false}
        canDelete={false}
        nameOf={(t) => `#${ticketNumberOf(t)}`}
        view="own"
        onRowClick={(t) => setViewingId(t.id)}
        activeId={viewingId}
        rowActions={(t) => (
          <button
            type="button"
            className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
            onClick={(e) => {
              e.stopPropagation();
              setViewingId(t.id);
            }}
            title="View ticket"
            aria-label={`View ticket #${ticketNumberOf(t)}`}
          >
            <MessageSquare size={13} aria-hidden="true" />
          </button>
        )}
        emptyTitle="No support tickets yet"
        emptyHint="Raise a ticket with New ticket and our team will reply here."
        minTableWidth={760}
      />

      {creating && (
        <NewTicketDrawer
          onClose={() => setCreating(false)}
          onCreated={(ticket) => {
            setCreating(false);
            void resource.refresh();
            setViewingId(ticket.id);
          }}
        />
      )}

      {viewing && (
        <TicketDrawer
          ticket={viewing}
          onClose={() => setViewingId(null)}
          onChanged={() => {
            void resource.refresh();
          }}
        />
      )}
    </>
  );
}

/** A ticket in the Client Portals look: the ticket on a teal header, the thread as a card. */
function TicketDrawer({
  ticket,
  onClose,
  onChanged,
}: {
  ticket: SupportTicket;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { message } = App.useApp();
  const replyId = useId();
  const [messages, setMessages] = useState<SupportTicketMessage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState<'reply' | 'reopen' | null>(null);

  const load = useCallback(
    () =>
      patientSupportApi.getTicket(ticket.id).then(
        (details) => {
          setMessages(details.messages);
          setLoadError(null);
        },
        (err: unknown) => {
          setLoadError(getErrorMessage(err, 'Unable to load the conversation.'));
        },
      ),
    [ticket.id],
  );
  // Reload when the list refreshes, so a reply from the team shows without reopening.
  useEffect(() => {
    void load();
  }, [load, ticket.updated_at]);

  const closed = ticket.status === 'CLOSED';
  const trimmed = reply.trim();

  const send = async () => {
    if (!trimmed) return;
    setBusy('reply');
    try {
      await patientSupportApi.reply(ticket.id, trimmed);
      setReply('');
      await load();
      onChanged();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Unable to send your reply.'));
    } finally {
      setBusy(null);
    }
  };

  const reopen = async () => {
    setBusy('reopen');
    try {
      await patientSupportApi.reopen(ticket.id);
      void message.success('Ticket reopened. Our team will take another look.');
      onChanged();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Unable to reopen the ticket.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ProfileDrawer
      open
      onClose={onClose}
      label="Support ticket"
      profile={{
        name: `#${ticketNumberOf(ticket)}`,
        sub: ticket.subject,
        status: {
          label: statusText(ticket),
          active: !['RESOLVED', 'CLOSED'].includes(ticket.status),
        },
      }}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
            Close
          </button>
          {ticket.status === 'RESOLVED' && (
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              disabled={busy !== null}
              onClick={() => {
                void reopen();
              }}
            >
              {busy === 'reopen' ? (
                <Loader2 size={14} className="is-spinning" aria-hidden="true" />
              ) : (
                <RotateCcw size={14} aria-hidden="true" />
              )}
              Reopen ticket
            </button>
          )}
        </>
      }
    >
      <ProfileSection
        title="Ticket"
        rows={[
          { label: 'Ticket number', mark: '#', value: ticketNumberOf(ticket) },
          { label: 'Subject', value: ticket.subject },
          { label: 'Topic', value: categoryOf(ticket) },
          { label: 'Priority', value: <PriorityBadge ticket={ticket} /> },
          { label: 'Status', value: <TicketStatusPill ticket={ticket} /> },
          { label: 'Raised', value: formatExportDate(ticket.created_at, true) },
          { label: 'Last update', value: formatExportDate(changedAt(ticket), true) },
          ...(ticket.resolution_notes
            ? [{ label: 'Resolution', value: ticket.resolution_notes }]
            : []),
        ]}
      />
      <ProfileSection title="Conversation">
        {loadError ? (
          <p role="alert" className="m-0 text-[13px] text-red-600">
            {loadError}
          </p>
        ) : messages === null ? (
          <p className="m-0 inline-flex items-center gap-1.5 text-[13px] text-slate-500">
            <Loader2 size={13} className="is-spinning" aria-hidden="true" /> Loading conversation…
          </p>
        ) : messages.length === 0 ? (
          <p className="m-0 text-[13px] text-slate-500">No messages yet.</p>
        ) : (
          <ol aria-label="Conversation" className="m-0 flex list-none flex-col gap-2 p-0">
            {messages.map((m) => (
              <MessageBubble key={m.id} m={m} />
            ))}
          </ol>
        )}
      </ProfileSection>
      <ProfileSection title="Reply">
        {closed ? (
          <p className="m-0 text-[13px] text-slate-500">
            This ticket is closed. Raise a new ticket if you still need help.
          </p>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label htmlFor={replyId} className="sr-only">
              Your reply
            </label>
            <textarea
              id={replyId}
              className="ui-textarea"
              rows={3}
              maxLength={5000}
              placeholder="Write your reply to the support team…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              disabled={busy !== null}
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="ui-btn ui-btn-primary"
                disabled={!trimmed || busy !== null}
              >
                {busy === 'reply' ? (
                  <Loader2 size={14} className="is-spinning" aria-hidden="true" />
                ) : (
                  <Send size={14} aria-hidden="true" />
                )}
                Send reply
              </button>
            </div>
          </form>
        )}
      </ProfileSection>
    </ProfileDrawer>
  );
}

function MessageBubble({ m }: { m: SupportTicketMessage }) {
  if (m.sender_type === 'SYSTEM' || m.message_type === 'STATUS_CHANGE') {
    return (
      <li className="text-center text-[11.5px] text-slate-400">
        {m.message} · {timeAgo(m.created_at)}
      </li>
    );
  }
  const mine = m.sender_type === 'PATIENT';
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-lg border px-3 py-2 ${
          mine ? 'border-teal-100 bg-teal-50' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="mb-0.5 flex items-center gap-2 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">
            {mine ? 'You' : (filled(m.sender_name) ?? 'Support team')}
          </span>
          <span title={formatExportDate(m.created_at, true)}>{timeAgo(m.created_at)}</span>
        </div>
        <p className="m-0 text-[13px] whitespace-pre-wrap text-slate-700">{m.message}</p>
      </div>
    </li>
  );
}

/** The same form drawer the HMS uses to create records. */
function NewTicketDrawer({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (ticket: SupportTicket) => void;
}) {
  const { message } = App.useApp();
  const uid = useId();
  const [form, setForm] = useState<NewPatientTicket>({
    subject: '',
    message: '',
    category: 'GENERAL_INQUIRY',
    priority: 'MEDIUM',
  });
  const [errors, setErrors] = useState<{ subject?: string; message?: string }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof NewPatientTicket>(key: K, value: NewPatientTicket[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    const subject = form.subject.trim();
    const body = form.message.trim();
    const next: typeof errors = {};
    if (subject.length < 2) next.subject = 'Write a subject of at least 2 characters.';
    if (body.length < 2) next.message = 'Describe your request in at least 2 characters.';
    setErrors(next);
    if (next.subject ?? next.message) return;

    setSaving(true);
    setError(null);
    try {
      const ticket = await patientSupportApi.createTicket({ ...form, subject, message: body });
      void message.success(`Ticket #${ticketNumberOf(ticket)} raised. Our team will reply here.`);
      onCreated(ticket);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to raise the ticket.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer ui-theme-teal"
      title={
        <FormDrawerTitle
          icon={<LifeBuoy size={19} />}
          title="New support ticket"
          subtitle="Tell us what you need help with; our team replies on this page."
        />
      }
    >
      <form
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="ui-modal-body">
          {error && (
            <div className="ui-alert" role="alert">
              {error}
            </div>
          )}
          <FormDrawerSection icon={<Tag size={13} />} title="Your request">
            <FormDrawerField
              label="Subject"
              htmlFor={`${uid}-subject`}
              required
              full
              error={errors.subject}
            >
              <input
                id={`${uid}-subject`}
                className="ui-input"
                maxLength={255}
                value={form.subject}
                onChange={(e) => set('subject', e.target.value)}
                placeholder="e.g. Unable to download my prescription"
                aria-invalid={Boolean(errors.subject)}
                aria-describedby={errors.subject ? `${uid}-subject-note` : undefined}
              />
            </FormDrawerField>
            <FormDrawerField label="Topic" htmlFor={`${uid}-category`} required>
              <select
                id={`${uid}-category`}
                className="ui-select"
                value={form.category}
                onChange={(e) => set('category', e.target.value as TicketCategory)}
              >
                {PATIENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {TICKET_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </FormDrawerField>
            <FormDrawerField label="Priority" htmlFor={`${uid}-priority`} required>
              <select
                id={`${uid}-priority`}
                className="ui-select"
                value={form.priority}
                onChange={(e) => set('priority', e.target.value as TicketPriority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </FormDrawerField>
            <FormDrawerField
              label="Message"
              htmlFor={`${uid}-message`}
              required
              full
              error={errors.message}
              hint="Include dates, appointment or prescription numbers if they help."
            >
              <textarea
                id={`${uid}-message`}
                className="ui-textarea"
                rows={6}
                maxLength={5000}
                value={form.message}
                onChange={(e) => set('message', e.target.value)}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={`${uid}-message-note`}
              />
            </FormDrawerField>
          </FormDrawerSection>
        </div>
        <div className="ui-modal-foot">
          <div className="ui-form-foot-actions">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
              {saving ? 'Sending…' : 'Raise ticket'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
