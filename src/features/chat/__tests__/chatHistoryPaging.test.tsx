import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '../api/chatApi';
import { ChatConversationView } from '../components/ChatConversationView';
import { chatSocket } from '../services/chatSocket';
import type { ChatMessage, ChatMessagePage, ChatRecipient } from '../types/chat';
import { mergeOlderMessages } from '../utils/messageHistory';

vi.mock('../../../context/PermissionContext', () => ({
  usePermission: () => ({ canDelete: () => true }),
}));
vi.mock('../api/chatApi', () => ({
  chatApi: { getMessagePage: vi.fn(), getOrCreateConversation: vi.fn(), markAsRead: vi.fn() },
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

const msg = (n: number): ChatMessage => ({
  id: `m${n}`,
  conversation_id: 'c1',
  sender_id: 'p1',
  sender_type: 'PATIENT',
  message: `message ${n}`,
  status: 'SENT',
  created_at: new Date(Date.UTC(2026, 0, 1, 10, n)).toISOString(),
});
const page = (from: number, to: number, hasMore: boolean): ChatMessagePage => ({
  messages: Array.from({ length: to - from + 1 }, (_, i) => msg(from + i)),
  hasMore,
});
const recipient: ChatRecipient = { id: 'p1', name: 'Pat', role: 'PATIENT' };
const getPage = vi.mocked(chatApi.getMessagePage);
const onFollowingChange = vi.fn();
const onMessagesRead = vi.fn();
const view = (conversationId: string | null = 'c1') => (
  <ChatConversationView
    recipient={recipient}
    conversationId={conversationId}
    onFollowingChange={onFollowingChange}
    onMessagesRead={onMessagesRead}
  />
);
const shown = () => screen.getAllByText(/^message \d+$/).map((e) => e.textContent);
const loadButton = () => screen.findByRole('button', { name: 'Load Previous Messages' });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe('loading previous messages', () => {
  it('loads only the latest page, then older ones per click, until there are none', async () => {
    getPage.mockResolvedValueOnce(page(5, 6, true)).mockResolvedValueOnce(page(3, 5, false));
    render(view());
    const button = await loadButton();
    expect(getPage).toHaveBeenCalledTimes(1);
    expect(getPage).toHaveBeenCalledWith('c1');

    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: /Loading previous/ })).toBeDisabled();
    await screen.findByText('message 3');
    expect(getPage).toHaveBeenCalledTimes(2);
    expect(getPage).toHaveBeenLastCalledWith('c1', { before: 'm5' });
    expect(shown()).toEqual(['message 3', 'message 4', 'message 5', 'message 6']);
    expect(screen.queryByRole('button', { name: /previous/i })).not.toBeInTheDocument();
  });

  it('keeps the messages when a page fails, and can be tried again', async () => {
    getPage
      .mockResolvedValueOnce(page(5, 6, true))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(page(4, 4, false));
    render(view());
    fireEvent.click(await loadButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load previous/i);
    expect(shown()).toEqual(['message 5', 'message 6']);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('message 4');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps live messages and read receipts working while a page loads', async () => {
    let answer!: (p: ChatMessagePage) => void;
    getPage
      .mockResolvedValueOnce(page(5, 6, true))
      .mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    render(view());
    fireEvent.click(await loadButton());
    const onMessage = vi.mocked(chatSocket.on).mock.calls.filter(([e]) => e === 'chat:message').at(-1)![1];
    act(() => { onMessage(msg(7)); });
    await act(async () => { answer(page(3, 4, true)); await Promise.resolve(); });
    expect(shown()).toEqual([3, 4, 5, 6, 7].map((n) => `message ${n}`));
  });

  it('ignores a page that arrives after another chat was opened', async () => {
    let answer!: (p: ChatMessagePage) => void;
    getPage
      .mockResolvedValueOnce(page(5, 6, true))
      .mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }))
      .mockResolvedValueOnce(page(20, 21, false));
    const { rerender } = render(view());
    fireEvent.click(await loadButton());
    rerender(view('c2'));
    await screen.findByText('message 20');
    await act(async () => { answer(page(3, 4, true)); await Promise.resolve(); });
    expect(shown()).toEqual(['message 20', 'message 21']);
  });

  it('does not offer messages from before the chat was cleared', async () => {
    localStorage.setItem('chat_cleared_at_c1', msg(5).created_at!);
    getPage.mockResolvedValueOnce(page(5, 6, true));
    render(view());
    await screen.findByText('message 6');
    expect(shown()).toEqual(['message 6']);
    expect(screen.queryByRole('button', { name: /previous/i })).not.toBeInTheDocument();
  });

  it('loads a conversation it just created only once', async () => {
    vi.mocked(chatApi.getOrCreateConversation).mockResolvedValue({ id: 'c9' } as never);
    getPage.mockResolvedValue(page(1, 1, false));
    const { rerender } = render(view(null));
    await screen.findByText('message 1');
    rerender(view('c9'));
    await waitFor(() => expect(screen.getByText('message 1')).toBeInTheDocument());
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it('merges around a single older search result without moving unsent messages', () => {
    const temp = { ...msg(0), id: 'temp-1' };
    const merged = mergeOlderMessages([msg(1), msg(5), msg(6), temp], [msg(3), msg(4), msg(5)]);
    expect(merged.map((m) => m.id)).toEqual(['m1', 'm3', 'm4', 'm5', 'm6', 'temp-1']);
  });
});

describe('a message arriving while reading further up', () => {
  const scrollTo = (top: number) => {
    const area = screen.getByTestId('chat-history');
    Object.defineProperty(area, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(area, 'clientHeight', { value: 500, configurable: true });
    area.scrollTop = top;
    fireEvent.scroll(area);
  };
  const receive = (m: ChatMessage) => {
    const onMessage = vi.mocked(chatSocket.on).mock.calls.filter(([e]) => e === 'chat:message').at(-1)![1];
    act(() => { onMessage(m); });
  };
  const newButton = () => screen.queryByRole('button', { name: /new message/i });
  const open = async () => {
    getPage.mockResolvedValueOnce(page(5, 6, false));
    render(view());
    await screen.findByText('message 6');
    await act(() => new Promise((resolve) => { setTimeout(resolve, 80); }));
    vi.mocked(chatApi.markAsRead).mockClear();
    vi.mocked(window.HTMLElement.prototype.scrollIntoView).mockClear();
  };

  it('stays put, counts the messages, and marks them read once the button is used', async () => {
    await open();
    scrollTo(1500);
    scrollTo(300);
    receive(msg(7));
    expect(newButton()).toHaveTextContent('New message');
    receive(msg(8));
    receive(msg(8));
    receive({ ...msg(9), id: 'mine', sender_id: 'me' });
    expect(newButton()).toHaveTextContent('2 new messages');
    await act(() => new Promise((resolve) => { setTimeout(resolve, 60); }));
    expect(window.HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(chatApi.markAsRead).not.toHaveBeenCalled();

    fireEvent.click(newButton()!);
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
    expect(chatApi.markAsRead).toHaveBeenCalledExactlyOnceWith('c1');
    expect(newButton()).not.toBeInTheDocument();
  });

  it('tells the chat list when messages stay unread and when they are read', async () => {
    await open();
    expect(onMessagesRead).toHaveBeenCalledWith('c1');
    onMessagesRead.mockClear();
    scrollTo(1500);
    scrollTo(300);
    expect(onFollowingChange).toHaveBeenLastCalledWith(false);
    receive(msg(7));
    expect(onMessagesRead).not.toHaveBeenCalled();
    scrollTo(1480);
    expect(onFollowingChange).toHaveBeenLastCalledWith(true);
    expect(onMessagesRead).toHaveBeenCalledExactlyOnceWith('c1');
  });

  it.each([true, false])('forgets a waiting message once it is deleted (for everyone: %s)', async (deleteForEveryone) => {
    await open();
    scrollTo(1500);
    scrollTo(300);
    receive(msg(7));
    receive(msg(8));
    const onDeleted = vi.mocked(chatSocket.on).mock.calls.filter(([e]) => e === 'chat:message:deleted').at(-1)![1];
    act(() => { onDeleted({ conversationId: 'c1', messageId: 'm7', deleteForEveryone }); });
    expect(newButton()).toHaveTextContent('New message');
    act(() => { onDeleted({ conversationId: 'c1', messageId: 'm8', deleteForEveryone }); });
    expect(newButton()).not.toBeInTheDocument();
  });

  it('also clears when the user scrolls down to the end', async () => {
    await open();
    scrollTo(1500);
    scrollTo(300);
    receive(msg(7));
    scrollTo(900);
    expect(newButton()).toBeInTheDocument();
    scrollTo(1480);
    expect(newButton()).not.toBeInTheDocument();
    expect(chatApi.markAsRead).toHaveBeenCalledTimes(1);
  });

  it('still follows new messages at the end of the chat', async () => {
    await open();
    scrollTo(1500);
    receive(msg(7));
    expect(newButton()).not.toBeInTheDocument();
    expect(chatApi.markAsRead).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled());
  });
});
