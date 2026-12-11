import type {
  SupportKnowledgeArticle,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '../types/support';

/** Whose tickets and articles a support page shows. */
export type SupportAudience = 'PATIENT' | 'DOCTOR' | 'ALL';

export const STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  WAITING_FOR_DOCTOR: 'Waiting for doctor',
  WAITING_FOR_PATIENT: 'Waiting for patient',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  APPOINTMENTS: 'Appointments & Bookings',
  PRESCRIPTIONS: 'Prescriptions & Notes',
  SCHEDULE_AVAILABILITY: 'Schedule & Slots',
  PATIENT_CONSULTATION: 'Patient Consultation',
  PAYOUTS_SETTLEMENTS: 'Payouts & Settlements',
  MEDICINE_ORDERS: 'Medicine Orders',
  LAB_REPORTS: 'Lab Reports & Tests',
  PAYMENTS: 'Payments & Billing',
  TECHNICAL_HELP: 'Technical Help',
  GENERAL_INQUIRY: 'General Inquiry',
};

export const ARTICLE_STATUS_LABELS: Record<SupportKnowledgeArticle['status'], string> = {
  PUBLISHED: 'Published',
  DRAFT: 'Draft',
  ARCHIVED: 'Archived',
};

/** The label of a value; one the page does not know yet is shown as plain words. */
export const labelOf = (
  labels: Record<string, string>,
  value: string | null | undefined,
): string => (value ? (labels[value] ?? value.replace(/_/g, ' ').toLowerCase()) : 'Not set');
