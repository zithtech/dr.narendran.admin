import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SupportCenterPage } from '../features/support/pages/SupportCenterPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../context/PermissionContext', async (actual) => ({
  ...(await actual<object>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canRead: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
    roleName: 'SUPER_ADMIN',
  }),
}));

const ticket = (status = 'OPEN') => ({
  id: 't1',
  ticket_number: 'TKT-1013',
  user_id: 'u1',
  user_type: 'PATIENT',
  user_name: 'Toxices',
  user_phone: '900',
  subject: 'No reached issues',
  category: 'APPOINTMENTS',
  priority: 'MEDIUM',
  status,
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
});
const reply = { id: 'm1', ticket_id: 't1', sender_type: 'ADMIN', sender_name: 'Admin', message: 'Solved', created_at: '2026-12-28T10:00:00Z' };
const details = (status = 'OPEN', messages: object[] = []) => ({ ticket: ticket(status), messages, auditLogs: [] });
const metrics = (open: number) => ({ totalOpenTickets: open, inProgressTickets: 0, unassignedTickets: 1, resolvedToday: 0 });
const queue = (status = 'OPEN', messages: object[] = []) => ({
  details: details(status, messages),
  page: { tickets: [ticket(status)], total: 1 },
  metrics: metrics(status === 'OPEN' ? 1 : 0),
  total: 1,
});

let sent: { line: string; params: Record<string, unknown> }[] = [];
let withQueue = true;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  withQueue = true;
  localStorage.clear();
  const server: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    const params = (config.params ?? {}) as Record<string, unknown>;
    sent.push({ line: `${method} ${url}`, params });
    await new Promise((r) => setTimeout(r, 5));
    const asked = withQueue && params.with === 'queue';
    let data: unknown = [];
    if (method === 'POST' && url.endsWith('/messages')) data = { ...reply, ...(asked ? { queue: queue('OPEN', [reply]) } : {}) };
    else if (method === 'PATCH') data = { ...ticket('RESOLVED'), ...(asked ? { queue: queue('RESOLVED') } : {}) };
    else if (url === 'admin/support/tickets/t1') data = details();
    else if (url === 'admin/support/tickets') data = { tickets: [ticket()], total: 1 };
    else if (url === 'admin/support/metrics') data = metrics(1);
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const settle = () => new Promise((r) => setTimeout(r, 200));
const lines = (from: number) => sent.slice(from).map((s) => s.line);

async function openTicket() {
  renderWithProviders(<SupportCenterPage defaultUserType="PATIENT" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open ticket TKT-1013' }));
  await screen.findByRole('textbox', { name: 'Reply to patient' });
  await settle();
}

async function sendReply() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Reply to patient' }), { target: { value: 'Solved' } });
  const before = sent.length;
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await settle();
  });
  return lines(before);
}

describe('Support tickets: a change is one request', () => {
  it('a reply sends only the POST, with the queue view, and shows the message from its answer', async () => {
    await openTicket();
    const after = await sendReply();
    expect(after).toEqual(['POST admin/support/tickets/t1/messages']);
    expect(sent.at(-1)!.params).toMatchObject({ with: 'queue', userType: 'PATIENT', page: 1 });
    expect(await screen.findByText('Solved')).toBeInTheDocument();
  });

  it('resolving sends only the PATCH, and the queue shows the new status from its answer', async () => {
    await openTicket();
    fireEvent.click(screen.getByRole('button', { name: 'Mark resolved' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Resolve TKT-1013' }));
    const before = sent.length;
    await act(async () => {
      fireEvent.click(dialog.getByRole('button', { name: 'Resolve ticket' }));
      await settle();
    });
    expect(lines(before)).toEqual(['PATCH admin/support/tickets/t1']);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark resolved' })).not.toBeInTheDocument());
  });

  it('loads the ticket, page and figures again when the server answers without them (an older backend)', async () => {
    withQueue = false;
    await openTicket();
    const after = await sendReply();
    expect(after[0]).toBe('POST admin/support/tickets/t1/messages');
    expect(after).toEqual(
      expect.arrayContaining(['GET admin/support/tickets/t1', 'GET admin/support/tickets', 'GET admin/support/metrics']),
    );
  });
});
