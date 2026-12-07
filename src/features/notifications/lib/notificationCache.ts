import type { InfiniteData } from '@tanstack/react-query';

import type {
  AppNotification,
  NotificationFilters,
  NotificationPage,
} from '../api/notificationsApi';

/**
 * Pure updates to a cached notification list. The same change can arrive
 * twice (from this tab's own request and from the socket event it triggers,
 * or from two tabs), so every function here is idempotent.
 */

export type NotificationListData = InfiniteData<NotificationPage, number>;

/** Whether a notification belongs in a list with these filters (mirrors the server's filters). */
export function matchesFilters(n: AppNotification, filters: NotificationFilters): boolean {
  if (filters.unreadOnly && n.isRead) return false;
  if (filters.category && n.category && n.category !== filters.category) return false;
  const search = filters.search?.trim().toLowerCase();
  if (search) {
    const haystack = `${n.title} ${n.body}`.toLowerCase();
    if (!haystack.includes(search)) return false;
  }
  return true;
}

function hasId(data: NotificationListData, id: string): boolean {
  return data.pages.some((p) => p.items.some((n) => n.id === id));
}

/** Put a new notification at the top, once. */
export function prependNotification(
  data: NotificationListData | undefined,
  notification: AppNotification,
  filters: NotificationFilters,
): NotificationListData | undefined {
  if (!data || data.pages.length === 0) return data;
  if (hasId(data, notification.id) || !matchesFilters(notification, filters)) return data;
  const [first, ...rest] = data.pages;
  return {
    ...data,
    pages: [
      { ...first!, items: [notification, ...first!.items], total: first!.total + 1 },
      ...rest.map((p) => ({ ...p, total: p.total + 1 })),
    ],
  };
}

/** Mark the given ids (or everything, with 'all') as read. */
export function markReadInList(
  data: NotificationListData | undefined,
  ids: readonly string[] | 'all',
  readAt: string = new Date().toISOString(),
): NotificationListData | undefined {
  if (!data) return data;
  const target = ids === 'all' ? null : new Set(ids);
  let changed = false;
  const pages = data.pages.map((p) => ({
    ...p,
    items: p.items.map((n) => {
      if (n.isRead || (target && !target.has(n.id))) return n;
      changed = true;
      return { ...n, isRead: true, readAt };
    }),
  }));
  return changed ? { ...data, pages } : data;
}

/** Remove the given ids (or everything, with 'all'). */
export function removeFromList(
  data: NotificationListData | undefined,
  ids: readonly string[] | 'all',
): NotificationListData | undefined {
  if (!data) return data;
  if (ids === 'all') {
    return {
      ...data,
      pages: data.pages.slice(0, 1).map((p) => ({ ...p, items: [], total: 0, totalPages: 0 })),
      pageParams: data.pageParams.slice(0, 1),
    };
  }
  const target = new Set(ids);
  let removed = 0;
  const pages = data.pages.map((p) => {
    const items = p.items.filter((n) => !target.has(n.id));
    removed += p.items.length - items.length;
    return { ...p, items };
  });
  if (removed === 0) return data;
  return { ...data, pages: pages.map((p) => ({ ...p, total: Math.max(0, p.total - removed) })) };
}

/** Unread items in a cached list, for adjusting the badge optimistically. */
export function unreadIdsIn(
  data: NotificationListData | undefined,
  ids: readonly string[],
): number {
  if (!data) return 0;
  const target = new Set(ids);
  return data.pages.reduce(
    (sum, p) => sum + p.items.filter((n) => target.has(n.id) && !n.isRead).length,
    0,
  );
}
