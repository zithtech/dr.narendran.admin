import api from '../../../utils/api';
import type {
  SupportTicket,
  SupportTicketMessage,
  TicketCategory,
  TicketPriority,
} from '../types/support';

/**
 * The signed-in patient's own support tickets. The backend reads the patient from the
 * session and only ever returns, or changes, tickets that belong to them.
 */

export interface PatientTicketDetails {
  ticket: SupportTicket;
  messages: SupportTicketMessage[];
}

export interface NewPatientTicket {
  subject: string;
  message: string;
  category: TicketCategory;
  priority: TicketPriority;
}

/** Some endpoints answer with the value itself, others wrap it in `{ data }`. */
const unwrap = <T>(body: T | { data: T }): T =>
  body && typeof body === 'object' && 'data' in body ? body.data : body;

export const patientSupportApi = {
  async getTickets(): Promise<SupportTicket[]> {
    const res = await api.get<SupportTicket[] | { data: SupportTicket[] }>('support/tickets');
    const list = unwrap(res.data);
    return Array.isArray(list) ? list : [];
  },

  async getTicket(id: string): Promise<PatientTicketDetails> {
    const res = await api.get<PatientTicketDetails | { data: PatientTicketDetails }>(
      `support/tickets/${id}`,
    );
    return unwrap(res.data);
  },

  async createTicket(ticket: NewPatientTicket): Promise<SupportTicket> {
    const res = await api.post<SupportTicket | { data: SupportTicket }>('support/tickets', {
      ...ticket,
      userType: 'PATIENT',
    });
    return unwrap(res.data);
  },

  async reply(id: string, message: string): Promise<SupportTicketMessage> {
    const res = await api.post<SupportTicketMessage | { data: SupportTicketMessage }>(
      `support/tickets/${id}/messages`,
      { message },
    );
    return unwrap(res.data);
  },

  async reopen(id: string): Promise<SupportTicket> {
    const res = await api.post<SupportTicket | { data: SupportTicket }>(
      `support/tickets/${id}/reopen`,
    );
    return unwrap(res.data);
  },
};
