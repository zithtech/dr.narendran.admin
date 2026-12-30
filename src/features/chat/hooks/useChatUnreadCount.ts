import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { CHAT_READ_EVENT, chatApi } from '../api/chatApi';
import { chatSocket } from '../services/chatSocket';

const KEY = ['chat', 'unread-count'] as const;

/** Anything that can change how many messages are waiting. */
const SOCKET_EVENTS = ['chat:message', 'chat:message:deleted', 'chat:message:read', 'chat:joined'];

/** The server announces one message several times; those count as one refresh. */
const REFRESH_DELAY_MS = 500;

/** A tab hidden at least this long checks again when it is shown (e.g. chats read elsewhere). */
const HIDDEN_RECHECK_MS = 60_000;

/**
 * Unread chat messages of the signed-in user, across all conversations.
 * The socket itself is opened by useNotificationRealtime in the same layout.
 */
export function useChatUnreadCount(enabled: boolean): number {
  const qc = useQueryClient();
  const { data } = useQuery({
    // Per account, so signing in as someone else never shows the previous count.
    queryKey: [...KEY, localStorage.getItem('adminUserId')],
    queryFn: ({ signal }) => chatApi.getUnreadCount(signal),
    enabled,
    // No timer: the socket says when the count changes (below).
  });

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void qc.invalidateQueries({ queryKey: KEY }), REFRESH_DELAY_MS);
    };
    // After a reconnect, messages may have come while the socket was down. The first
    // connect follows the first load, so it would only repeat it.
    let connectedBefore = chatSocket.isConnected();
    const handleConnect = () => {
      if (connectedBefore) refresh();
      connectedBefore = true;
    };
    let hiddenAt: number | null = null;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null && Date.now() - hiddenAt >= HIDDEN_RECHECK_MS) {
        hiddenAt = null;
        refresh();
      }
    };
    for (const event of SOCKET_EVENTS) chatSocket.on(event, refresh);
    chatSocket.on('connect', handleConnect);
    window.addEventListener(CHAT_READ_EVENT, refresh);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearTimeout(timer);
      for (const event of SOCKET_EVENTS) chatSocket.off(event, refresh);
      chatSocket.off('connect', handleConnect);
      window.removeEventListener(CHAT_READ_EVENT, refresh);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, qc]);

  return enabled ? (data ?? 0) : 0;
}
