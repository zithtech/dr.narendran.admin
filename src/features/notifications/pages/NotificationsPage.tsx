import { App, Button, Input, Popconfirm, Segmented, Select, Spin } from 'antd';
import { Bell, CheckCheck, Settings, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { PageHeader } from '../../../components/ui/PageHeader';
import {
  CATEGORY_LABELS,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from '../api/notificationsApi';
import { NotificationItem } from '../components/NotificationItem';
import { NotificationPreferencesDrawer } from '../components/NotificationPreferencesDrawer';
import {
  useClearAll,
  useDeleteNotification,
  useMarkAllRead,
  useNotificationList,
  useUnreadCount,
} from '../hooks/useNotifications';
import { useOpenNotification } from '../hooks/useOpenNotification';

const SEARCH_DEBOUNCE_MS = 300;

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function NotificationsPage() {
  const { message } = App.useApp();
  const [view, setView] = useState<'all' | 'unread'>('all');
  const [category, setCategory] = useState<NotificationCategory | undefined>(undefined);
  const [searchText, setSearchText] = useState('');
  const [prefsOpen, setPrefsOpen] = useState(false);
  const search = useDebounced(searchText, SEARCH_DEBOUNCE_MS);

  const filters = { unreadOnly: view === 'unread', category, search };
  const list = useNotificationList(filters);
  const unread = useUnreadCount();
  const markAll = useMarkAllRead();
  const remove = useDeleteNotification();
  const clearAll = useClearAll();
  const open = useOpenNotification();

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const filtered = view === 'unread' || Boolean(category) || Boolean(search.trim());

  const onError = (text: string) => () => {
    void message.error(text);
  };

  let content;
  if (list.isPending) {
    content = (
      <div className="ui-notification-card ui-notification-state ui-notification-state-lg">
        <Spin />
      </div>
    );
  } else if (list.isError) {
    content = (
      <div
        className="ui-notification-card ui-notification-state ui-notification-state-lg"
        role="alert"
      >
        <span>Could not load notifications.</span>
        <Button
          onClick={() => {
            void list.refetch();
          }}
        >
          Retry
        </Button>
      </div>
    );
  } else if (items.length === 0) {
    content = (
      <div className="ui-notification-card ui-notification-state ui-notification-state-lg">
        <Bell size={28} aria-hidden="true" />
        <span>{filtered ? 'No notifications match these filters.' : "You're all caught up."}</span>
      </div>
    );
  } else {
    content = (
      <>
        <div className="ui-notification-list is-page" role="list" aria-label="Notifications">
          {items.map((n) => (
            <NotificationItem
              key={n.id}
              notification={n}
              onOpen={open}
              onDelete={(x) =>
                remove.mutate(x.id, { onError: onError('Could not delete the notification.') })
              }
            />
          ))}
        </div>
        {list.hasNextPage && (
          <div className="ui-notification-more">
            <Button
              loading={list.isFetchingNextPage}
              onClick={() => {
                void list.fetchNextPage();
              }}
            >
              Load more
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="ui-page ui-notifications-page">
      <PageHeader
        title="Notifications"
        subtitle="Updates about appointments, records, chats and your account."
        icon={Bell}
        meta={total > 0 ? `${total} notification${total === 1 ? '' : 's'}` : undefined}
        actions={
          <>
            <Button icon={<Settings size={14} />} onClick={() => setPrefsOpen(true)}>
              Preferences
            </Button>
            <Button
              icon={<CheckCheck size={14} />}
              disabled={(unread.data ?? 0) === 0 || markAll.isPending}
              onClick={() =>
                markAll.mutate(undefined, { onError: onError('Could not mark all as read.') })
              }
            >
              Mark all read
            </Button>
            <Popconfirm
              title="Clear all notifications?"
              description="This permanently deletes every notification in your list."
              okText="Clear all"
              okButtonProps={{ danger: true }}
              onConfirm={() =>
                clearAll.mutate(undefined, { onError: onError('Could not clear notifications.') })
              }
              disabled={items.length === 0 && !filtered}
            >
              <Button danger icon={<Trash2 size={14} />} disabled={items.length === 0 && !filtered}>
                Clear all
              </Button>
            </Popconfirm>
          </>
        }
      />

      <div className="ui-notification-filters">
        <Segmented
          value={view}
          onChange={(v) => setView(v as 'all' | 'unread')}
          options={[
            { label: 'All', value: 'all' },
            { label: `Unread${unread.data ? ` (${unread.data})` : ''}`, value: 'unread' },
          ]}
        />
        <Select
          allowClear
          placeholder="All categories"
          aria-label="Filter by category"
          value={category}
          onChange={(v: NotificationCategory | undefined) => setCategory(v)}
          options={NOTIFICATION_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          className="ui-notification-filter-select"
        />
        <Input.Search
          allowClear
          placeholder="Search notifications"
          aria-label="Search notifications"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          maxLength={100}
          className="ui-notification-filter-search"
        />
      </div>

      <div className="ui-notification-feed">{content}</div>

      <NotificationPreferencesDrawer open={prefsOpen} onClose={() => setPrefsOpen(false)} />
    </div>
  );
}
