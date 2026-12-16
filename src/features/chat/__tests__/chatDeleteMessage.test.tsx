import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '../api/chatApi';
import { ChatConversationView } from '../components/ChatConversationView';
import { chatSocket } from '../services/chatSocket';
import type { ChatMessage, ChatRecipient } from '../types/chat';
import { settleSentMessage } from '../utils/messageHistory';

const permission = vi.hoisted(() => ({ canDelete: true }));
vi.mock('../../../context/PermissionContext', () => ({
  usePermission: () => ({ canDelete: () => permission.canDelete }),
}));
vi.mock('../api/chatApi', () => ({
  chatApi: { getMessagePage: vi.fn(), markAsRead: vi.fn(), deleteMessage: vi.fn() },
}));
vi.mock('../services/chatSocket', () => ({
  chatSocket: {
    connect: vi.fn(),
    joinConversation: vi.fn(),
    leaveConversation: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  },
}));

const msg = (id: string, sender: string): ChatMessage => ({
  id,
  conversation_id: 'c1',
  sender_id: sender,
  message: `text ${id}`,
  created_at: '2026-01-01T10:00:00Z',
});
const recipient: ChatRecipient = { id: 'p1', name: 'Pat', role: 'PATIENT' };
const onMessageDeleted = vi.fn();
const open = async (role = 'ADMIN') => {
  render(
    <ChatConversationView
      recipient={recipient}
      conversationId="c1"
      currentUserId="admin1"
      currentUserRole={role}
      onMessageDeleted={onMessageDeleted}
    />,
  );
  await screen.findByText('text mine');
};
const deleteButtons = () => screen.queryAllByRole('button', { name: /^Delete message sent/ });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  permission.canDelete = true;
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(chatApi.getMessagePage).mockResolvedValue({
    messages: [msg('theirs', 'p1'), msg('mine', 'admin1')],
    hasMore: false,
  });
});

describe('deleting a chat message', () => {
  it('for everyone: leaves a placeholder', async () => {
    await open();
    fireEvent.click(deleteButtons()[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Delete for everyone' }));
    expect(await screen.findByText('This message was deleted')).toBeInTheDocument();
    expect(chatApi.deleteMessage).toHaveBeenCalledExactlyOnceWith('c1', 'mine', 'FOR_EVERYONE');
    expect(screen.queryByText('text mine')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onMessageDeleted).toHaveBeenCalled();
  });

  it("for me: removes it, and is the only choice for someone else's message", async () => {
    await open();
    fireEvent.click(deleteButtons()[0]!);
    expect(screen.queryByRole('button', { name: 'Delete for everyone' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete for me' }));
    await waitFor(() => expect(screen.queryByText('text theirs')).not.toBeInTheDocument());
    expect(chatApi.deleteMessage).toHaveBeenCalledWith('c1', 'theirs', 'FOR_ME');
    expect(screen.queryByText('This message was deleted')).not.toBeInTheDocument();
  });

  it('keeps the message and says so when deleting fails', async () => {
    vi.mocked(chatApi.deleteMessage).mockRejectedValue(new Error('offline'));
    await open();
    fireEvent.click(deleteButtons()[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Delete for me' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't delete/i);
    expect(screen.getByText('text mine')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a deletion made by the other person', async () => {
    await open();
    const onDeleted = vi.mocked(chatSocket.on).mock.calls.find(([e]) => e === 'chat:message:deleted')![1];
    act(() => { onDeleted({ conversationId: 'c1', messageId: 'theirs', deleteForEveryone: true }); });
    expect(screen.getByText('This message was deleted')).toBeInTheDocument();
  });

  it('is not offered without delete permission', async () => {
    permission.canDelete = false;
    await open('STAFF');
    expect(deleteButtons()).toHaveLength(0);
  });

  it('shows a sent message once when the server announces it before confirming it', () => {
    const temp = msg('temp-1', 'admin1');
    const saved = msg('m9', 'admin1');
    expect(settleSentMessage([temp, saved], 'temp-1', saved).map((m) => m.id)).toEqual(['m9']);
    expect(settleSentMessage([saved], 'temp-1', saved).map((m) => m.id)).toEqual(['m9']);
  });
});
