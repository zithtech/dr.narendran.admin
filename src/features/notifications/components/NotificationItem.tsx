import {
  Bell,
  CalendarClock,
  CalendarDays,
  FlaskConical,
  Megaphone,
  MessageSquare,
  Pill,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';

import { timeAgo } from '../../../lib/format';
import {
  type AppNotification,
  CATEGORY_LABELS,
  type NotificationCategory,
} from '../api/notificationsApi';

const ICONS: Record<string, typeof Bell> = {
  appointments: CalendarDays,
  reminders: CalendarClock,
  prescriptions: Pill,
  records: FlaskConical,
  chat: MessageSquare,
  announcements: Megaphone,
  system: ShieldCheck,
};

/**
 * Server titles may start with an emoji (e.g. "🗓️ Appointment Rescheduled").
 * The category icon already conveys that, so drop it for display only.
 */
const LEADING_EMOJI = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}️‍\s]+/u;
export function displayTitle(title: string): string {
  const stripped = title.replace(LEADING_EMOJI, '');
  return stripped || title;
}

function fullTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface Props {
  notification: AppNotification;
  onOpen: (notification: AppNotification) => void | Promise<void>;
  onDelete?: ((notification: AppNotification) => void) | undefined;
  compact?: boolean;
}

export function NotificationItem({ notification, onOpen, onDelete, compact = false }: Props) {
  const category = notification.category ?? 'system';
  const Icon = ICONS[category] ?? Bell;
  const unread = !notification.isRead;
  const title = displayTitle(notification.title);
  const categoryLabel = CATEGORY_LABELS[category as NotificationCategory] as string | undefined;

  const className = [
    'ui-notification-item',
    unread ? 'is-unread' : 'is-read',
    compact ? 'is-compact' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void onOpen(notification);
    }
  };
  const handleDelete = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onDelete?.(notification);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className={className}
      data-category={category}
      onClick={() => {
        void onOpen(notification);
      }}
      onKeyDown={handleKey}
      aria-label={`${unread ? 'Unread: ' : ''}${title}`}
      data-testid="notification-item"
    >
      <span className="ui-notification-icon" aria-hidden="true">
        <Icon size={compact ? 16 : 18} strokeWidth={2} />
      </span>

      <span className="ui-notification-content">
        <span className="ui-notification-head">
          <span className="ui-notification-title">{title}</span>
          <time
            className="ui-notification-time"
            dateTime={notification.createdAt}
            title={fullTimestamp(notification.createdAt)}
          >
            {timeAgo(notification.createdAt)}
          </time>
        </span>
        {notification.body && <span className="ui-notification-body">{notification.body}</span>}
        {!compact && categoryLabel && (
          <span className="ui-notification-meta">
            <span className="ui-notification-tag">{categoryLabel}</span>
          </span>
        )}
      </span>

      <span className="ui-notification-side">
        {unread && <span className="ui-notification-dot" title="Unread" aria-hidden="true" />}
        {onDelete && (
          <button
            type="button"
            className="ui-notification-delete"
            onClick={handleDelete}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label={`Delete notification: ${title}`}
            title="Delete"
          >
            <Trash2 size={15} />
          </button>
        )}
      </span>
    </div>
  );
}
