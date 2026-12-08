import api from '../../../utils/api';

/**
 * Client for /api/notifications on the admin backend. Every endpoint only
 * ever touches the signed-in user's own notifications.
 */

export const NOTIFICATION_CATEGORIES = [
  'appointments',
  'reminders',
  'prescriptions',
  'records',
  'chat',
  'announcements',
  'system',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** Categories a user can switch off; `system` always stays on. */
export const OPTIONAL_CATEGORIES = NOTIFICATION_CATEGORIES.filter(
  (c): c is Exclude<NotificationCategory, 'system'> => c !== 'system',
);

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  appointments: 'Appointments',
  reminders: 'Reminders',
  prescriptions: 'Prescriptions',
  records: 'Lab & records',
  chat: 'Chat',
  announcements: 'Announcements',
  system: 'Account & system',
};

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  route: string | null;
  data: Record<string, unknown> | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  category?: string;
}

export interface NotificationPage {
  items: AppNotification[];
  total: number;
  page: number;
  totalPages: number;
}

export interface NotificationFilters {
  unreadOnly?: boolean;
  category?: NotificationCategory | undefined;
  search?: string | undefined;
}

export type NotificationPreferences = Record<NotificationCategory, boolean>;

export interface NotificationDestination {
  notificationId: string;
  route: string | null;
  entityType: string | null;
  entityId: string | null;
  data: Record<string, unknown> | null;
}

export const PAGE_SIZE = 20;

interface ListResponse {
  data: AppNotification[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export async function fetchNotifications(
  filters: NotificationFilters,
  page: number,
  signal: AbortSignal,
): Promise<NotificationPage> {
  const params: Record<string, string | number> = { page, limit: PAGE_SIZE };
  if (filters.unreadOnly) params.isRead = 'false';
  if (filters.category) params.category = filters.category;
  const search = filters.search?.trim();
  if (search) params.search = search;

  const { data } = await api.get<ListResponse>('notifications', { params, signal });
  return {
    items: Array.isArray(data.data) ? data.data : [],
    total: data.meta?.total ?? 0,
    page: data.meta?.page ?? page,
    totalPages: data.meta?.totalPages ?? 0,
  };
}

export async function fetchUnreadCount(signal: AbortSignal): Promise<number> {
  const { data } = await api.get<{ count: number }>('notifications/unread-count', { signal });
  return typeof data.count === 'number' ? data.count : 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`notifications/${encodeURIComponent(id)}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.patch('notifications/read-all');
}

export async function deleteNotification(id: string): Promise<void> {
  await api.delete(`notifications/${encodeURIComponent(id)}`);
}

export async function clearAllNotifications(): Promise<void> {
  await api.delete('notifications');
}

export async function fetchPreferences(signal: AbortSignal): Promise<NotificationPreferences> {
  const { data } = await api.get<{ data: NotificationPreferences }>('notifications/preferences', {
    signal,
  });
  return data.data;
}

export async function updatePreferences(
  changes: Partial<Record<Exclude<NotificationCategory, 'system'>, boolean>>,
): Promise<NotificationPreferences> {
  const { data } = await api.put<{ data: NotificationPreferences }>(
    'notifications/preferences',
    changes,
  );
  return data.data;
}

export async function fetchDestination(id: string): Promise<NotificationDestination> {
  const { data } = await api.get<{ data: NotificationDestination }>(
    `notifications/${encodeURIComponent(id)}/destination`,
  );
  return data.data;
}
