import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SupportTicket } from '../features/support/types/support';
import PatientSupportPage from '../pages/patient/PatientSupportPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const ticket = (over: Partial<SupportTicket> = {}): SupportTicket => ({
  id: 't1',
  ticket_number: 'TKT-1001',
  user_id: 'u1',
  user_type: 'PATIENT',
  user_name: 'Asha',
  subject: 'Cannot download prescription',
  category: 'PRESCRIPTIONS',
  priority: 'MEDIUM',
  status: 'WAITING_FOR_PATIENT',
  created_at: '2026-12-10T10:00:00Z',
  updated_at: '2026-12-11T10:00:00Z',
  latest_message: 'Which prescription number is it?',
  ...over,
});

const serve = (tickets: SupportTicket[]) => {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === 'support/tickets') return Promise.resolve({ data: tickets });
    const found = tickets.find((t) => url === `support/tickets/${t.id}`);
    if (found)
      return Promise.resolve({
        data: {
          ticket: found,
          messages: [
            {
              id: 'm1',
              ticket_id: found.id,
              sender_type: 'PATIENT',
              sender_name: 'Asha',
              message_type: 'MESSAGE',
              message: 'The PDF button does nothing.',
              created_at: '2026-12-10T10:00:00Z',
            },
            {
              id: 'm2',
              ticket_id: found.id,
              sender_type: 'SUPPORT_AGENT',
              sender_name: 'Priya (Support)',
              message_type: 'MESSAGE',
              message: 'Which prescription number is it?',
              created_at: '2026-12-11T10:00:00Z',
            },
          ],
        },
      });
    return Promise.resolve({ data: {} });
  });
};

const table = () => within(screen.getByRole('table'));

describe('Patient Support', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists only the patient’s own tickets with six summary figures', async () => {
    serve([ticket(), ticket({ id: 't2', ticket_number: 'TKT-1002', status: 'RESOLVED' })]);
    renderWithProviders(<PatientSupportPage />);

    expect(await screen.findByRole('heading', { name: 'Patient Support' })).toBeInTheDocument();
    await waitFor(() => expect(table().getByText('#TKT-1001')).toBeInTheDocument());
    expect(table().getByText('#TKT-1002')).toBeInTheDocument();
    // The patient endpoint, never the staff queue.
    expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).not.toContain(
      'admin/support/tickets',
    );

    const summary = within(screen.getByRole('list', { name: 'Support tickets summary' }));
    expect(summary.getAllByRole('listitem')).toHaveLength(6);
    expect(summary.getByText('Awaiting your reply')).toBeInTheDocument();
  });

  it('opens a ticket in the profile drawer with its conversation and sends a reply', async () => {
    serve([ticket()]);
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'm3' } });
    renderWithProviders(<PatientSupportPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'View ticket #TKT-1001' }));
    const drawer = within(await screen.findByRole('dialog'));
    expect(drawer.getByText('#TKT-1001')).toBeInTheDocument();
    const thread = within(await drawer.findByRole('list', { name: 'Conversation' }));
    expect(thread.getByText('The PDF button does nothing.')).toBeInTheDocument();
    expect(thread.getByText('Priya (Support)')).toBeInTheDocument();

    fireEvent.change(drawer.getByLabelText('Your reply'), { target: { value: 'RX-2026-001' } });
    fireEvent.click(drawer.getByRole('button', { name: /Send reply/ }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('support/tickets/t1/messages', {
        message: 'RX-2026-001',
      }),
    );
  });

  it('raises a new ticket and checks the form first', async () => {
    serve([]);
    vi.mocked(api.post).mockResolvedValue({
      data: ticket({ id: 't9', ticket_number: 'TKT-1009' }),
    });
    renderWithProviders(<PatientSupportPage />);

    fireEvent.click((await screen.findAllByRole('button', { name: /New ticket/ }))[0]!);
    const form = within(await screen.findByRole('dialog'));
    fireEvent.click(form.getByRole('button', { name: 'Raise ticket' }));
    expect(await form.findByText(/subject of at least 2 characters/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(form.getByLabelText(/Subject/), { target: { value: 'Refund' } });
    fireEvent.change(form.getByLabelText(/Topic/), { target: { value: 'PAYMENTS' } });
    fireEvent.change(form.getByLabelText(/Message/), { target: { value: 'Charged twice.' } });
    fireEvent.click(form.getByRole('button', { name: 'Raise ticket' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('support/tickets', {
        subject: 'Refund',
        message: 'Charged twice.',
        category: 'PAYMENTS',
        priority: 'MEDIUM',
        userType: 'PATIENT',
      }),
    );
  });
});
