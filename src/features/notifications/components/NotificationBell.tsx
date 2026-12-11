import { Badge, Button, Popover, Spin } from 'antd';
import { ArrowRight, Bell, BellOff, CheckCheck } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';

import { isPatientRole, usePermission } from '../../../context/PermissionContext';
import { useMarkAllRead, useNotificationList, useUnreadCount } from '../hooks/useNotifications';
import { useOpenNotification } from '../hooks/useOpenNotification';
import { notificationsPagePath } from '../lib/notificationRoutes';
import { DesktopAlertsPrompt } from './DesktopAlertsPrompt';
import { NotificationItem } from './NotificationItem';

const PREVIEW_COUNT = 8;
const EMPTY_FILTERS = {};

function BellPanel({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const isPatient = isPatientRole(usePermission().roleName);
  const list = useNotificationList(EMPTY_FILTERS);
  const unread = useUnreadCount();
  const markAll = useMarkAllRead();
  const open = useOpenNotification(onClose);

  const items = list.data?.pages.flatMap((p) => p.items).slice(0, PREVIEW_COUNT) ?? [];
  const unreadCount = unread.data ?? 0;

  let content;
  if (list.isPending) {
    content = (
      <div className="ui-notification-state">
        <Spin size="small" />
      </div>
    );
  } else if (list.isError) {
    content = (
      <div className="ui-notification-state">
        <span>Could not load notifications.</span>
        <Button
          size="small"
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
      <div className="ui-notification-state">
        <BellOff size={22} aria-hidden="true" />
        <span>You're all caught up.</span>
      </div>
    );
  } else {
    content = (
      <div className="ui-notification-list" role="list" aria-label="Recent notifications">
        {items.map((n) => (
          <NotificationItem key={n.id} notification={n} onOpen={open} compact />
        ))}
      </div>
    );
  }

  return (
    <div className="ui-notification-panel">
      <div className="ui-notification-panel-header">
        <span className="ui-notification-panel-heading">
          <span className="ui-notification-panel-title">Notifications</span>
          {unreadCount > 0 && (
            <span className="ui-notification-count">
              {unreadCount > 99 ? '99+' : unreadCount} unread
            </span>
          )}
        </span>
        <Button
          type="text"
          size="small"
          className="ui-notification-panel-action"
          icon={<CheckCheck size={14} />}
          disabled={unreadCount === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          Mark all read
        </Button>
      </div>
      <DesktopAlertsPrompt variant="banner" />
      <div className="ui-notification-panel-body">{content}</div>
      <div className="ui-notification-panel-footer">
        <Button
          type="text"
          block
          className="ui-notification-panel-viewall"
          onClick={() => {
            onClose();
            void navigate(notificationsPagePath(isPatient));
          }}
        >
          View all notifications
          <ArrowRight size={14} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const count = unread.data ?? 0;
  const close = useCallback(() => setOpen(false), []);

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomRight"
      arrow={false}
      destroyOnHidden
      classNames={{
        root: 'ui-notification-popover',
        container: 'ui-notification-popover-container',
      }}
      content={<BellPanel onClose={close} />}
    >
      <button
        type="button"
        className="ui-notification-bell"
        aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Badge count={count} size="small" overflowCount={99}>
          <Bell size={18} />
        </Badge>
      </button>
    </Popover>
  );
}
