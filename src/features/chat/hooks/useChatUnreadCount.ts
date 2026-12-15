import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { CHAT_READ_EVENT, chatApi } from '../api/chatApi';
import { chatSocket } from '../services/chatSocket';

const KEY = ['chat', 'unread-count'] as const;

/** Anything that can change how many messages are waiting. */
const SOCKET_EVENTS = [
  'chat:message',
  'chat:message:deleted',
  'chat:message:read',
  'chat:joined',
  'connect',
];

/** The server announces one message several times; those count as one refresh. */
const REFRESH_DELAY_MS = 500;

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
    // A safety net for a dropped connection, and for chats read in another tab.
    refetchInterval: 120_000,
  });

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void qc.invalidateQueries({ queryKey: KEY }), REFRESH_DELAY_MS);
    };
    for (const event of SOCKET_EVENTS) chatSocket.on(event, refresh);
    window.addEventListener(CHAT_READ_EVENT, refresh);
    return () => {
      clearTimeout(timer);
      for (const event of SOCKET_EVENTS) chatSocket.off(event, refresh);
      window.removeEventListener(CHAT_READ_EVENT, refresh);
    };
  }, [enabled, qc]);

  return enabled ? (data ?? 0) : 0;
}
