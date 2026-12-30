import api from '../utils/api';

/**
 * Sends a change to one appointment. The Appointments page passes one that also asks for the
 * row as its table shows it, so the table need not load again; elsewhere it is a plain request.
 */
export type AppointmentSend = (
  id: string,
  method: 'put' | 'post',
  url: string,
  body: Record<string, unknown>,
) => Promise<unknown>;

export const sendAppointment: AppointmentSend = (_id, method, url, body) => api[method](url, body);
