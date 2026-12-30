import api from "../../../utils/api";
import type {
  AdminAgent,
  SupportKnowledgeArticle,
  SupportMetrics,
  SupportTicket,
  SupportTicketAuditLog,
  SupportTicketMessage,
  TicketFilterParams,
  TicketStatus,
} from "../types/support";

export interface TicketDetailsResponse {
  ticket: SupportTicket;
  messages: SupportTicketMessage[];
  auditLogs: SupportTicketAuditLog[];
  aiConversation?: {
    id: string;
    messages: {
      id: string;
      sender_type: string;
      message: string;
      created_at: string;
    }[];
  } | null;
}

/**
 * What a change made from the tickets queue brings back when it is sent with the queue's view
 * (`with: 'queue'` and its list filters): the ticket as the drawer shows it, the queue's page
 * and the figures of its cards. Each is null when the server could not read it.
 */
export interface TicketQueueAnswer {
  details: TicketDetailsResponse | null;
  page: { tickets: SupportTicket[]; total: number } | null;
  metrics: SupportMetrics | null;
  total: number | null;
}

/** The queue's view sent with a change, as query parameters. */
export type TicketQueueView = Record<string, string | number | undefined>;

type WithQueue<T> = T & { queue?: TicketQueueAnswer };
const viewParams = (view?: TicketQueueView) => (view ? { params: view } : undefined);

export const adminSupportApi = {
  async getMetrics(userType?: string): Promise<SupportMetrics> {
    const res = await api.get<SupportMetrics>("admin/support/metrics", {
      params: userType ? { userType } : undefined,
    });
    return res.data;
  },

  async getTickets(params: TicketFilterParams = {}): Promise<{ tickets: SupportTicket[]; total: number }> {
    const res = await api.get<{ tickets: SupportTicket[]; total: number }>("admin/support/tickets", { params });
    return res.data;
  },

  async getTicketDetails(id: string): Promise<TicketDetailsResponse> {
    const res = await api.get<TicketDetailsResponse>(`admin/support/tickets/${id}`);
    return res.data;
  },

  async assignTicket(
    id: string,
    agentId: string | null,
    view?: TicketQueueView,
  ): Promise<WithQueue<SupportTicket>> {
    const res = await api.post<WithQueue<SupportTicket>>(
      `admin/support/tickets/${id}/assign`,
      { agentId },
      viewParams(view),
    );
    return res.data;
  },

  async updateTicket(
    id: string,
    updates: { status?: TicketStatus; priority?: string; category?: string; resolutionNotes?: string },
    view?: TicketQueueView,
  ): Promise<WithQueue<SupportTicket>> {
    const res = await api.patch<WithQueue<SupportTicket>>(
      `admin/support/tickets/${id}`,
      updates,
      viewParams(view),
    );
    return res.data;
  },

  async replyToTicket(
    id: string,
    message: string,
    statusChange?: TicketStatus,
    view?: TicketQueueView,
  ): Promise<WithQueue<SupportTicketMessage>> {
    const res = await api.post<WithQueue<SupportTicketMessage>>(
      `admin/support/tickets/${id}/messages`,
      { message, statusChange },
      viewParams(view),
    );
    return res.data;
  },

  async addInternalNote(
    id: string,
    note: string,
    view?: TicketQueueView,
  ): Promise<WithQueue<SupportTicketMessage>> {
    const res = await api.post<WithQueue<SupportTicketMessage>>(
      `admin/support/tickets/${id}/internal-notes`,
      { note },
      viewParams(view),
    );
    return res.data;
  },

  async generateAiSummary(id: string): Promise<{
    summary?: string;
    problemSummary?: string;
    troubleshootingAttempted?: string;
    suggestedNextSteps?: string;
  }> {
    const res = await api.post<{
      summary?: string;
      problemSummary?: string;
      troubleshootingAttempted?: string;
      suggestedNextSteps?: string;
    }>(`admin/support/tickets/${id}/ai-summary`);
    return res.data;
  },

  async getAgents(): Promise<AdminAgent[]> {
    const res = await api.get<AdminAgent[] | { agents: AdminAgent[] }>("admin/support/agents");
    if (res.data && Array.isArray((res.data as { agents?: AdminAgent[] }).agents)) {
      return (res.data as { agents: AdminAgent[] }).agents;
    }
    return Array.isArray(res.data) ? res.data : [];
  },

  async createArticle(data: {
    title: string;
    slug?: string;
    category: string;
    content: string;
    keywords?: string[];
    isFaq?: boolean;
    status?: string;
  }): Promise<SupportKnowledgeArticle> {
    const res = await api.post<SupportKnowledgeArticle>("admin/support/articles", data);
    return res.data;
  },

  async updateArticle(
    id: string,
    data: Partial<{
      title: string;
      slug: string;
      category: string;
      content: string;
      keywords: string[];
      isFaq: boolean;
      status: string;
    }>
  ): Promise<SupportKnowledgeArticle> {
    const res = await api.put<SupportKnowledgeArticle>(`admin/support/articles/${id}`, data);
    return res.data;
  },

  async deleteArticle(id: string): Promise<{ success: boolean }> {
    const res = await api.delete<{ success: boolean }>(`admin/support/articles/${id}`);
    return res.data;
  },
};
