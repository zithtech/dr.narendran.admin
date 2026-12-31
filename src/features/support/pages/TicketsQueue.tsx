import { App } from 'antd';
import { LifeBuoy } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { DataView, type Facet } from '../../../components/ui/DataView';
import { QuickSelect } from '../../../components/ui/QuickSelect';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useCountedServerResource } from '../../../hooks/useCountedServerResource';
import type { FacetCounts, ServerListQuery, ServerPage } from '../../../hooks/useServerResource';
import { getErrorMessage } from '../../../utils/errors';
import { adminSupportApi, type TicketQueueAnswer } from '../api/adminSupportApi';
import {
  isDoctorTicket,
  OpenTicketButton,
  TICKET_COLUMN_GROUPS,
  TicketCard,
  ticketColumns,
  type TicketListActions,
} from '../components/SupportListParts';
import { type QueueLink, SupportTicketDrawer } from '../components/SupportTicketDrawer';
import { agentLabel } from '../lib/agentLabel';
import {
  labelOf,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type SupportAudience,
  TICKET_CATEGORY_LABELS,
} from '../lib/supportLabels';
import { NO_TICKET_COUNTS, type TicketCounts, ticketStats } from '../lib/supportStats';
import type {
  AdminAgent,
  SupportMetrics,
  SupportTicket,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '../types/support';

/** What the API expects for tickets without an agent. */
const UNASSIGNED = 'unassigned';

const userTypeOf = (audience: SupportAudience) => (audience === 'ALL' ? undefined : audience);

/** The ticket list's parameters for one view of the queue. */
const ticketParams = (audience: SupportAudience, q: ServerListQuery) => ({
  userType: userTypeOf(audience),
  status: q.tab ? (q.tab as TicketStatus) : undefined,
  priority: q.filters.priority as TicketPriority | undefined,
  category: q.filters.category as TicketCategory | undefined,
  assignedTo: q.filters.agent,
  // Ticket numbers are stored without the "#" people write before them.
  search: q.search.replace(/^#\s*/, '') || undefined,
  page: q.page,
  limit: q.perPage,
});

async function fetchTicketPage(
  audience: SupportAudience,
  q: ServerListQuery,
): Promise<ServerPage<SupportTicket>> {
  const { tickets, total } = await adminSupportApi.getTickets(ticketParams(audience, q));
  return { items: tickets, total, overall: total };
}

/** The figures of the stats cards; a request that fails leaves its figures unknown. */
async function fetchTicketCounts(audience: SupportAudience): Promise<TicketCounts> {
  const userType = userTypeOf(audience);
  const [metrics, total] = await Promise.all([
    adminSupportApi.getMetrics(userType).catch(() => null),
    adminSupportApi.getTickets({ userType, page: 1, limit: 1 }).then(
      (res) => res.total,
      () => null,
    ),
  ]);
  return countsOf(metrics, total);
}

function countsOf(metrics: SupportMetrics | null, total: number | null): TicketCounts {
  if (!metrics) return { ...NO_TICKET_COUNTS, total };
  return {
    total,
    open: metrics.totalOpenTickets ?? metrics.openTickets ?? null,
    inProgress: metrics.inProgressTickets ?? null,
    waitingForDoctor: metrics.awaitingDoctorResponse ?? null,
    waitingForPatient: metrics.awaitingPatientResponse ?? null,
    unassigned: metrics.unassignedTickets ?? null,
    resolvedToday: metrics.resolvedToday,
  };
}

const withoutCounts = (values: string[]) => Object.fromEntries(values.map((v) => [v, null]));

const SEARCH_PLACEHOLDERS: Record<SupportAudience, string> = {
  DOCTOR: 'Search ticket #, doctor name, subject…',
  PATIENT: 'Search ticket #, patient name, subject…',
  ALL: 'Search ticket #, name, subject…',
};

const MODULES: Record<SupportAudience, string> = {
  DOCTOR: 'DOCTOR_SUPPORT',
  PATIENT: 'PATIENT_SUPPORT',
  ALL: 'SUPPORT',
};

/** The tickets of one audience. Give it a `key` per audience, so that each starts afresh. */
export function TicketsQueue({
  audience,
  title,
  subtitle,
  nav,
}: {
  audience: SupportAudience;
  title: string;
  subtitle: string;
  nav: ReactNode;
}) {
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const [agents, setAgents] = useState<AdminAgent[]>([]);
  const [status, setStatus] = useState<TicketStatus | ''>('');
  // The ticket stays set while the drawer closes, so that its content does not vanish first.
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // A notification links to `?ticketId=…`; that ticket opens until the drawer is closed.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedTicketId = searchParams.get('ticketId');

  useEffect(() => {
    adminSupportApi.getAgents().then(setAgents, () => {
      // Tickets can then not be assigned here; the list itself still works.
    });
  }, []);

  const fetchPage = useCallback((q: ServerListQuery) => fetchTicketPage(audience, q), [audience]);
  const fetchCounts = useCallback(() => fetchTicketCounts(audience), [audience]);
  // The API has no numbers per option, so the filters list them without one.
  const facetCountsOf = useCallback(
    (): FacetCounts => ({
      priority: withoutCounts(Object.keys(PRIORITY_LABELS)),
      category: withoutCounts(Object.keys(TICKET_CATEGORY_LABELS)),
      agent: withoutCounts([UNASSIGNED, ...agents.map((a) => a.id)]),
    }),
    [agents],
  );
  const { resource, counts, showCounts } = useCountedServerResource(
    fetchPage,
    'support tickets',
    fetchCounts,
    facetCountsOf,
  );

  const facets = useMemo<Facet<SupportTicket>[]>(
    () => [
      {
        id: 'priority',
        label: 'Priority',
        allLabel: 'All priorities',
        quick: true,
        value: (t) => t.priority,
        optionLabel: (v) => labelOf(PRIORITY_LABELS, v),
        order: Object.keys(PRIORITY_LABELS),
      },
      {
        id: 'category',
        label: 'Category',
        allLabel: 'All categories',
        quick: true,
        value: (t) => t.category,
        optionLabel: (v) => labelOf(TICKET_CATEGORY_LABELS, v),
        order: Object.keys(TICKET_CATEGORY_LABELS),
      },
      {
        id: 'agent',
        label: 'Assigned agent',
        allLabel: 'All agents',
        value: (t) => t.assigned_to ?? UNASSIGNED,
        optionLabel: (v) => {
          if (v === UNASSIGNED) return 'Unassigned';
          const agent = agents.find((a) => a.id === v);
          return agent ? agentLabel(agent, agents) : 'Agent';
        },
        order: [UNASSIGNED, ...agents.map((a) => a.id)],
      },
    ],
    [agents],
  );

  const dropLinkedTicket = () =>
    setSearchParams(
      (params) => {
        params.delete('ticketId');
        return params;
      },
      { replace: true },
    );

  const openTicket = (t: SupportTicket) => {
    if (linkedTicketId) dropLinkedTicket();
    setOpenTicketId(t.id);
    setIsDrawerOpen(true);
  };

  // A change sends the queue's view; its answer brings the page and the figures of the cards,
  // so neither loads again. `show` is false when the answer lacks them (an older backend)
  // or the queue shows another page by now: the caller then reloads.
  const { applyPage, query } = resource.server;
  const withQueue = useCallback((): QueueLink | null => {
    if (!query) return null;
    return {
      view: { ...ticketParams(audience, query), with: 'queue' },
      show: (queue: TicketQueueAnswer | undefined) => {
        if (!queue?.page || !queue.metrics || queue.total === null) return false;
        const { tickets, total } = queue.page;
        const shown = applyPage?.(query, { items: tickets, total, overall: total }) ?? false;
        if (shown) showCounts(countsOf(queue.metrics, queue.total));
        return shown;
      },
    };
  }, [applyPage, query, audience, showCounts]);

  const assign = async (t: SupportTicket, agentId: string | null) => {
    try {
      const link = withQueue();
      const { queue } = await adminSupportApi.assignTicket(t.id, agentId, link?.view);
      void message.success(agentId ? 'Assigned agent updated' : 'Ticket unassigned');
      if (!link?.show(queue)) await resource.refresh();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to assign ticket'));
    }
  };

  const actions: TicketListActions = {
    agents,
    onOpen: openTicket,
    onAssign: (t, agentId) => {
      void assign(t, agentId);
    },
    // The same rule as in the ticket drawer.
    canAssign: (t) =>
      canUpdate(isDoctorTicket(t) ? 'DOCTOR_SUPPORT' : 'PATIENT_SUPPORT', ['SUPPORT']),
  };
  // Also set by the stats cards, so it lives outside the facets.
  const quickSelect = {
    label: 'Ticket status',
    allLabel: 'All statuses',
    labels: STATUS_LABELS,
    value: status,
    onChange: setStatus,
  };
  const drawerTicketId = linkedTicketId ?? openTicketId;
  const drawerOpen = Boolean(linkedTicketId) || isDrawerOpen;
  const activeId = drawerOpen ? drawerTicketId : null;
  const closeDrawer = () => {
    if (linkedTicketId) {
      setOpenTicketId(linkedTicketId);
      dropLinkedTicket();
    }
    setIsDrawerOpen(false);
  };

  return (
    <>
      <DataView<SupportTicket>
        moduleSlug={MODULES[audience]}
        fallbackSlugs={['SUPPORT', 'DOCTOR_SUPPORT', 'PATIENT_SUPPORT']}
        prefsKey={`${audience}_SUPPORT_TICKETS`}
        layout="workspace"
        accent="teal"
        title={title}
        subtitle={subtitle}
        icon={LifeBuoy}
        noun="ticket"
        nounPlural="tickets"
        resource={resource}
        summary={
          <>
            {nav}
            {/* Nothing to count when the list itself failed to load; the table shows the error. */}
            {resource.error && !resource.syncedAt ? null : (
              <StatStrip
                label="Support tickets summary"
                items={ticketStats(counts ?? NO_TICKET_COUNTS, audience, status, setStatus)}
                loading={!counts}
              />
            )}
            <QuickSelect placement="phone" {...quickSelect} />
          </>
        }
        searchPlaceholder={SEARCH_PLACEHOLDERS[audience]}
        searchFields={(t) => [t.ticket_number, t.subject]}
        facets={facets}
        activeTab={status}
        onTabChange={() => setStatus('')}
        scope={status}
        toolbarExtra={<QuickSelect placement="toolbar" {...quickSelect} />}
        columnGroups={TICKET_COLUMN_GROUPS}
        columns={ticketColumns(audience, actions)}
        view="own"
        onRowClick={openTicket}
        activeId={activeId}
        rowActions={(t) => <OpenTicketButton ticket={t} onOpen={openTicket} />}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(t) => (
          <TicketCard key={t.id} ticket={t} actions={actions} isActive={activeId === t.id} />
        )}
        emptyTitle="No support tickets"
        emptyHint="Tickets that doctors and patients send from their apps appear here."
      />
      <SupportTicketDrawer
        ticketId={drawerTicketId}
        visible={drawerOpen}
        onClose={closeDrawer}
        onTicketUpdated={() => {
          void resource.refresh();
        }}
        withQueue={withQueue}
        agents={agents}
      />
    </>
  );
}
