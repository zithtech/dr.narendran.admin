import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminSupportApi } from '../features/support/api/adminSupportApi';
import { articleStats, NO_TICKET_COUNTS, ticketStats } from '../features/support/lib/supportStats';
import { SupportCenterPage } from '../features/support/pages/SupportCenterPage';
import type { SupportKnowledgeArticle, SupportTicket } from '../features/support/types/support';
import api from '../utils/api';
import { figures, withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../features/support/api/adminSupportApi', () => ({
  adminSupportApi: {
    getMetrics: vi.fn(),
    getAgents: vi.fn(),
    getTickets: vi.fn(),
    getTicketDetails: vi.fn(),
    assignTicket: vi.fn(),
    deleteArticle: vi.fn(),
    updateArticle: vi.fn(),
  },
}));
const allowed = vi.hoisted(() => ({ update: true }));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => allowed.update,
    canDelete: () => allowed.update,
    canManage: () => true,
  }),
}));

const mocked = vi.mocked(adminSupportApi);
const created_at = '2026-12-03T00:00:00.000Z';

const ticket: SupportTicket = {
  id: 't1',
  ticket_number: '#DOC-1001',
  user_id: 'u1',
  user_type: 'DOCTOR',
  user_name: 'Demo Doctor',
  subject: 'Slots are missing',
  category: 'SCHEDULE_AVAILABILITY',
  priority: 'HIGH',
  status: 'OPEN',
  // Assigned to someone who is no longer among the active agents.
  assigned_to: 'gone',
  assigned_agent_name: 'Former Agent',
  latest_message: 'Please check the calendar',
  created_at,
  updated_at: created_at,
};

const article = (id: string, more: Partial<SupportKnowledgeArticle>): SupportKnowledgeArticle => ({
  id,
  title: `Article ${id}`,
  slug: `article-${id}`,
  category: 'APPOINTMENTS',
  content: 'Text',
  keywords: [],
  is_faq: false,
  status: 'PUBLISHED',
  helpful_count: 0,
  unhelpful_count: 0,
  created_at,
  updated_at: created_at,
  ...more,
});
const articles = [
  article('a', { is_faq: true, helpful_count: 3, unhelpful_count: 1, keywords: ['slots'] }),
  article('b', { status: 'DRAFT' }),
  article('c', { status: 'ARCHIVED' }),
];

type Article = (typeof articles)[number];
const ARTICLE_TABS = {
  FAQ: (a: Article) => a.is_faq,
  DRAFT: (a: Article) => a.status === 'DRAFT',
};
const articleRequests = () =>
  vi.mocked(api.get).mock.calls.filter(([url]) => url === 'admin/support/articles').length;

/** The last request for a page of the list (the count request asks for one row). */
const lastQuery = () =>
  mocked.getTickets.mock.calls.map(([params]) => params).findLast((p) => p?.limit !== 1);

const openList = async () => {
  renderWithProviders(<SupportCenterPage defaultUserType="DOCTOR" />);
  await screen.findByText('Slots are missing');
};

const openArticles = async () => {
  renderWithProviders(<SupportCenterPage defaultUserType="PATIENT" />);
  fireEvent.click(screen.getByRole('button', { name: 'Knowledge Base & FAQs' }));
  await screen.findByText('Article a');
};

const stat = (label: string) =>
  within(screen.getByRole('list', { name: /summary$/ }))
    .getByText(label)
    .closest('li')!;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  allowed.update = true;
  mocked.getMetrics.mockResolvedValue({
    totalOpenTickets: 6,
    inProgressTickets: 3,
    unassignedTickets: 2,
    awaitingDoctorResponse: 4,
    awaitingPatientResponse: 1,
    resolvedToday: 5,
  });
  mocked.getAgents.mockResolvedValue([
    { id: 'agent-1', name: 'Demo Agent', username: 'demo', role: 'SUPPORT', status: 'ACTIVE' },
  ]);
  mocked.getTickets.mockResolvedValue({ tickets: [ticket], total: 24 });
  mocked.getTicketDetails.mockReturnValue(new Promise(() => undefined));
  mocked.assignTicket.mockResolvedValue(ticket);
  vi.spyOn(api, 'get').mockImplementation(
    withPaging(() => Promise.resolve({ data: { articles } }), {
      'admin/support/articles': { tabs: ARTICLE_TABS },
    }),
  );
  mocked.deleteArticle.mockResolvedValue({ success: true });
});

describe('support tickets', () => {
  it('lists the tickets of the page with their last message and number', async () => {
    await openList();
    expect(lastQuery()).toMatchObject({ userType: 'DOCTOR', page: 1 });
    expect(screen.getByText('Dr. Demo Doctor')).toBeInTheDocument();
    expect(screen.getByText('DOC-1001')).toBeInTheDocument();
    expect(screen.getByText('Schedule & Slots · Please check the calendar')).toBeInTheDocument();
    await waitFor(() => expect(stat('Total tickets')).toHaveTextContent('24'));
    expect(stat('Open tickets')).toHaveTextContent('25% of tickets');
    expect(stat('Awaiting doctor')).toHaveTextContent('4');
  });

  it('filters by status from a stats card, and shows everything again on a second click', async () => {
    await openList();
    const card = () => within(stat('In progress')).getByRole('button');
    fireEvent.click(card());
    await waitFor(() => expect(lastQuery()).toMatchObject({ status: 'IN_PROGRESS', page: 1 }));
    fireEvent.click(card());
    await waitFor(() => expect(lastQuery()?.status).toBeUndefined());
  });

  it('searches a ticket number without its "#"', async () => {
    await openList();
    fireEvent.change(screen.getByPlaceholderText(/Search ticket #/), {
      target: { value: '#DOC-1001' },
    });
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: 'DOC-1001' }));
  });

  it('keeps showing an agent who is no longer active, and assigns another one', async () => {
    await openList();
    const select = await screen.findByRole('combobox', { name: 'Agent for ticket DOC-1001' });
    expect(select).toHaveDisplayValue('Former Agent');
    await within(select).findByRole('option', { name: 'Demo Agent' });
    const before = mocked.getTickets.mock.calls.length;
    fireEvent.change(select, { target: { value: 'agent-1' } });
    await waitFor(() =>
      // With the queue's view: the answer can bring the page and figures.
      expect(mocked.assignTicket).toHaveBeenCalledWith(
        't1',
        'agent-1',
        expect.objectContaining({ with: 'queue' }),
      ),
    );
    await waitFor(() => expect(mocked.getTickets.mock.calls.length).toBeGreaterThan(before));
    // Choosing an agent must not open the ticket.
    expect(mocked.getTicketDetails).not.toHaveBeenCalled();
  });

  it('picks an agent from the themed menu without opening the ticket', async () => {
    await openList();
    const select = await screen.findByRole('combobox', { name: 'Agent for ticket DOC-1001' });
    const trigger = select.parentElement!.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!;
    fireEvent.click(trigger);
    const menu = await screen.findByRole('listbox');
    fireEvent.click(within(menu).getByRole('option', { name: /Demo Agent/ }));
    await waitFor(() =>
      // With the queue's view: the answer can bring the page and figures.
      expect(mocked.assignTicket).toHaveBeenCalledWith(
        't1',
        'agent-1',
        expect.objectContaining({ with: 'queue' }),
      ),
    );
    expect(mocked.getTicketDetails).not.toHaveBeenCalled();
  });

  it('shows the agent as plain text without update permission', async () => {
    allowed.update = false;
    await openList();
    expect(screen.getByText('Former Agent')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Agent for ticket/ })).not.toBeInTheDocument();
  });

  it('opens the ticket drawer from the row button', async () => {
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Open ticket DOC-1001' }));
    await waitFor(() => expect(mocked.getTicketDetails).toHaveBeenCalledWith('t1'));
  });

  it('opens the ticket a notification links to', async () => {
    renderWithProviders(<SupportCenterPage defaultUserType="DOCTOR" />, {
      initialEntries: ['/doctor-support?ticketId=t1'],
    });
    await waitFor(() => expect(mocked.getTicketDetails).toHaveBeenCalledWith('t1'));
  });

  it('starts afresh for the other audience', async () => {
    await openList();
    fireEvent.click(within(stat('Open tickets')).getByRole('button'));
    await waitFor(() => expect(lastQuery()?.status).toBe('OPEN'));
    fireEvent.click(screen.getByRole('button', { name: 'All Tickets' }));
    await waitFor(() => expect(lastQuery()?.page).toBe(1));
    await waitFor(() => expect(lastQuery()?.userType).toBeUndefined());
    expect(lastQuery()?.status).toBeUndefined();
    expect(await screen.findByText('4 doctor, 1 patient')).toBeInTheDocument();
  });

  it('reports a list that cannot be loaded', async () => {
    mocked.getTickets.mockRejectedValue(new Error('Server is down'));
    renderWithProviders(<SupportCenterPage defaultUserType="DOCTOR" />);
    expect(await screen.findByText(/Server is down/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Knowledge Base & FAQs' })).toBeInTheDocument();
  });
});

describe('knowledge base', () => {
  it('filters the articles from the stats cards', async () => {
    await openArticles();
    fireEvent.click(within(stat('Drafts')).getByRole('button'));
    await waitFor(() => expect(screen.queryByText('Article a')).not.toBeInTheDocument());
    expect(await screen.findByText('Article b')).toBeInTheDocument();
    fireEvent.click(within(stat('FAQ cards')).getByRole('button'));
    expect(await screen.findByText('Article a')).toBeInTheDocument();
    expect(screen.queryByText('Article b')).not.toBeInTheDocument();
  });

  it('shows an article from its name, and leads on to the form', async () => {
    await openArticles();
    fireEvent.click(screen.getByText('Article a'));
    let drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveClass('sd-drawer');
    expect(within(drawer).getByText('Text')).toBeInTheDocument();
    expect(within(drawer).getByText('slots')).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Edit article' }));

    drawer = await screen.findByRole('dialog');
    const title = within(drawer).getByLabelText(/^Article title/);
    expect(title).toHaveValue('Article a');
    fireEvent.change(title, { target: { value: ' ' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Update article' }));
    expect(within(drawer).getByRole('alert')).toHaveTextContent('Article title is required.');
    expect(mocked.updateArticle).not.toHaveBeenCalled();
    fireEvent.change(title, { target: { value: 'Article z' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Update article' }));
    await waitFor(() =>
      expect(mocked.updateArticle).toHaveBeenCalledWith(
        'a',
        expect.objectContaining({ title: 'Article z', slug: 'article-a', keywords: ['slots'] }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('lays an article out in the section drawer and deletes it from there', async () => {
    await openArticles();
    fireEvent.click(screen.getByText('Article b'));
    const drawer = await screen.findByRole('dialog', { name: 'Article b' });
    const menu = within(drawer).getByRole('navigation', { name: 'Knowledge article sections' });
    expect(within(menu).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Article text',
      'Keywords0',
      'Feedback',
      'Record',
    ]);
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('2 items need attention');
    expect(bar).toHaveTextContent('Draft: not shown to users yet');
    expect(bar).toHaveTextContent('No keywords');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('button', { name: 'Delete Article' });
    await act(async () => {
      fireEvent.click(confirm);
      await Promise.resolve();
    });
    await waitFor(() => expect(mocked.deleteArticle).toHaveBeenCalledWith('b'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Article b' })).toBeNull());
  });

  it('deletes an article after confirming, and reloads the list', async () => {
    await openArticles();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Article a' }));
    const confirm = await screen.findByRole('button', { name: 'Delete Article' });
    await act(async () => {
      fireEvent.click(confirm);
      await Promise.resolve();
    });
    await waitFor(() => expect(mocked.deleteArticle).toHaveBeenCalledWith('a'));
    await waitFor(() => expect(articleRequests()).toBe(2));
  });

  it('hides the edit and delete buttons without permission', async () => {
    allowed.update = false;
    await openArticles();
    expect(screen.queryByRole('button', { name: 'Edit Article a' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Article a' })).not.toBeInTheDocument();
  });
});

describe('support figures', () => {
  it('shows unknown ticket figures as unknown, not as zero', () => {
    const items = ticketStats(NO_TICKET_COUNTS, 'ALL', '', vi.fn());
    expect(items).toHaveLength(6);
    expect(items.every((i) => i.value === null)).toBe(true);
    expect(items.find((i) => i.id === 'waiting')?.note).toBe('Not available');
  });

  it('counts articles and ratings', () => {
    const list = figures(
      3,
      { tab: { FAQ: 1, PUBLISHED: 1, DRAFT: 1, ARCHIVED: 1 } },
      { helpful: 3, notHelpful: 1 },
    );
    const items = articleStats(list, '', vi.fn());
    expect(items.map((i) => i.value)).toEqual([3, 1, 1, 1, 1, 3]);
    expect(items.at(-1)?.note).toBe('75% of 4 ratings');
    expect(articleStats(figures(0), '', vi.fn()).at(-1)?.note).toBe('No ratings yet');
  });
});
