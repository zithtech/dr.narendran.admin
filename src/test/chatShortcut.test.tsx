import { act, fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SidebarLayout from '../components/SidebarLayout';
import { CHAT_READ_EVENT } from '../features/chat/api/chatApi';
import { chatSocket } from '../features/chat/services/chatSocket';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const access = vi.hoisted(() => ({ admin: true }));
vi.mock('../context/PermissionContext', async (original) => ({
  ...(await original<typeof import('../context/PermissionContext')>()),
  usePermission: () => ({
    canView: (slug: string) => access.admin || slug === 'DOCTORS',
    isSystemAdmin: access.admin,
    permissions: access.admin ? {} : { DOCTORS: { can_read: true } },
    roleName: access.admin ? 'SUPER_ADMIN' : 'STAFF',
  }),
}));
vi.mock('../utils/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: {} }) } }));

const renderLayout = () =>
  renderWithProviders(
    <Routes>
      <Route path="/" element={<SidebarLayout />}>
        <Route path="doctors" element={<p>Doctors page</p>} />
        <Route path="support/chat" element={<p>Chat page</p>} />
      </Route>
    </Routes>,
    { initialEntries: ['/doctors'] },
  );

describe('Chat shortcut in the top bar', () => {
  beforeEach(() => {
    access.admin = true;
  });

  it('opens the chat page and is marked while it is open', async () => {
    renderLayout();
    const button = screen.getByRole('button', { name: 'Open chat' });
    expect(button).not.toHaveAttribute('aria-current');
    fireEvent.click(button);
    expect(await screen.findByText('Chat page')).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-current', 'page');
  });

  it('shows the unread messages of all conversations and follows new and read ones', async () => {
    let counts = [2, 3];
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        // The badge asks the count alone (GET chat/unread-count), not the conversations.
        data:
          url === 'chat/unread-count'
            ? { success: true, data: { count: counts.reduce((sum, n) => sum + n, 0) } }
            : {},
      }),
    );
    const on = vi.spyOn(chatSocket, 'on');
    renderLayout();
    expect(await screen.findByRole('button', { name: 'Open chat, 5 unread' })).toBeInTheDocument();

    counts = [2, 4];
    act(() => {
      for (const [event, handler] of on.mock.calls) if (event === 'chat:message') handler({});
    });
    expect(
      await screen.findByRole('button', { name: 'Open chat, 6 unread' }, { timeout: 3000 }),
    ).toBeInTheDocument();

    counts = [0, 0];
    act(() => void window.dispatchEvent(new Event(CHAT_READ_EVENT)));
    expect(
      await screen.findByRole('button', { name: 'Open chat' }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('is left out for someone without access to chat', () => {
    access.admin = false;
    renderLayout();
    expect(screen.getByText('Doctors page')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open chat/ })).not.toBeInTheDocument();
  });
});
