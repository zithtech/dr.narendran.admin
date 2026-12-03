import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { chatSocket } from '../../chat/services/chatSocket';
import {
  type AppNotification,
  clearAllNotifications,
  deleteNotification,
  fetchNotifications,
  fetchPreferences,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationFilters,
  type NotificationPreferences,
  updatePreferences,
} from '../api/notificationsApi';
import {
  markReadInList,
  type NotificationListData,
  prependNotification,
  removeFromList,
  unreadIdsIn,
} from '../lib/notificationCache';

export const notificationKeys = {
  all: ['notifications'] as const,
  lists: () => [...notificationKeys.all, 'list'] as const,
  list: (filters: NotificationFilters) => [...notificationKeys.lists(), filters] as const,
  unreadCount: () => [...notificationKeys.all, 'unread-count'] as const,
  preferences: () => [...notificationKeys.all, 'preferences'] as const,
};

function normalizeFilters(filters: NotificationFilters): NotificationFilters {
  const search = filters.search?.trim();
  return {
    unreadOnly: Boolean(filters.unreadOnly),
    category: filters.category ?? undefined,
    search: search?.length ? search : undefined,
  };
}

/** Apply a change to every cached list, whatever its filters. */
function updateLists(
  qc: QueryClient,
  update: (
    data: NotificationListData | undefined,
    filters: NotificationFilters,
  ) => NotificationListData | undefined,
): void {
  for (const [key, data] of qc.getQueriesData<NotificationListData>({
    queryKey: notificationKeys.lists(),
  })) {
    const filters = (key[2] ?? {}) as NotificationFilters;
    const next = update(data, filters);
    if (next !== data) qc.setQueryData(key, next);
  }
}

function adjustUnread(qc: QueryClient, delta: number | 'zero'): void {
  qc.setQueryData<number>(notificationKeys.unreadCount(), (count) =>
    delta === 'zero' ? 0 : Math.max(0, (count ?? 0) + delta),
  );
}

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: notificationKeys.unreadCount(),
    queryFn: ({ signal }) => fetchUnreadCount(signal),
    enabled,
    // The socket keeps this current; the poll is only a safety net for a
    // dropped connection.
    refetchInterval: 120_000,
  });
}

export function useNotificationList(filters: NotificationFilters, enabled = true) {
  const normalized = normalizeFilters(filters);
  return useInfiniteQuery({
    queryKey: notificationKeys.list(normalized),
    queryFn: ({ pageParam, signal }) => fetchNotifications(normalized, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled,
  });
}

/** Snapshot every list so a failed optimistic change can be rolled back. */
function snapshot(qc: QueryClient) {
  return {
    lists: qc.getQueriesData<NotificationListData>({ queryKey: notificationKeys.lists() }),
    unread: qc.getQueryData<number>(notificationKeys.unreadCount()),
  };
}

function restore(qc: QueryClient, snap: ReturnType<typeof snapshot> | undefined): void {
  if (!snap) return;
  for (const [key, data] of snap.lists) qc.setQueryData(key, data);
  qc.setQueryData(notificationKeys.unreadCount(), snap.unread);
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: notificationKeys.all });
      const snap = snapshot(qc);
      const wasUnread = snap.lists.some(([, data]) => unreadIdsIn(data, [id]) > 0);
      updateLists(qc, (data) => markReadInList(data, [id]));
      if (wasUnread) adjustUnread(qc, -1);
      return snap;
    },
    onError: (_err, _id, snap) => restore(qc, snap),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: notificationKeys.all });
      const snap = snapshot(qc);
      updateLists(qc, (data) => markReadInList(data, 'all'));
      adjustUnread(qc, 'zero');
      return snap;
    },
    onError: (_err, _v, snap) => restore(qc, snap),
  });
}

export function useDeleteNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteNotification(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: notificationKeys.all });
      const snap = snapshot(qc);
      const wasUnread = snap.lists.some(([, data]) => unreadIdsIn(data, [id]) > 0);
      updateLists(qc, (data) => removeFromList(data, [id]));
      if (wasUnread) adjustUnread(qc, -1);
      return snap;
    },
    onError: (_err, _id, snap) => restore(qc, snap),
  });
}

export function useClearAll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: clearAllNotifications,
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: notificationKeys.all });
      const snap = snapshot(qc);
      updateLists(qc, (data) => removeFromList(data, 'all'));
      adjustUnread(qc, 'zero');
      return snap;
    },
    onError: (_err, _v, snap) => restore(qc, snap),
  });
}

export function usePreferences(enabled = true) {
  return useQuery({
    queryKey: notificationKeys.preferences(),
    queryFn: ({ signal }) => fetchPreferences(signal),
    enabled,
  });
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updatePreferences,
    onMutate: async (changes) => {
      await qc.cancelQueries({ queryKey: notificationKeys.preferences() });
      const previous = qc.getQueryData<NotificationPreferences>(notificationKeys.preferences());
      if (previous) qc.setQueryData(notificationKeys.preferences(), { ...previous, ...changes });
      return previous;
    },
    onError: (_err, _changes, previous) => {
      if (previous) qc.setQueryData(notificationKeys.preferences(), previous);
    },
    onSuccess: (prefs) => qc.setQueryData(notificationKeys.preferences(), prefs),
  });
}

/**
 * Keeps every notification query in step with the server over the existing
 * chat socket. Mount once, in the signed-in layout.
 */
const AUTH_TOKEN_KEY = 'adminToken';

export function useNotificationRealtime(
  enabled: boolean,
  onNew?: (notification: AppNotification) => void,
): void {
  const qc = useQueryClient();
  const onNewRef = useRef(onNew);
  useEffect(() => {
    onNewRef.current = onNew;
  }, [onNew]);

  useEffect(() => {
    if (!enabled) return;

    const handleNew = (notification: AppNotification) => {
      if (!notification?.id) return;
      let isNew = true;
      updateLists(qc, (data, filters) => {
        if (data?.pages.some((p) => p.items.some((n) => n.id === notification.id))) isNew = false;
        return prependNotification(data, notification, filters);
      });
      if (isNew) onNewRef.current?.(notification);
    };
    const handleCount = (payload: { count?: number }) => {
      if (typeof payload?.count === 'number')
        qc.setQueryData(notificationKeys.unreadCount(), payload.count);
    };
    const handleRead = (payload: { ids?: string[] }) =>
      updateLists(qc, (data) => markReadInList(data, payload?.ids ?? []));
    const handleReadAll = () => updateLists(qc, (data) => markReadInList(data, 'all'));
    const handleDeleted = (payload: { ids?: string[] }) =>
      updateLists(qc, (data) => removeFromList(data, payload?.ids ?? []));
    const handleCleared = () => updateLists(qc, (data) => removeFromList(data, 'all'));
    // The server sends the unread count on every connect. Lists are refetched
    // only on a reconnect, to pick up anything sent while this tab was offline
    // (the first connect follows the initial fetch, so that would be a repeat).
    let connectedBefore = chatSocket.isConnected();
    const handleConnect = () => {
      if (connectedBefore) void qc.invalidateQueries({ queryKey: notificationKeys.lists() });
      connectedBefore = true;
    };

    // A sleeping laptop or a dropped network can leave the socket stopped;
    // revive it when the tab is looked at again or the network returns.
    // connect() is a no-op while the socket is connected or retrying.
    const revive = () => {
      if (document.visibilityState === 'visible') chatSocket.connect();
    };
    // The session token is shared by every tab. When another tab signs in or
    // out, follow it so this tab's socket and cached notifications belong to
    // the same account its API calls now use.
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== AUTH_TOKEN_KEY) return;
      if (e.newValue === e.oldValue && e.key !== null) return;
      if (localStorage.getItem(AUTH_TOKEN_KEY)) {
        chatSocket.connect();
        void qc.invalidateQueries({ queryKey: notificationKeys.all });
      } else {
        chatSocket.disconnect();
        qc.removeQueries({ queryKey: notificationKeys.all });
      }
    };
    document.addEventListener('visibilitychange', revive);
    window.addEventListener('online', revive);
    window.addEventListener('storage', handleStorage);

    const handlers: [string, (...args: never[]) => void][] = [
      ['notification:new', handleNew],
      ['notification:unread_count', handleCount],
      ['notification:read', handleRead],
      ['notification:read_all', handleReadAll],
      ['notification:deleted', handleDeleted],
      ['notification:cleared', handleCleared],
      ['connect', handleConnect],
    ];
    for (const [event, handler] of handlers)
      chatSocket.on(event, handler as (...args: unknown[]) => void);
    chatSocket.connect();

    return () => {
      for (const [event, handler] of handlers)
        chatSocket.off(event, handler as (...args: unknown[]) => void);
      document.removeEventListener('visibilitychange', revive);
      window.removeEventListener('online', revive);
      window.removeEventListener('storage', handleStorage);
    };
  }, [enabled, qc]);
}
