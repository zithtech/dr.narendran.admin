import { Eye, LifeBuoy, Stethoscope } from 'lucide-react';

import { PatientContactCell, PatientNameCell } from '../../../components/PatientListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { StatusPill, type StatusTone } from '../../../components/ui/CommonTable';
import type { Column } from '../../../components/ui/DataView';
import { ActivityCell, Badge, type BadgeTone } from '../../../components/ui/primitives';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { filled, formatExportDate, timeAgo } from '../../../lib/format';
import { agentLabel } from '../lib/agentLabel';
import {
  labelOf,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type SupportAudience,
  TICKET_CATEGORY_LABELS,
} from '../lib/supportLabels';
import type { AdminAgent, SupportTicket, TicketPriority, TicketStatus } from '../types/support';

/** Columns, cells and card of the support ticket lists. */

const PRIORITY_TONES: Record<TicketPriority, BadgeTone> = {
  URGENT: 'red',
  HIGH: 'amber',
  MEDIUM: 'blue',
  LOW: 'neutral',
};

const STATUS_TONES: Record<TicketStatus, StatusTone> = {
  OPEN: 'blue',
  IN_PROGRESS: 'amber',
  WAITING_FOR_DOCTOR: 'blue',
  WAITING_FOR_PATIENT: 'blue',
  RESOLVED: 'green',
  CLOSED: 'gray',
};

export const isDoctorTicket = (t: SupportTicket) => t.user_type?.toUpperCase() === 'DOCTOR';

export const requesterOf = (t: SupportTicket): string => {
  if (!isDoctorTicket(t)) return filled(t.patient_name) ?? filled(t.user_name) ?? 'Patient';
  const name = filled(t.doctor_name) ?? filled(t.user_name) ?? 'Doctor';
  return /^dr\b/i.test(name) ? name : `Dr. ${name}`;
};

/** Without the leading "#" some tickets carry, so that the copied number can be searched. */
export const ticketNumberOf = (t: SupportTicket) => (t.ticket_number || '').replace(/^#/, '');

export const phoneOf = (t: SupportTicket) =>
  filled(isDoctorTicket(t) ? t.doctor_phone : t.patient_phone) ?? t.user_phone;
export const emailOf = (t: SupportTicket) =>
  filled(isDoctorTicket(t) ? t.doctor_email : t.patient_email) ?? t.user_email;

export const categoryOf = (t: SupportTicket) => labelOf(TICKET_CATEGORY_LABELS, t.category);
const statusOf = (t: SupportTicket) => labelOf(STATUS_LABELS, t.status);
const priorityOf = (t: SupportTicket) => labelOf(PRIORITY_LABELS, t.priority);

const lastMessageOf = (t: SupportTicket) => filled(t.latest_message) ?? filled(t.last_message);

const changedAt = (t: SupportTicket) => t.updated_at || t.created_at;
const changeLabel = (t: SupportTicket) =>
  changedAt(t) === t.created_at ? 'Ticket created' : 'Ticket updated';

const agentOf = (t: SupportTicket, agents: AdminAgent[]) => {
  if (!t.assigned_to) return undefined;
  const agent = agents.find((a) => a.id === t.assigned_to);
  return agent ? agentLabel(agent, agents) : (filled(t.assigned_agent_name) ?? 'Assigned');
};

export const PriorityBadge = ({ ticket: t }: { ticket: SupportTicket }) => (
  <Badge tone={PRIORITY_TONES[t.priority] ?? 'neutral'}>{priorityOf(t)}</Badge>
);

export const TicketStatusPill = ({ ticket: t }: { ticket: SupportTicket }) => (
  <StatusPill label={statusOf(t)} tone={STATUS_TONES[t.status] ?? 'gray'} />
);

export interface TicketListActions {
  agents: AdminAgent[];
  onOpen: (t: SupportTicket) => void;
  onAssign: (t: SupportTicket, agentId: string | null) => void;
  /** Whether the user may change this ticket. */
  canAssign: (t: SupportTicket) => boolean;
}

/** Changes the agent right in the list; shows only the name when the user may not change it. */
function AgentCell({
  ticket: t,
  actions: { agents, onAssign, canAssign },
}: {
  ticket: SupportTicket;
  actions: TicketListActions;
}) {
  const name = agentOf(t, agents);
  if (!canAssign(t)) {
    return <span className={name ? 'text-slate-700' : 'ui-muted'}>{name ?? 'Unassigned'}</span>;
  }
  const options = [
    { value: '', label: 'Unassigned' },
    // An agent who is no longer active keeps their tickets but is not in the list.
    ...(t.assigned_to && !agents.some((a) => a.id === t.assigned_to)
      ? [{ value: t.assigned_to, label: name ?? 'Assigned' }]
      : []),
    ...agents.map((a) => ({ value: a.id, label: agentLabel(a, agents) })),
  ];
  return (
    // The menu is portalled, but React still bubbles its events here: keep them off the row.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <SearchableSelect
        size="sm"
        width={168}
        menuWidth="auto"
        menuAlign="left"
        options={options}
        value={t.assigned_to ?? ''}
        onChange={(v) => onAssign(t, v || null)}
        searchPlaceholder="Search agents..."
        aria-label={`Agent for ticket ${ticketNumberOf(t)}`}
      />
    </div>
  );
}

export function OpenTicketButton({
  ticket: t,
  onOpen,
}: {
  ticket: SupportTicket;
  onOpen: (t: SupportTicket) => void;
}) {
  return (
    <RecordAction
      icon={Eye}
      text="View"
      label={`Open ticket ${ticketNumberOf(t)}`}
      onClick={() => onOpen(t)}
    />
  );
}

export const TICKET_COLUMN_GROUPS = [
  { id: 'requester', label: 'Requester', description: 'Who asked, and how to reach them.' },
  { id: 'request', label: 'Request', description: 'What the ticket is about.' },
  { id: 'handling', label: 'Handling', description: 'Priority, status, agent and changes.' },
];

const REQUESTER_HEADERS: Record<SupportAudience, string> = {
  DOCTOR: 'Doctor',
  PATIENT: 'Patient',
  ALL: 'Requester',
};

// No column sorts: the API lists the newest tickets first and cannot order them otherwise.
export const ticketColumns = (
  audience: SupportAudience,
  actions: TicketListActions,
): Column<SupportTicket>[] => [
  {
    id: 'requester',
    header: REQUESTER_HEADERS[audience],
    group: 'requester',
    hideable: false,
    exportAs: [
      { header: 'Ticket Number', value: ticketNumberOf },
      { header: 'Requester', value: requesterOf },
    ],
    cell: (t) => (
      <div className="max-w-52 2xl:max-w-64">
        <PatientNameCell
          name={requesterOf(t)}
          code={ticketNumberOf(t)}
          codeLabel="ticket number"
          onOpen={() => actions.onOpen(t)}
        />
      </div>
    ),
  },
  ...(audience === 'ALL'
    ? [
        {
          id: 'user_type',
          header: 'Asked by',
          group: 'requester',
          exportValue: (t) => (isDoctorTicket(t) ? 'Doctor' : 'Patient'),
          cell: (t) => (
            <Badge tone={isDoctorTicket(t) ? 'violet' : 'neutral'}>
              {isDoctorTicket(t) ? 'Doctor' : 'Patient'}
            </Badge>
          ),
        } satisfies Column<SupportTicket>,
      ]
    : []),
  {
    id: 'contact',
    header: 'Contact',
    group: 'requester',
    hideBelow: '2xl',
    exportAs: [
      { header: 'Phone', value: phoneOf },
      { header: 'Email', value: emailOf },
    ],
    cell: (t) => <PatientContactCell phone={phoneOf(t)} email={emailOf(t)} />,
  },
  ...(audience === 'DOCTOR'
    ? [
        {
          id: 'workplace',
          header: 'Speciality & hospital',
          group: 'requester',
          hideBelow: '2xl',
          exportAs: [
            { header: 'Speciality', value: (t) => t.doctor_specialization },
            { header: 'Hospital', value: (t) => t.doctor_hospital_name },
          ],
          cell: (t) => (
            <TwoLineCell
              main={t.doctor_specialization}
              empty="No speciality"
              sub={filled(t.doctor_hospital_name) ?? 'No hospital'}
            />
          ),
        } satisfies Column<SupportTicket>,
      ]
    : []),
  {
    id: 'subject',
    header: 'Subject & category',
    group: 'request',
    exportAs: [
      { header: 'Subject', value: (t) => t.subject },
      { header: 'Category', value: categoryOf },
      { header: 'Last Message', value: lastMessageOf },
    ],
    cell: (t) => (
      <TwoLineCell
        main={t.subject}
        empty="No subject"
        sub={[categoryOf(t), lastMessageOf(t)].filter(Boolean).join(' · ')}
        className="max-w-48 2xl:max-w-72"
      />
    ),
  },
  {
    id: 'priority',
    header: 'Priority',
    group: 'handling',
    hideBelow: 'lg',
    exportValue: priorityOf,
    cell: (t) => <PriorityBadge ticket={t} />,
  },
  {
    id: 'status',
    header: 'Status',
    group: 'handling',
    exportValue: statusOf,
    cell: (t) => <TicketStatusPill ticket={t} />,
  },
  {
    id: 'agent',
    header: 'Assigned agent',
    group: 'handling',
    hideBelow: 'lg',
    exportValue: (t) => agentOf(t, actions.agents) ?? 'Unassigned',
    cell: (t) => <AgentCell ticket={t} actions={actions} />,
  },
  {
    id: 'activity',
    header: 'Last activity',
    group: 'handling',
    hideBelow: 'xl',
    exportAs: [
      { header: 'Created At', value: (t) => formatExportDate(t.created_at, true) },
      { header: 'Last Updated', value: (t) => formatExportDate(changedAt(t), true) },
    ],
    cell: (t) => <ActivityCell label={changeLabel(t)} when={timeAgo(changedAt(t))} />,
  },
];

export function TicketCard({
  ticket: t,
  actions,
  isActive,
}: {
  ticket: SupportTicket;
  actions: TicketListActions;
  isActive: boolean;
}) {
  const message = lastMessageOf(t);
  return (
    <RecordCard
      testId={`support-card-${t.id}`}
      icon={isDoctorTicket(t) ? Stethoscope : LifeBuoy}
      name={requesterOf(t)}
      code={ticketNumberOf(t)}
      codeLabel="ticket number"
      badge={
        <>
          <TicketStatusPill ticket={t} />
          <PriorityBadge ticket={t} />
        </>
      }
      details={[
        { label: 'Category', value: categoryOf(t) },
        { label: 'Agent', value: agentOf(t, actions.agents) ?? 'Unassigned' },
      ]}
      footer={`${changeLabel(t)} ${timeAgo(changedAt(t))}`}
      isActive={isActive}
      onOpen={() => actions.onOpen(t)}
      actions={<OpenTicketButton ticket={t} onOpen={actions.onOpen} />}
    >
      <div className="min-w-0 text-[11px]">
        <p className="m-0 line-clamp-2 font-semibold wrap-anywhere text-slate-800">{t.subject}</p>
        <p className="m-0 mt-0.5 truncate text-slate-500" title={message}>
          {message ?? 'No messages'}
        </p>
      </div>
    </RecordCard>
  );
}
