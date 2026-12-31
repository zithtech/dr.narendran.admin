import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminSupportApi } from '../features/support/api/adminSupportApi';
import { SupportTicketDrawer } from '../features/support/components/SupportTicketDrawer';
import type { SupportTicket } from '../features/support/types/support';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../features/support/api/adminSupportApi', () => ({
  adminSupportApi: {
    getTicketDetails: vi.fn(),
    replyToTicket: vi.fn(),
    addInternalNote: vi.fn(),
    updateTicket: vi.fn(),
    assignTicket: vi.fn(),
    generateAiSummary: vi.fn(),
  },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({ canUpdate: () => true }),
}));

const mocked = vi.mocked(adminSupportApi);
const ticket = (over: Partial<SupportTicket> = {}): SupportTicket => ({
  id: 't1',
  ticket_number: '#TKT-1',
  user_id: 'u1',
  user_type: 'PATIENT',
  user_name: 'Asha',
  user_phone: '900',
  subject: 'Move my visit',
  category: 'APPOINTMENTS',
  priority: 'MEDIUM',
  status: 'OPEN',
  created_at: '2026-12-14T10:00:00Z',
  updated_at: '2026-12-14T10:00:00Z',
  ...over,
});
const load = (over: Partial<SupportTicket> = {}) =>
  mocked.getTicketDetails.mockResolvedValue({ ticket: ticket(over), messages: [], auditLogs: [] });
const onTicketUpdated = vi.fn();
const open = async () => {
  renderWithProviders(
    <SupportTicketDrawer
      ticketId="t1"
      visible
      onClose={vi.fn()}
      onTicketUpdated={onTicketUpdated}
    />,
  );
  await screen.findByText('Move my visit');
};

describe('Support ticket drawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    load();
  });

  it('sends a reply to the patient', async () => {
    mocked.replyToTicket.mockResolvedValue({} as never);
    await open();
    const box = screen.getByRole('textbox', { name: 'Reply to patient' });
    fireEvent.change(box, { target: { value: ' Done ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(mocked.replyToTicket).toHaveBeenCalledWith('t1', 'Done', undefined, undefined));
    await waitFor(() => expect(box).toHaveValue(''));
    expect(mocked.addInternalNote).not.toHaveBeenCalled();
    expect(onTicketUpdated).toHaveBeenCalled();
  });

  it('saves an internal note without sending it, and keeps the reply draft', async () => {
    mocked.addInternalNote.mockResolvedValue({} as never);
    await open();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Internal note' }));
    const note = screen.getByRole('textbox', { name: 'Internal note' });
    expect(note).toHaveValue('');
    fireEvent.change(note, { target: { value: 'Call back' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(mocked.addInternalNote).toHaveBeenCalledWith('t1', 'Call back', undefined));
    expect(mocked.replyToTicket).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Reply to patient' }));
    expect(screen.getByRole('textbox')).toHaveValue('draft');
  });

  it('resolves an open ticket with notes', async () => {
    mocked.updateTicket.mockResolvedValue(ticket());
    await open();
    expect(screen.queryByRole('button', { name: 'Reopen ticket' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark resolved' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Resolve TKT-1' }));
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'Moved' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Resolve ticket' }));
    await waitFor(() =>
      expect(mocked.updateTicket).toHaveBeenCalledWith(
        't1',
        { status: 'RESOLVED', resolutionNotes: 'Moved' },
        undefined,
      ),
    );
  });

  it('offers close and reopen once resolved', async () => {
    load({ status: 'RESOLVED' });
    await open();
    expect(screen.getByRole('button', { name: 'Close ticket' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reopen ticket' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).not.toBeInTheDocument();
  });

  it('lays the ticket out in the section drawer and flags what needs doing', async () => {
    mocked.getTicketDetails.mockResolvedValue({
      ticket: ticket({ user_phone: null }),
      messages: [
        {
          id: 'm1',
          ticket_id: 't1',
          sender_id: 'u1',
          sender_type: 'PATIENT',
          sender_name: 'Asha',
          message: 'Can I come on Friday?',
          message_type: 'MESSAGE',
          created_at: '2026-12-14T10:05:00Z',
        },
      ],
      auditLogs: [],
    });
    await open();
    const drawer = screen.getByRole('dialog', { name: 'Asha' });
    expect(drawer).toHaveClass('sd-drawer');
    const menu = within(drawer).getByRole('navigation', { name: 'Patient ticket sections' });
    expect(within(menu).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Reach out',
      'AI summary',
      'Conversation1',
      'Record',
    ]);
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('3 items need attention');
    expect(bar).toHaveTextContent('The patient is waiting for a reply');
    expect(bar).toHaveTextContent('No agent assigned');
    expect(bar).toHaveTextContent('No phone or email for the patient');
    fireEvent.click(within(bar).getByRole('button', { name: 'Write a reply' }));
    expect(within(menu).getByRole('button', { name: /Conversation/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    const actions = ['Write a reply', 'Mark resolved'];
    for (const name of actions) {
      expect(within(drawer).getAllByRole('button', { name }).length).toBeGreaterThan(0);
    }
  });

  it('shows a failed load with a retry', async () => {
    mocked.getTicketDetails.mockRejectedValueOnce(new Error('Server is down'));
    renderWithProviders(
      <SupportTicketDrawer ticketId="t1" visible onClose={vi.fn()} onTicketUpdated={vi.fn()} />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Move my visit')).toBeInTheDocument();
  });
});
